/*********************************************************************
 * Copyright (c) 2018 Boeing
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

package org.eclipse.osee.ats.core.workflow.util;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedList;
import java.util.List;
import java.util.logging.Level;
import org.eclipse.osee.ats.api.AtsApi;
import org.eclipse.osee.ats.api.IAtsWorkItem;
import org.eclipse.osee.ats.api.agile.IAgileFeatureGroup;
import org.eclipse.osee.ats.api.agile.IAgileSprint;
import org.eclipse.osee.ats.api.data.AtsArtifactTypes;
import org.eclipse.osee.ats.api.data.AtsAttributeTypes;
import org.eclipse.osee.ats.api.data.AtsRelationTypes;
import org.eclipse.osee.ats.api.notify.AtsNotificationEventFactory;
import org.eclipse.osee.ats.api.notify.AtsNotifyType;
import org.eclipse.osee.ats.api.team.ChangeTypes;
import org.eclipse.osee.ats.api.user.AtsCoreUsers;
import org.eclipse.osee.ats.api.user.AtsUser;
import org.eclipse.osee.ats.api.util.IAtsChangeSet;
import org.eclipse.osee.ats.api.workflow.IAtsAction;
import org.eclipse.osee.ats.api.workflow.IAtsTask;
import org.eclipse.osee.ats.api.workflow.IAtsTeamWorkflow;
import org.eclipse.osee.ats.api.workflow.NewActionMemberData;
import org.eclipse.osee.ats.api.workflow.clone.DuplicateWorkflowData;
import org.eclipse.osee.ats.api.workflow.log.IAtsLog;
import org.eclipse.osee.ats.api.workflow.log.LogType;
import org.eclipse.osee.ats.api.agile.IAgileTeam;
import org.eclipse.osee.ats.core.column.ChangeTypeColumn;
import org.eclipse.osee.framework.core.data.ArtifactToken;
import org.eclipse.osee.framework.core.data.AttributeTypeId;
import org.eclipse.osee.framework.core.data.IAttribute;
import org.eclipse.osee.framework.core.data.RelationTypeSide;
import org.eclipse.osee.framework.core.data.RelationTypeToken;
import org.eclipse.osee.framework.core.data.TransactionToken;
import org.eclipse.osee.framework.core.enums.CoreAttributeTypes;
import org.eclipse.osee.framework.core.enums.RelationSide;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.framework.logging.OseeLog;

/**
 * Duplicate Workflow including all fields and, states.
 *
 * @author Donald G. Dunne
 */
public class DuplicateWorkflowAsIsOperation extends AbstractDuplicateWorkflowOperation {

   private final boolean duplicateTasks;
   private List<AttributeTypeId> excludeTypes;
   private static String ATS_CONFIG_EXCLUDE_DUPLICATE_TYPE_IDS_KEY =
      "DuplicateWorkflowAsIsOperation_ExcludeAttrTypeIds";
   private String comment;
   private boolean newAction;
   private AtsUser originator;
   private String description;
   private Collection<AtsUser> assigneesOverride;
   private String changeType;
   private String priority;
   private String points;
   private TransactionToken transaction = TransactionToken.SENTINEL;
   private DuplicateWorkflowData duplicateWorkflowData;

   public DuplicateWorkflowAsIsOperation(Collection<IAtsTeamWorkflow> teamWfs, boolean duplicateTasks, String title, AtsUser asUser, AtsApi atsApi) {
      super(teamWfs, title, asUser, atsApi);
      this.duplicateTasks = duplicateTasks;
      this.comment = "";
      this.newAction = false;
   }

   public DuplicateWorkflowAsIsOperation(List<IAtsTeamWorkflow> asList, boolean duplicateTasks, String existingName, String newName, AtsUser currentUser, AtsApi atsApi) {
      this(asList, duplicateTasks, newName, currentUser, atsApi);
   }

