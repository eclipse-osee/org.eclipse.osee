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

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.eclipse.osee.framework.core.access.IAccessControlService;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.event.WebBranchChangeType;
import org.eclipse.osee.orcs.OrcsApi;
import org.junit.Before;
import org.junit.Test;

/**
 * Test Case for {@link ServerToServerEventListener#refreshAccessCache}. In a multi-server deployment
 * each server holds its own branch access cache, so a peer must refresh it when another server
 * reports an access change; otherwise the peer keeps answering with the old access.
 *
 * @author Boeing
 */
public class ServerToServerEventListenerTest {

   private static final String BRANCH = "88";

   private IAccessControlService accessService;
   private ServerToServerEventListener listener;

   @Before
   public void setUp() {
      accessService = mock(IAccessControlService.class);
      OrcsApi orcsApi = mock(OrcsApi.class);
      when(orcsApi.getAccessControlService()).thenReturn(accessService);
      listener = new ServerToServerEventListener(orcsApi);
   }

   private static ServerToServerEvent branchEvent(String changeType) {
      return ServerToServerEvent.branchChanged(BRANCH, changeType, "user-1", "server-A", "tab-1", null);
   }

   @Test
   public void accessChangedRefreshesThePeerCacheForThatBranch() {
      listener.refreshAccessCache(branchEvent(WebBranchChangeType.ACCESS_CHANGED.getWebValue()));
      verify(accessService).refreshBranchAccess(BranchId.valueOf(BRANCH));
   }

   @Test
   public void createdRefreshesTheCacheBecauseNewBranchesCanInheritEntries() {
      listener.refreshAccessCache(branchEvent(WebBranchChangeType.CREATED.getWebValue()));
      verify(accessService).refreshBranchAccess(BranchId.valueOf(BRANCH));
   }

   @Test
   public void unrelatedBranchChangesDoNotTouchTheCache() {
      listener.refreshAccessCache(branchEvent(WebBranchChangeType.RENAMED.getWebValue()));
      listener.refreshAccessCache(branchEvent(WebBranchChangeType.COMMITTED.getWebValue()));
      listener.refreshAccessCache(branchEvent(WebBranchChangeType.DELETED.getWebValue()));
      verify(accessService, never()).refreshBranchAccess(any());
   }

   @Test
   public void aMissingBranchOrChangeTypeIsIgnored() {
      listener.refreshAccessCache(ServerToServerEvent.branchChanged(null,
         WebBranchChangeType.ACCESS_CHANGED.getWebValue(), "user-1", "server-A", "tab-1", null));
      listener.refreshAccessCache(ServerToServerEvent.branchChanged(BRANCH, null, "user-1", "server-A", "tab-1", null));
      verify(accessService, never()).refreshBranchAccess(any());
   }

   @Test
   public void aFailedRefreshIsSwallowedSoClientsStillGetTheNotification() {
      doThrow(new IllegalStateException("db down")).when(accessService).refreshBranchAccess(any());
      // Must not throw: the caller goes on to broadcast to this server's web clients.
      listener.refreshAccessCache(branchEvent(WebBranchChangeType.ACCESS_CHANGED.getWebValue()));
      verify(accessService).refreshBranchAccess(BranchId.valueOf(BRANCH));
   }
}
