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

package org.eclipse.osee.ats.ide.integration.tests.ats.workflow.duplicate;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.eclipse.osee.ats.api.agile.IAgileFeatureGroup;
import org.eclipse.osee.ats.api.agile.IAgileSprint;
import org.eclipse.osee.ats.api.agile.IAgileTeam;
import org.eclipse.osee.ats.api.data.AtsRelationTypes;
import org.eclipse.osee.ats.api.demo.DemoArtifactToken;
import org.eclipse.osee.ats.api.user.AtsUser;
import org.eclipse.osee.ats.api.version.IAtsVersion;
import org.eclipse.osee.ats.api.workflow.IAtsTeamWorkflow;
import org.eclipse.osee.ats.api.workflow.NewActionMemberData;
import org.eclipse.osee.ats.api.workflow.clone.CloneData;
import org.eclipse.osee.ats.core.workflow.duplicate.CloneTeamWorkflowOperation;
import org.eclipse.osee.ats.ide.integration.tests.AtsApiService;
import org.eclipse.osee.ats.ide.integration.tests.ats.workflow.AtsTestUtil;
import org.eclipse.osee.ats.ide.workflow.teamwf.TeamWorkFlowArtifact;
import org.eclipse.osee.framework.core.data.ArtifactToken;
import org.eclipse.osee.framework.jdk.core.util.Lib;
import org.junit.AfterClass;
import org.junit.Assert;
import org.junit.Test;

public class CloneTeamWorkflowOperationTest {

   @AfterClass
   public static void cleanup() {
      AtsTestUtil.cleanupSimpleTest(CloneTeamWorkflowOperationTest.class.getSimpleName());
   }

   @Test
   public void testCloneWorkflowThroughActionService() {
      String testName = getClass().getSimpleName() + " - " + Lib.generateId();
      AtsTestUtil.cleanupAndReset(testName);
      try {
         TeamWorkFlowArtifact source = AtsTestUtil.getTeamWf();
         AtsUser user = AtsApiService.get().getUserService().getCurrentUser();
         CloneData data = new CloneData();
         data.setTitle(testName);
         data.setDesc("Clone description");
         data.setCreateNewAction(false);
         data.setOriginator(user);
         data.setAssignees(Arrays.asList(user));

         CloneData result = new CloneTeamWorkflowOperation(source, null, data, AtsApiService.get()).run();

         Assert.assertFalse(result.getResults().toString(), result.getResults().isErrors());
         Assert.assertTrue(result.getNewTeamWf().isValid());
         IAtsTeamWorkflow duplicate = AtsApiService.get().getWorkItemService().getTeamWf(result.getNewTeamWf());
         Assert.assertNotNull(duplicate);
         Assert.assertEquals(testName, duplicate.getName());
         Assert.assertEquals(source.getParentAction(), duplicate.getParentAction());
         Assert.assertEquals("Clone description", duplicate.getDescription());
         Assert.assertTrue(duplicate.getAssignees().contains(user));
      } finally {
         AtsTestUtil.cleanupSimpleTest(testName);
      }
   }

   @Test
   public void testCloneWorkflowWithMemberAndOverrides() {
      String testName = getClass().getSimpleName() + " - overrides - " + Lib.generateId();
      AtsTestUtil.cleanupAndReset(testName);
      try {
         IAtsTeamWorkflow source = AtsTestUtil.getTeamWf();
         AtsUser user = AtsApiService.get().getUserService().getCurrentUser();
         IAtsVersion version = AtsTestUtil.getVerArt1();
         IAgileTeam agileTeam = AtsApiService.get().getAgileService().getAgileTeam(source);
         IAgileSprint sprint = null;
         IAgileFeatureGroup feature = null;
         if (agileTeam != null) {
            List<IAgileSprint> sprints = new ArrayList<>(
               AtsApiService.get().getAgileService().getAgileSprints(agileTeam));
            if (!sprints.isEmpty()) {
               sprint = sprints.get(0);
            }
            List<IAgileFeatureGroup> features = new ArrayList<>(
               AtsApiService.get().getAgileService().getAgileFeatureGroups(agileTeam));
            if (!features.isEmpty()) {
               feature = features.get(0);
            }
         }
         ArtifactToken backlog = AtsApiService.get().getQueryService().getArtifact(DemoArtifactToken.SAW_Backlog);

         NewActionMemberData memberData = new NewActionMemberData();
         memberData.setMemberArt(backlog);
         memberData.setRelationType(AtsRelationTypes.Goal_Member.getRelationType());
         memberData.setRelationSide(AtsRelationTypes.Goal_Member.getSide());

         CloneData data = new CloneData();
         data.setTitle(testName);
         data.setDesc("Clone description with overrides");
         data.setCreateNewAction(true);
         data.setOriginator(user);
         data.setAssignees(Arrays.asList(user));
         data.setTargetedVersion(version);
         if (sprint != null) {
            data.setSprint(sprint);
         }
         if (feature != null) {
            data.setFeatures(Arrays.asList(feature.getName()));
         }
         CloneData result = new CloneTeamWorkflowOperation(source, memberData, data, AtsApiService.get()).run();

         Assert.assertFalse(result.getResults().toString(), result.getResults().isErrors());
         IAtsTeamWorkflow duplicate = AtsApiService.get().getWorkItemService().getTeamWf(result.getNewTeamWf());
         Assert.assertNotNull(duplicate);
         Assert.assertNotEquals(source.getParentAction(), duplicate.getParentAction());
         Assert.assertEquals(version.getArtifactId(),
            AtsApiService.get().getVersionService().getTargetedVersion(duplicate).getArtifactId());
         if (sprint != null) {
            Assert.assertEquals(sprint.getArtifactId(),
               AtsApiService.get().getAgileService().getSprint(duplicate).getArtifactId());
         }
         if (feature != null) {
             String featureName = feature.getName();
            Assert.assertTrue(AtsApiService.get().getAgileService().getFeatureGroups(duplicate).stream().anyMatch(
               group -> featureName.equals(group.getName())));
         }

         List<ArtifactToken> members = new ArrayList<>(
            AtsApiService.get().getRelationResolver().getRelated(backlog, AtsRelationTypes.Goal_Member));
         Assert.assertFalse(members.isEmpty());
         Assert.assertEquals(duplicate.getArtifactId().getId(), members.get(members.size() - 1).getId());
      } finally {
         AtsTestUtil.cleanupSimpleTest(testName);
      }
   }
}