   @Override
   public XResultData run() {
      XResultData results = validate();
      if (results.isErrors()) {
         return results;
      }
      oldToNewMap = new HashMap<>();

      IAtsChangeSet changes = atsApi.getStoreService().createAtsChangeSet(
         Strings.isValid(comment) ? comment : "Duplicate Workflow - As-Is", asUser);

      for (IAtsTeamWorkflow teamWf : teamWfs) {

         IAtsWorkItem newTeamWf = duplicateWorkItem(changes, teamWf);

         // add notification for originator, assigned and subscribed
         changes.addWorkItemNotificationEvent(
            AtsNotificationEventFactory.getWorkItemNotificationEvent(asUser, newTeamWf, AtsNotifyType.Originator,
               AtsNotifyType.Assigned, AtsNotifyType.SubscribedTeam, AtsNotifyType.SubscribedAi));

         if (duplicateTasks) {
            for (IAtsTask task : atsApi.getTaskService().getTask(teamWf)) {
               IAtsTask dupTaskArt = (IAtsTask) duplicateWorkItem(changes, task);
               dupTaskArt.getLog().addLog(LogType.Note, null, "Task duplicated from " + task.getAtsId(),
                  atsApi.getUserService().getCurrentUser().getUserId());
               changes.relate(newTeamWf.getStoreObject(), AtsRelationTypes.TeamWfToTask_Task, dupTaskArt);
               // for tasks, add notification for subscribed only
               changes.addWorkItemNotificationEvent(AtsNotificationEventFactory.getWorkItemNotificationEvent(asUser,
                  dupTaskArt, AtsNotifyType.SubscribedTeam, AtsNotifyType.SubscribedAi));
               changes.add(dupTaskArt);
            }
         }

         oldToNewMap.put(teamWf, (IAtsTeamWorkflow) newTeamWf);

      }

      transaction = changes.execute();
      return results;
   }

   private IAtsWorkItem duplicateWorkItem(IAtsChangeSet changes, IAtsWorkItem fromWorkItem) {
      ArtifactToken newWorkItemArt = changes.createArtifact(
         atsApi.getStoreService().getArtifactType(fromWorkItem.getStoreObject()), getTitle(fromWorkItem));

      // If not creating new action art, add new workflow to this action
      if (fromWorkItem.isTeamWorkflow() && !newAction) {
         changes.relate(newWorkItemArt, AtsRelationTypes.ActionToWorkflow_Action, fromWorkItem.getParentAction());
      }
      IAtsLog atsLog = atsApi.getLogFactory().getLogLoaded(fromWorkItem, atsApi.getAttributeResolver());
      atsLog.addLog(LogType.Note, null, "Workflow duplicated from " + fromWorkItem.getAtsId(), asUser.getUserId());

      // assignees == add in existing assignees, leads and originator (current user)
      List<AtsUser> assignees = new LinkedList<>();
      IAtsTeamWorkflow fromTeamWf = null;
      if (assigneesOverride != null) {
         if (!assigneesOverride.isEmpty()) {
            assignees.addAll(assigneesOverride);
         } else {
            assignees.add(AtsCoreUsers.UNASSIGNED_USER);
         }
      } else {
         assignees.addAll(fromWorkItem.getAssignees());
      }
      if (fromWorkItem.isTeamWorkflow()) {
         fromTeamWf = (IAtsTeamWorkflow) fromWorkItem;
         if (assigneesOverride == null) {
            assignees.addAll(atsApi.getTeamDefinitionService().getLeads(
               fromTeamWf.getTeamDefinition()));
            if (!assignees.contains(asUser)) {
               assignees.add(asUser);
            }
         }
      }

      for (IAttribute<Object> attr : atsApi.getAttributeResolver().getAttributes(fromWorkItem.getStoreObject())) {
         if (!getExcludeTypes().contains(attr.getAttributeType())) {
            if (attr.getAttributeType().equals(AtsAttributeTypes.PointsEnum) || attr.getAttributeType().equals(
               AtsAttributeTypes.PointsNumeric)) {
               if (Strings.isValid(points)) {
                  changes.setSoleAttributeValue(newWorkItemArt, attr.getAttributeType(), points);
               } else {
                  changes.addAttribute(newWorkItemArt, attr.getAttributeType(), attr.getValue());
               }
            } else if (attr.getAttributeType().equals(AtsAttributeTypes.Priority)) {
               if (Strings.isValid(priority)) {
                  changes.setSoleAttributeValue(newWorkItemArt, AtsAttributeTypes.Priority, priority);
               } else {
                  changes.addAttribute(newWorkItemArt, attr.getAttributeType(), attr.getValue());
               }
            } else if (attr.getAttributeType().equals(AtsAttributeTypes.ChangeType)) {
               if (Strings.isValid(changeType)) {
                  changes.setSoleAttributeValue(newWorkItemArt, AtsAttributeTypes.ChangeType, changeType);
               } else {
                  changes.addAttribute(newWorkItemArt, attr.getAttributeType(), attr.getValue());
               }
            } else if (attr.getAttributeType().equals(AtsAttributeTypes.CreatedBy)) {
               if (originator != null) {
                  changes.setSoleAttributeValue(newWorkItemArt, AtsAttributeTypes.CreatedBy, originator.getUserId());
               } else {
                  changes.setSoleAttributeValue(newWorkItemArt, AtsAttributeTypes.CreatedBy,
                     atsApi.getUserService().getCurrentUser().getUserId());
               }
            } else if (attr.getAttributeType().equals(AtsAttributeTypes.CreatedDate)) {
               changes.setSoleAttributeValue(newWorkItemArt, AtsAttributeTypes.CreatedDate, new Date());
            } else if (attr.getAttributeType().equals(AtsAttributeTypes.Description) && Strings.isValid(description)) {
               changes.setSoleAttributeValue(newWorkItemArt, AtsAttributeTypes.Description, description);
            } else {
               changes.addAttribute(newWorkItemArt, attr.getAttributeType(), attr.getValue());
            }
         }
      }
      IAtsWorkItem newWorkItem = atsApi.getWorkItemService().getWorkItem(newWorkItemArt);
      changes.setAssignees(newWorkItem, assignees);

      if (newWorkItem instanceof IAtsTeamWorkflow && fromTeamWf != null) {
         IAtsTeamWorkflow newTeamWf = (IAtsTeamWorkflow) newWorkItem;
         applyDuplicateWorkflowData(newTeamWf, fromTeamWf, changes);
         atsApi.getActionService().addActionToConfiguredGoal(fromTeamWf.getTeamDefinition(), newTeamWf,
            fromTeamWf.getActionableItems(), null, changes);
      }

      // If action created, set values off original action
      if (newAction) {
         IAtsAction origAction = fromWorkItem.getParentAction();
         ChangeTypes changeType = ChangeTypeColumn.getChangeType(origAction, atsApi);
         String priority =
            atsApi.getAttributeResolver().getSoleAttributeValue(origAction, AtsAttributeTypes.Priority, "");
         boolean validationRequired = atsApi.getAttributeResolver().getSoleAttributeValue(origAction,
            AtsAttributeTypes.ValidationRequired, false);
         Date needByDate =
            atsApi.getAttributeResolver().getSoleAttributeValue(origAction, AtsAttributeTypes.NeedBy, null);

         ArtifactToken newAction = changes.createArtifact(AtsArtifactTypes.Action, getTitle(fromWorkItem));
         changes.relate(newWorkItemArt, AtsRelationTypes.ActionToWorkflow_Action, newAction);
         if (Strings.isValid(description)) {
            changes.setSoleAttributeValue(newAction, AtsAttributeTypes.Description, description);
         }
         if (changeType != null) {
            changes.setSoleAttributeValue(newAction, AtsAttributeTypes.ChangeType, changeType.name());
         }
         if (Strings.isValid(priority)) {
            changes.setSoleAttributeValue(newAction, AtsAttributeTypes.Priority, priority);
         }
         if (needByDate != null) {
            changes.setSoleAttributeValue(newAction, AtsAttributeTypes.NeedBy, needByDate);
         }
         changes.setSoleAttributeValue(newAction, AtsAttributeTypes.ValidationRequired, validationRequired);
      }

      atsApi.getActionService().setAtsId(newWorkItem, fromWorkItem.getParentTeamWorkflow().getTeamDefinition(), null,
         changes);
      return newWorkItem;
   }

