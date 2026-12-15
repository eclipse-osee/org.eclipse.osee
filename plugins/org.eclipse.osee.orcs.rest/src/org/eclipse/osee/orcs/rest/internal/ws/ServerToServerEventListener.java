/*********************************************************************
 * Copyright (c) 2026 Boeing
 *
 * This program and the accompanying materials are made
 * available under the terms of the Eclipse Public License 2.0
 * which is available at https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Boeing - initial API and implementation
 **********************************************************************/

package org.eclipse.osee.orcs.rest.internal.ws;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Set;
import java.util.Map;
import java.util.logging.Level;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.event.ArtifactChangeType;
import org.eclipse.osee.framework.core.event.WebBranchChangeType;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.messaging.ConnectionNode;
import org.eclipse.osee.framework.messaging.MessageService;
import org.eclipse.osee.framework.messaging.OseeMessagingListener;
import org.eclipse.osee.framework.messaging.ReplyConnection;
import org.eclipse.osee.orcs.OrcsApi;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Deactivate;
import org.osgi.service.component.annotations.Reference;

/**
 * Receives lightweight server-to-server events from ActiveMQ.
 * <p>
 * When another server in the cluster commits a transaction, it publishes a
 * lightweight JSON event. This listener receives it and rebroadcasts it to local SSE clients, which
 * self-filter and GET current state (consistent with the same-server broadcast-to-all model).
 * <ul>
 *   <li>Ignores events from this server (echo prevention via originServerId)</li>
 *   <li>Rebroadcasts unconditionally to local sinks (the broadcast no-ops when there are none)</li>
 * </ul>
 */
@Component(immediate = true)
public class ServerToServerEventListener {

   private static final ObjectMapper MAPPER = new ObjectMapper();

   @Reference
   private MessageService messageService;
   @Reference
   private OrcsApi orcsApi;

   private volatile ConnectionNode connectionNode;
   private volatile OseeMessagingListener listener;

   /** Branch changes after which a peer's access cache is stale: entry edits, and new branches that inherit entries. */
   private static final Set<String> ACCESS_AFFECTING_CHANGES = Set.of(
      WebBranchChangeType.ACCESS_CHANGED.getWebValue(), WebBranchChangeType.CREATED.getWebValue());

   public ServerToServerEventListener() {
      // do nothing: OSGi declarative services constructs this component
   }

   ServerToServerEventListener(OrcsApi orcsApi) {
      this.orcsApi = orcsApi;
   }

   @Activate
   public void activate() {
      try {
         connectionNode = messageService.getDefault();
         // getDefault() returns null when no broker URI is configured (messaging disabled).
         // Skip subscribing rather than NPE; server-to-server events are simply unavailable.
         if (connectionNode == null) {
            OseeLog.log(ServerToServerEventListener.class, Level.INFO,
               "ServerToServerEventListener: No messaging broker configured -- server-to-server events disabled");
            return;
         }
         listener = new S2SMessagingListener();
         connectionNode.subscribe(ServerToServerMessageId.INSTANCE, listener);
         OseeLog.log(ServerToServerEventListener.class, Level.FINE,
            "ServerToServerEventListener: Subscribed to server-to-server events");
      } catch (Exception ex) {
         OseeLog.logf(ServerToServerEventListener.class, Level.WARNING,
            "ServerToServerEventListener: Failed to subscribe: %s", ex.getMessage());
      }
   }

   @Deactivate
   public void deactivate() {
      try {
         if (connectionNode != null && listener != null) {
            connectionNode.unsubscribe(ServerToServerMessageId.INSTANCE, listener);
         }
      } catch (Exception ex) {
         OseeLog.logf(ServerToServerEventListener.class, Level.WARNING,
            "ServerToServerEventListener: Error during deactivation: %s", ex.getMessage());
      }
   }

   /**
    * Branch access lives in a per-server in-memory cache. The server that handled the change refreshed its
    * own; every other server must do the same, or it keeps answering with the old access until restarted.
    * Failures are logged and never block the notification to local clients.
    */
   void refreshAccessCache(ServerToServerEvent event) {
      String branchId = event.getBranchId();
      if (branchId == null || !ACCESS_AFFECTING_CHANGES.contains(event.getChangeType())) {
         return;
      }
      try {
         orcsApi.getAccessControlService().refreshBranchAccess(BranchId.valueOf(branchId));
      } catch (Exception ex) {
         OseeLog.logf(ServerToServerEventListener.class, Level.WARNING,
            "Failed to refresh branch access cache for branch %s: %s", branchId, ex.getMessage());
      }
   }
   private class S2SMessagingListener extends OseeMessagingListener {

      public S2SMessagingListener() {
         super(String.class);
      }

      @Override
      public void process(Object message, Map<String, Object> headers, ReplyConnection replyConnection) {
         try {
            String json = (String) message;
            ServerToServerEvent event = MAPPER.readValue(json, ServerToServerEvent.class);

            // Ignore events from this server (echo prevention by per-JVM server id).
            if (ServerToServerEventPublisher.SERVER_ID.equals(event.getOriginServerId())) {
               return;
            }

            // Fan out to local SSE only; never re-publish (that would loop). Clients self-filter
            // and GET-on-notify; originId is preserved so a client whose tab is on a different
            // server still ignores its own echo.
            String eventType = event.getEventType();
            if (eventType == null || ServerToServerEvent.ARTIFACT_CHANGED.equals(eventType)) {
               relayArtifactChange(event);
            } else if (ServerToServerEvent.BRANCH_CHANGED.equals(eventType)) {
               // Refresh first so a client that re-reads access on this notification sees current data.
               refreshAccessCache(event);
               SseBroadcastService.broadcastBranchChangeFromPeerServer(
                  event.getBranchId(), event.getChangeType(), event.getAuthorUserId(), event.getOriginId(),
                  event.getAssociatedArtifactId());
            } else if (ServerToServerEvent.BRANCH_REBASELINED.equals(eventType)) {
               SseBroadcastService.broadcastBranchRebaselinedFromPeerServer(
                  event.getBranchId(), event.getNewBranchId(), event.getAuthorUserId(), event.getOriginId());
            } else if (ServerToServerEvent.PRESENCE.equals(eventType)) {
               OseeSseEndpoint.applyRemotePresence(
                  event.getOriginServerId(), event.getContext(), event.getPresenceUsers());
            }
         } catch (Exception ex) {
            OseeLog.logf(ServerToServerEventListener.class, Level.WARNING,
               "Failed to process server-to-server event: %s", ex.getMessage());
         }
      }

      private void relayArtifactChange(ServerToServerEvent event) {
         String branchId = event.getBranchId();
         List<String> artifactIds = event.getArtifactIds();
         if (branchId == null || artifactIds == null || artifactIds.isEmpty()) {
            return;
         }
         List<String> changeTypes = event.getChangeTypes() != null && !event.getChangeTypes().isEmpty()
            ? event.getChangeTypes()
            : List.of(ArtifactChangeType.ATTRIBUTE_MODIFIED);
         List<ArtifactChangeMessage.AssociatedUsers> associatedUsers =
            SseBroadcastService.parseAssociatedUsers(event.getAssociatedUsersJson());
         SseBroadcastService.broadcastArtifactChange(
            branchId, artifactIds, event.getTransactionId(),
            event.getAuthorUserId(), changeTypes, associatedUsers, event.getChangedAttributeTypeIds(),
            event.getOriginId());
      }
   }
}
