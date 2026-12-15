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

package org.eclipse.osee.ats.api.workflow.clone;

import java.util.ArrayList;
import java.util.List;
import org.eclipse.osee.ats.api.workflow.NewActionMemberData;
import org.eclipse.osee.framework.core.data.ArtifactId;
import org.eclipse.osee.framework.core.data.TransactionId;
import org.eclipse.osee.framework.jdk.core.result.XResultData;

/**
 * REST-safe request data for duplicating one or more team workflows.
 */
public class DuplicateWorkflowData {

   private List<ArtifactId> teamWfIds = new ArrayList<>();
   private List<ArtifactId> newTeamWfIds = new ArrayList<>();
   private XResultData rd = new XResultData();
   private TransactionId transaction = TransactionId.SENTINEL;
   private String asUserArtId;
   private String originatorArtId;
   private List<String> assigneeArtIds;
   private String title;
   private String description;
   private String comment;
   private String changeType;
   private String priority;
   private String points;
   private ArtifactId targetedVersionId = ArtifactId.SENTINEL;
   private ArtifactId sprintId = ArtifactId.SENTINEL;
   private List<String> features = new ArrayList<>();
   private NewActionMemberData memberData;
   private boolean duplicateTasks;
   private boolean newAction;

   public DuplicateWorkflowData() {
      // for jax-rs
   }

   public List<ArtifactId> getTeamWfIds() {
      return teamWfIds;
   }

   public void setTeamWfIds(List<ArtifactId> teamWfIds) {
      this.teamWfIds = teamWfIds;
   }

   public List<ArtifactId> getNewTeamWfIds() {
      return newTeamWfIds;
   }

   public void setNewTeamWfIds(List<ArtifactId> newTeamWfIds) {
      this.newTeamWfIds = newTeamWfIds;
   }

   public XResultData getRd() {
      return rd;
   }

   public void setRd(XResultData rd) {
      this.rd = rd;
   }

   public TransactionId getTransaction() {
      return transaction;
   }

   public void setTransaction(TransactionId transaction) {
      this.transaction = transaction;
   }

   public String getAsUserArtId() {
      return asUserArtId;
   }

   public void setAsUserArtId(String asUserArtId) {
      this.asUserArtId = asUserArtId;
   }

   public String getOriginatorArtId() {
      return originatorArtId;
   }

   public void setOriginatorArtId(String originatorArtId) {
      this.originatorArtId = originatorArtId;
   }

   public List<String> getAssigneeArtIds() {
      return assigneeArtIds;
   }

   public void setAssigneeArtIds(List<String> assigneeArtIds) {
      this.assigneeArtIds = assigneeArtIds;
   }

   public String getTitle() {
      return title;
   }

   public void setTitle(String title) {
      this.title = title;
   }

   public String getDescription() {
      return description;
   }

   public void setDescription(String description) {
      this.description = description;
   }

   public String getComment() {
      return comment;
   }

   public void setComment(String comment) {
      this.comment = comment;
   }

   public String getChangeType() {
      return changeType;
   }

   public void setChangeType(String changeType) {
      this.changeType = changeType;
   }

   public String getPriority() {
      return priority;
   }

   public void setPriority(String priority) {
      this.priority = priority;
   }

   public String getPoints() {
      return points;
   }

   public void setPoints(String points) {
      this.points = points;
   }

   public ArtifactId getTargetedVersionId() {
      return targetedVersionId;
   }

   public void setTargetedVersionId(ArtifactId targetedVersionId) {
      this.targetedVersionId = targetedVersionId;
   }

   public ArtifactId getSprintId() {
      return sprintId;
   }

   public void setSprintId(ArtifactId sprintId) {
      this.sprintId = sprintId;
   }

   public List<String> getFeatures() {
      return features;
   }

   public void setFeatures(List<String> features) {
      this.features = features;
   }

   public NewActionMemberData getMemberData() {
      return memberData;
   }

   public void setMemberData(NewActionMemberData memberData) {
      this.memberData = memberData;
   }

   public boolean isDuplicateTasks() {
      return duplicateTasks;
   }

   public void setDuplicateTasks(boolean duplicateTasks) {
      this.duplicateTasks = duplicateTasks;
   }

   public boolean isNewAction() {
      return newAction;
   }

   public void setNewAction(boolean newAction) {
      this.newAction = newAction;
   }
}