   private List<AttributeTypeId> getExcludeTypes() {
      if (excludeTypes == null) {
         excludeTypes = new LinkedList<>();
         excludeTypes.add(AtsAttributeTypes.AtsId);
         excludeTypes.add(CoreAttributeTypes.Name);
         String value = atsApi.getConfigValue(ATS_CONFIG_EXCLUDE_DUPLICATE_TYPE_IDS_KEY);
         if (Strings.isValid(value)) {
            for (String attrTypeId : value.split(";")) {
               if (Strings.isNumeric(attrTypeId)) {
                  AttributeTypeId attributeType = AttributeTypeId.valueOf(attrTypeId);
                  if (attributeType != null) {
                     excludeTypes.add(attributeType);
                  } else {
                     OseeLog.log(DuplicateWorkflowAsIsOperation.class, Level.SEVERE,
                        String.format("Can't resolve Attribute Type for id %s in AtsConfig.%s", attrTypeId,
                           ATS_CONFIG_EXCLUDE_DUPLICATE_TYPE_IDS_KEY));
                  }
               } else {
                  OseeLog.log(DuplicateWorkflowAsIsOperation.class, Level.SEVERE,
                     String.format("Can't resolve non-numeric Attribute Type for id %s in AtsConfig.%s", attrTypeId,
                        ATS_CONFIG_EXCLUDE_DUPLICATE_TYPE_IDS_KEY));
               }
            }
         }
      }
      return excludeTypes;
   }

