/*********************************************************************
 * Copyright (c) 2025 Boeing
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

package org.eclipse.osee.ats.rest.internal.workitem;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.eclipse.osee.ats.api.AtsApi;
import org.eclipse.osee.ats.api.user.AtsUser;
import org.eclipse.osee.ats.api.util.IAtsChangeSet;
import org.eclipse.osee.ats.api.workflow.IAtsTeamWorkflow;
import org.eclipse.osee.ats.api.workflow.NewActionData;
import org.eclipse.osee.ats.api.workflow.NewActionDataMulti;
import org.eclipse.osee.ats.api.workflow.clone.DuplicateWorkflowData;
import org.eclipse.osee.ats.core.action.AtsActionService;
import org.eclipse.osee.ats.core.action.CreateActionOperation;
import org.eclipse.osee.ats.core.workflow.util.DuplicateWorkflowAsIsOperation;
import org.eclipse.osee.framework.core.data.ArtifactId;
import org.eclipse.osee.framework.core.data.ArtifactToken;
import org.eclipse.osee.framework.core.data.TransactionId;
import org.eclipse.osee.framework.core.data.TransactionToken;
import org.eclipse.osee.framework.jdk.core.util.ElapsedTime;
import org.eclipse.osee.framework.jdk.core.util.ElapsedTime.Units;
import org.eclipse.osee.framework.jdk.core.util.Lib;
import org.eclipse.osee.framework.jdk.core.util.Strings;

/**
 * @author Donald G. Dunne
 */
public class AtsActionServiceServer extends AtsActionService {

   public AtsActionServiceServer(AtsApi atsApi) {
      super(atsApi);
   }

   @Override
   public NewActionData createAction(NewActionData data) {
      try {

         AtsUser asUser = CreateActionOperation.getAsUser(data, atsApi.user(), atsApi);
         if (asUser == null || asUser.isUnAssigned()) {
            data.getRd().errorf("Invalid asUser [%s]", data.getAsUser());
            return data;
         }

         String operationName = data.getOpName();
         if (Strings.isInvalid(operationName)) {
            data.getRd().error("Operation Name must be specified");
            return data;
         }

         IAtsChangeSet changes = atsApi.getStoreService().createAtsChangeSet(data.getOpName(), asUser);

         createAction(data, changes);

         if (data.getRd().isErrors()) {
            return data;
         }

         /**
          * Only execute if change set was not sent in. This means there are other changes being done in addition to the
          * action creation.
          */
         ElapsedTime executeTime = new ElapsedTime(getClass().getSimpleName() + " - ActionEndpoint.executeTime", false);
         TransactionId transaction = changes.executeIfNeeded();
         if (transaction != null && transaction.isInvalid()) {
            data.getRd().errorf("TransactionId came back as inValid.  Action not created.");
            return data;
         }
         data.getActResult().setTransaction(transaction);
         data.getDebugRd().logf(executeTime.getTimeSpentString(Units.MSEC));
      } catch (Exception ex) {
         data.getRd().errorf("Exception creating action [%s]", Lib.exceptionToString(ex));
      }
      return data;
   }

   @Override
   public NewActionDataMulti createActions(NewActionDataMulti datas) {
      try {
         AtsUser asUser = CreateActionOperation.getAsUser(ArtifactId.valueOf(datas.getAsUserArtId()), atsApi.user(),
            datas.getRd(), atsApi);
         if (datas.getRd().isErrors()) {
            return datas;
         }

         String operationName = datas.getOpName();
         if (Strings.isInvalid(operationName)) {
            datas.getRd().error("Operation Name must be specified");
            return datas;
         }

         IAtsChangeSet changes = null;
         if (datas.getChanges() == null) {
            changes = atsApi.getStoreService().createAtsChangeSet(datas.getOpName(), asUser);
            datas.setPersist(true);
         } else {
            changes = datas.getChanges();
         }

         atsApi.getNotificationService().setNotificationsEnabled(datas.isEmailPocs());

         for (NewActionData data : datas.getNewActionDatas()) {
            createAction(data, changes);
         }

         if (datas.getRd().isErrors()) {
            return datas;
         }

         // Execute if persist, else change was set sent in
         if (datas.isPersist()) {
            TransactionToken transaction = changes.executeIfNeeded();
            if (transaction != null && transaction.isInvalid()) {
               datas.getRd().errorf("TransactionId came back as inValid.  Actions not created.");
               return datas;
            }
            datas.setTransaction(transaction);
         }
      } catch (Exception ex) {
         datas.getRd().errorf("Exception creating action [%s]", Lib.exceptionToString(ex));
      } finally {
         atsApi.getNotificationService().setNotificationsEnabled(true);
      }

      return datas;
   }

