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

package org.eclipse.osee.ats.ide.workflow.duplicate;

import org.eclipse.osee.ats.api.data.AtsAttributeTypes;
import org.eclipse.osee.ats.api.workflow.IAtsTeamWorkflow;
import org.eclipse.osee.ats.core.demo.DemoUtil;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.framework.core.data.ArtifactToken;
import org.eclipse.osee.framework.core.enums.CoreBranches;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.jdk.core.util.Lib;
import org.eclipse.osee.framework.ui.skynet.blam.BlamEditor;
import org.eclipse.osee.framework.ui.skynet.blam.VariableMap;
import org.eclipse.osee.framework.ui.skynet.blam.test.AbstractBlamTest;

/**
 * @author Donald G. Dunne
 */
public class DuplicateWorkflowBlamTest extends AbstractBlamTest {

   public DuplicateWorkflowBlamTest() {
      super(new DuplicateWorkflowBlam());
   }

   @Override
   protected void runDemoTest(BlamEditor editor, XResultData rd) throws Exception {
      String title = getClass().getSimpleName() + " - " + Lib.generateId();
      IAtsTeamWorkflow source = DemoUtil.getSawCodeCommittedWf();
      try {
         setSelected(DuplicateWorkflowBlam.TEAM_WORKFLOW, source.getStoreObject());
         setSelected(DuplicateWorkflowBlam.DUPLICATE_METHOD, DuplicateWorkflowBlam.DUPLICATE_WORKFLOW);
         setSelected(DuplicateWorkflowBlam.DUPLICATE_TASKS, false);
         setSelected(DuplicateWorkflowBlam.TITLE, title);

         editor.executeBlam(rd);
         if (rd.isErrors()) {
            return;
         }

         VariableMap varMap = editor.getOverviewPage().getVariableMap();
         rd.assertNotNull(varMap.getValue(DuplicateWorkflowBlam.TEAM_WORKFLOW));
         rd.assertNotNull(varMap.getValue(DuplicateWorkflowBlam.DUPLICATE_METHOD));
         rd.assertNotNull(varMap.getValue(DuplicateWorkflowBlam.DUPLICATE_TASKS));
         rd.assertNotNull(varMap.getValue(DuplicateWorkflowBlam.TITLE));

         ArtifactToken duplicateToken =
            AtsApiService.get().getQueryService().getArtifactByNameOrSentinel(source.getArtifactType(), title);
         if (duplicateToken.isInvalid()) {
            rd.errorf("Duplicate workflow was not created: %s", title);
            return;
         }
         IAtsTeamWorkflow duplicate = AtsApiService.get().getWorkItemService().getTeamWf(duplicateToken);
         rd.assertEquals(AtsApiService.get().getAttributeResolver().getSoleAttributeValue(source,
            AtsAttributeTypes.Description, ""), AtsApiService.get().getAttributeResolver().getSoleAttributeValue(
               duplicate, AtsAttributeTypes.Description, ""));
      } finally {
         cleanupSimpleTest(getClass().getSimpleName(), CoreBranches.COMMON);
      }
   }

}
