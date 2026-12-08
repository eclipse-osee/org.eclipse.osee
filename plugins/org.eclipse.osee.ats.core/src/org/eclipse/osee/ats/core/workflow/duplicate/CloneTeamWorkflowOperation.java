/*******************************************************************************
 * Copyright (c) 2021 Boeing.
 * All rights reserved. This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v1.0
 * which accompanies this distribution, and is available at
 * http://www.eclipse.org/legal/epl-v10.html
 *
 * Contributors:
 *     Boeing - initial API and implementation
 *******************************************************************************/
package org.eclipse.osee.ats.core.workflow.duplicate;

import java.util.ArrayList;
import java.util.Arrays;
import org.eclipse.osee.ats.api.AtsApi;
import org.eclipse.osee.ats.api.user.AtsUser;
import org.eclipse.osee.ats.api.workflow.IAtsTeamWorkflow;
import org.eclipse.osee.ats.api.workflow.NewActionMemberData;
import org.eclipse.osee.ats.api.workflow.clone.CloneData;
import org.eclipse.osee.ats.api.workflow.clone.DuplicateWorkflowData;
import org.eclipse.osee.framework.jdk.core.util.Strings;

/**
 * @author Donald G. Dunne
 */
public class CloneTeamWorkflowOperation {

   private final CloneData data;
   private final AtsApi atsApi;
   private final IAtsTeamWorkflow teamWf;
   private final NewActionMemberData memberData;

   public CloneTeamWorkflowOperation(IAtsTeamWorkflow teamWf, NewActionMemberData memberData, CloneData cloneData,
      AtsApi atsApi) {
      this.teamWf = teamWf;
      this.data = cloneData;
      this.atsApi = atsApi;
      this.memberData = memberData;
   }

   public CloneData run() {
      String newTitle = data.getTitle();
      DuplicateWorkflowData duplicateData = new DuplicateWorkflowData();
      duplicateData.setTeamWfIds(Arrays.asList(teamWf.getArtifactId()));
      duplicateData.setTitle(newTitle);
      duplicateData.setNewAction(data.isCreateNewAction());
      duplicateData.setComment("Clone from " + teamWf.toStringWithId());
      duplicateData.setMemberData(memberData);
      duplicateData.setAsUserArtId(atsApi.getUserService().getCurrentUser().getArtifactId().getIdString());
      String desc = data.getDesc();
      if (Strings.isInValid(desc)) {
         desc = teamWf.getDescription();
      }
      duplicateData.setDescription(desc);
      duplicateData.setOriginatorArtId(data.getOriginator() == null ? null :
         data.getOriginator().getArtifactId().getIdString());
      if (data.getAssignees() != null) {
         duplicateData.setAssigneeArtIds(new ArrayList<>());
         for (AtsUser assignee : data.getAssignees()) {
            duplicateData.getAssigneeArtIds().add(assignee.getArtifactId().getIdString());
         }
      }
      duplicateData.setChangeType(data.getChangeType());
      duplicateData.setPriority(data.getPriority());
      duplicateData.setPoints(data.getPoints());
      if (data.getTargetedVersion() != null) {
         duplicateData.setTargetedVersionId(data.getTargetedVersion().getArtifactId());
      }
      if (data.getSprint() != null) {
         duplicateData.setSprintId(data.getSprint().getArtifactId());
      }
      duplicateData.getFeatures().addAll(data.getFeatures());

      DuplicateWorkflowData duplicateResult = atsApi.getActionService().duplicateWorkflowAsIs(duplicateData);
      data.getResults().merge(duplicateResult.getRd());
      if (!data.getResults().isErrors() && !duplicateResult.getNewTeamWfIds().isEmpty()) {
         data.setNewTeamWf(duplicateResult.getNewTeamWfIds().get(0));
      }

      return data;
   }

}
