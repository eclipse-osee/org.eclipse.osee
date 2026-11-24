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
package org.eclipse.osee.ats.ide.integration.tests.ats.actions;

import java.util.Collection;
import org.eclipse.osee.ats.api.IAtsWorkItem;
import org.eclipse.osee.ats.api.workflow.WorkItemType;
import org.eclipse.osee.ats.core.workflow.AtsWorkflowSampleUtil;
import org.eclipse.osee.ats.ide.integration.tests.AtsApiService;
import org.eclipse.osee.framework.core.enums.CoreAttributeTypes;
import org.eclipse.osee.framework.core.enums.QueryOption;
import org.junit.Assert;
import org.junit.Test;

/**
 * Verifies that demo workflow samples are discoverable through their shared Static ID tag.
 *
 * @author Donald G. Dunne
 */
public class TestingOpenWorkflowSamplesTest {

   @Test
   public void testTagOneWorkflowPerWorkDefinition() {
      int expectedCount = AtsWorkflowSampleUtil.tagOneWorkflowPerWorkDefinition(AtsApiService.get());
      Collection<IAtsWorkItem> workflows = AtsApiService.get().getQueryService().createQuery(WorkItemType.WorkItem)
         .andAttr(CoreAttributeTypes.StaticId, AtsWorkflowSampleUtil.TESTING_OPEN_WORKFLOW_SAMPLES_STATIC_ID,
            QueryOption.EXACT_MATCH_OPTIONS)
         .getItems();
      Assert.assertTrue("Expected at least one tagged workflow", expectedCount > 0);
      Assert.assertEquals(expectedCount, workflows.size());
   }
}