   @Override
   public DuplicateWorkflowData duplicateWorkflowAsIs(DuplicateWorkflowData data) {
      if (data == null) {
         data = new DuplicateWorkflowData();
      }
      try {
         if (data.getTeamWfIds() == null || data.getTeamWfIds().isEmpty()) {
            data.getRd().error("Team Workflows can not be empty.");
            return data;
         }

         AtsUser asUser = atsApi.getUserService().getCurrentUser();
         if (asUser == null || asUser.isUnAssigned()) {
            data.getRd().error("A valid acting user is required.");
            return data;
         }

         List<Long> teamWfLongIds = new ArrayList<>();
         for (ArtifactId teamWfId : data.getTeamWfIds()) {
            teamWfLongIds.add(teamWfId.getId());
         }
         Map<Long, ArtifactToken> teamWfTokens = new HashMap<>();
         for (ArtifactToken teamWfToken : atsApi.getQueryService().getArtifacts(teamWfLongIds)) {
            teamWfTokens.put(teamWfToken.getId(), teamWfToken);
         }

         List<IAtsTeamWorkflow> teamWfs = new ArrayList<>();
         for (ArtifactId teamWfId : data.getTeamWfIds()) {
            ArtifactToken teamWfToken = teamWfTokens.get(teamWfId.getId());
            IAtsTeamWorkflow teamWf = teamWfToken == null ? null : atsApi.getWorkItemService().getTeamWf(teamWfToken);
            if (teamWf == null) {
               data.getRd().errorf("Team Workflow [%s] could not be loaded.", teamWfId);
               return data;
            }
            teamWfs.add(teamWf);
         }

         DuplicateWorkflowAsIsOperation operation = new DuplicateWorkflowAsIsOperation(teamWfs,
            data.isDuplicateTasks(), data.getTitle(), asUser, atsApi);
         operation.setDuplicateWorkflowData(data);
         operation.setComment(data.getComment());
         operation.setNewAction(data.isNewAction());
         operation.setOriginator(resolveOriginator(data.getOriginatorArtId()));
         if (data.getAssigneeArtIds() != null) {
            operation.setAssignees(resolveUsers(data.getAssigneeArtIds()));
         }
         operation.setDescription(data.getDescription());
         operation.setChangeType(data.getChangeType());
         operation.setPriority(data.getPriority());
         operation.setPoints(data.getPoints());

         data.getRd().merge(operation.run());
         data.setTransaction(operation.getTransaction());
         if (!data.getRd().isErrors()) {
            for (IAtsTeamWorkflow teamWf : teamWfs) {
               IAtsTeamWorkflow newTeamWf = operation.getResults().get(teamWf);
               if (newTeamWf != null) {
                  data.getNewTeamWfIds().add(newTeamWf.getArtifactId());
               }
            }
         }
      } catch (Exception ex) {
         data.getRd().errorf("Exception duplicating workflow [%s]", Lib.exceptionToString(ex));
      }
      return data;
   }

   private AtsUser resolveOriginator(String userArtId) {
      return Strings.isValid(userArtId) ? atsApi.getUserService().getUserById(ArtifactId.valueOf(userArtId)) : null;
   }

   private Collection<AtsUser> resolveUsers(Collection<String> userArtIds) {
      List<AtsUser> users = new ArrayList<>();
      if (userArtIds != null) {
         for (String userArtId : userArtIds) {
            if (Strings.isValid(userArtId)) {
               users.add(atsApi.getUserService().getUserById(ArtifactId.valueOf(userArtId)));
            }
         }
      }
      return users;
   }

}