   public AtsUser getOriginator() {
      return originator;
   }

   public void setOriginator(AtsUser originator) {
      this.originator = originator;
   }

   public String getDescription() {
      return description;
   }

   public void setDescription(String description) {
      this.description = description;
   }

   public void setAssignees(Collection<AtsUser> assignees) {
      this.assigneesOverride = assignees;
   }

   public void setChangeType(String changeType) {
      this.changeType = changeType;
   }

   public void setPriority(String priority) {
      this.priority = priority;
   }

   public void setPoints(String points) {
      this.points = points;
   }

   public TransactionToken getTransaction() {
      return transaction;
   }

   public void setDuplicateWorkflowData(DuplicateWorkflowData duplicateWorkflowData) {
      this.duplicateWorkflowData = duplicateWorkflowData;
   }

   public void setComment(String comment) {
      this.comment = comment;
   }

   public void setNewAction(boolean newAction) {
      this.newAction = newAction;
   }

   private void applyDuplicateWorkflowData(IAtsTeamWorkflow newTeamWf, IAtsTeamWorkflow fromTeamWf,
      IAtsChangeSet changes) {
      if (duplicateWorkflowData == null) {
         return;
      }
      if (duplicateWorkflowData.getTargetedVersionId() != null && duplicateWorkflowData.getTargetedVersionId().isValid()) {
         atsApi.getVersionService().setTargetedVersion(newTeamWf,
            atsApi.getVersionService().getVersionById(duplicateWorkflowData.getTargetedVersionId()), changes);
      }
      if (duplicateWorkflowData.getSprintId() != null && duplicateWorkflowData.getSprintId().isValid()) {
         IAtsWorkItem sprintWorkItem = atsApi.getWorkItemService().getWorkItem(duplicateWorkflowData.getSprintId());
         if (sprintWorkItem instanceof IAgileSprint) {
            atsApi.getAgileService().setSprint(newTeamWf, (IAgileSprint) sprintWorkItem, changes);
         }
      }
      if (duplicateWorkflowData.getFeatures() != null && !duplicateWorkflowData.getFeatures().isEmpty()) {
         IAgileTeam agileTeam = atsApi.getAgileService().getAgileTeam(fromTeamWf);
         if (agileTeam != null) {
            for (IAgileFeatureGroup featureGroup : atsApi.getAgileService().getAgileFeatureGroups(agileTeam)) {
               for (String feature : duplicateWorkflowData.getFeatures()) {
                  if (featureGroup.getName().equals(feature)) {
                     changes.relate(featureGroup, AtsRelationTypes.AgileFeatureToItem_AtsItem, newTeamWf);
                  }
               }
            }
         }
      }
      NewActionMemberData memberData = duplicateWorkflowData.getMemberData();
      if (memberData == null) {
         return;
      }
      if (memberData.getRelationType() == null) {
         throw new IllegalArgumentException("Clone relation type is required.");
      }
      ArtifactToken collector = atsApi.getQueryService().getArtifact(memberData.getMemberArt());
      if (collector == null) {
         throw new IllegalArgumentException("Clone collector could not be loaded.");
      }
      RelationTypeToken relationType = atsApi.tokenService().getRelationType(memberData.getRelationType().getId());
      RelationTypeSide relationSide = RelationTypeSide.create(relationType,
         memberData.getRelationSide() == null ? RelationSide.SIDE_B : memberData.getRelationSide());
      if (!atsApi.getRelationResolver().areRelated(collector, relationSide, newTeamWf.getArtifactId())) {
         changes.relate(collector, relationSide, newTeamWf.getStoreObject());
         ArtifactToken dropTarget = atsApi.getQueryService().getArtifact(memberData.getDropTargetArt());
         List<ArtifactToken> related = new ArrayList<>();
         boolean inserted = false;
         for (ArtifactToken relatedArtifact : atsApi.getRelationResolver().getRelated(collector, relationSide)) {
            if (dropTarget != null && relatedArtifact.equals(dropTarget)) {
               related.add(newTeamWf.getStoreObject());
               inserted = true;
            }
            related.add(relatedArtifact);
         }
         if (!inserted) {
            related.add(newTeamWf.getStoreObject());
         }
         changes.setRelationsAndOrder(collector, relationSide, related);
         changes.add(collector);
      }
   }

}
