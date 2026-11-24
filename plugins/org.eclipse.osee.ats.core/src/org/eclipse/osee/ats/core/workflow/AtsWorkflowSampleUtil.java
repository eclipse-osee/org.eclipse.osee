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
package org.eclipse.osee.ats.core.workflow;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import org.eclipse.osee.ats.api.AtsApi;
import org.eclipse.osee.ats.api.IAtsWorkItem;
import org.eclipse.osee.ats.api.data.AtsAttributeTypes;
import org.eclipse.osee.ats.api.util.IAtsChangeSet;
import org.eclipse.osee.ats.api.workdef.model.WorkDefinition;
import org.eclipse.osee.ats.api.workflow.WorkItemType;
import org.eclipse.osee.framework.core.enums.CoreAttributeTypes;
import org.eclipse.osee.framework.core.enums.QueryOption;

/**
 * Tags the lowest-id workflow of each work definition with a Static ID so "Testing - Open ATS Workflow Samples" can
 * open one sample per work definition. Run at the end of demo database populate and by its integration test; it loads
 * every workflow of each work definition, so it is not intended for production-size databases.
 */
public final class AtsWorkflowSampleUtil {

   public static final String TESTING_OPEN_WORKFLOW_SAMPLES_STATIC_ID = "TestingOpenWorkflowSamples";

   private AtsWorkflowSampleUtil() {
      // Utility class
   }

   /**
    * Run during dbinit to tag a sample workflow for every work definition in demo db
    *
    * @return number of work definitions that have at least one workflow (tagged now or previously)
    */
   public static int tagOneWorkflowPerWorkDefinition(AtsApi atsApi) {
      IAtsChangeSet changes = atsApi.createChangeSet("Tag workflow samples for testing");
      int sampleCount = 0;
      for (WorkDefinition workDefinition : atsApi.getWorkDefinitionService().getAllWorkDefinitions()) {
         Collection<IAtsWorkItem> queryResults = atsApi.getQueryService().createQuery(WorkItemType.WorkItem).andAttr(
            AtsAttributeTypes.WorkflowDefinitionReference, String.valueOf(workDefinition.getId()),
            QueryOption.EXACT_MATCH_OPTIONS).getItems();
         List<IAtsWorkItem> workflows = new ArrayList<>(queryResults);
         workflows.sort(Comparator.comparing(IAtsWorkItem::getId));
         if (!workflows.isEmpty()) {
            sampleCount++;
            if (!hasTaggedWorkflow(atsApi, workflows)) {
               changes.addAttribute(workflows.get(0), CoreAttributeTypes.StaticId,
                  TESTING_OPEN_WORKFLOW_SAMPLES_STATIC_ID);
            }
         }
      }
      changes.executeIfNeeded();
      return sampleCount;
   }

   private static boolean hasTaggedWorkflow(AtsApi atsApi, Collection<IAtsWorkItem> workflows) {
      for (IAtsWorkItem workflow : workflows) {
         if (atsApi.getAttributeResolver().getAttributesToStringList(workflow, CoreAttributeTypes.StaticId).contains(
            TESTING_OPEN_WORKFLOW_SAMPLES_STATIC_ID)) {
            return true;
         }
      }
      return false;
   }
}
