/*********************************************************************
 * Copyright (c) 2004, 2007 Boeing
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

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import org.eclipse.core.runtime.IProgressMonitor;
import org.eclipse.osee.ats.api.data.AtsArtifactTypes;
import org.eclipse.osee.ats.api.user.AtsUser;
import org.eclipse.osee.ats.api.util.AtsImage;
import org.eclipse.osee.ats.api.util.AtsUtil;
import org.eclipse.osee.ats.api.util.IValidatingOperation;
import org.eclipse.osee.ats.api.workflow.IAtsTeamWorkflow;
import org.eclipse.osee.ats.api.workflow.clone.DuplicateWorkflowData;
import org.eclipse.osee.ats.core.workflow.util.DuplicateWorkflowAtStartStateOperation;
import org.eclipse.osee.ats.ide.blam.AbstractAtsBlam;
import org.eclipse.osee.ats.ide.editor.WorkflowEditor;
import org.eclipse.osee.ats.ide.internal.Activator;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.ats.ide.navigate.AtsNavigateViewItems;
import org.eclipse.osee.ats.ide.util.AtsUtilClient;
import org.eclipse.osee.ats.ide.workflow.teamwf.TeamWorkFlowArtifact;
import org.eclipse.osee.framework.core.widget.XWidgetData;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.jdk.core.util.AXml;
import org.eclipse.osee.framework.jdk.core.util.Collections;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.plugin.xnavigate.XNavItemCat;
import org.eclipse.osee.framework.ui.skynet.blam.AbstractBlam;
import org.eclipse.osee.framework.ui.skynet.blam.VariableMap;
import org.eclipse.osee.framework.ui.skynet.results.XResultDataUI;
import org.eclipse.osee.framework.ui.skynet.widgets.XWidget;
import org.eclipse.osee.framework.ui.skynet.widgets.util.XWidgetSwtRenderer;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.XXListArtifactDropWidget;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.util.listen.XModifiedListener;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.ui.forms.widgets.FormToolkit;
import org.osgi.service.component.annotations.Component;

/**
 * @author Donald G. Dunne
 */
@Component(service = AbstractBlam.class, immediate = true)
public class DuplicateWorkflowBlam extends AbstractAtsBlam {

   private static final String BLAM_NAME = "Duplicate Workflow";
   final static String TEAM_WORKFLOW = "Team Workflow (drop here)";
   final static String DUPLICATE_WORKFLOW =
      "Duplicate Workflow - creates carbon copy with all fields and assignees intact.";
   private final static String CREATE_NEW_WORFLOW_IN_START_STATE =
      "Create new Workflow - creates new workflow in start state with current assignees.";
   final static String DUPLICATE_TASKS = "Duplicate Tasks - only valid for Duplicate Workflow";
   final static String DUPLICATE_METHOD = "Duplicate Method";
   final static String TITLE = "New Title (blank for same title or for multiple workflows)";

   private Collection<? extends TeamWorkFlowArtifact> defaultTeamWorkflows;

   //////////////////////////////////////////
   // Constructors
   //////////////////////////////////////////

   public DuplicateWorkflowBlam() {
      super(BLAM_NAME, AtsImage.WORKFLOW);
   }

   //////////////////////////////////////////
   // Widgets
   //////////////////////////////////////////

   @Override
   public List<XWidgetData> getXWidgetItems() {
      createWidgetBuilder();
      wb.andListDropWidget(TEAM_WORKFLOW);
      wb.andStringsSelWidget(DUPLICATE_METHOD,
         Arrays.asList(CREATE_NEW_WORFLOW_IN_START_STATE, DUPLICATE_WORKFLOW)).andHorizLabel().andRequired();
      wb.andCheckBoxWidget(DUPLICATE_TASKS).andDefault("false");
      wb.andTextWidget(TITLE).andHorizLabel().andDefault(getDefaultTitle());
      return wb.getXWidgetDatas();
   }

   @Override
   public void widgetCreated(XWidget xWidget, FormToolkit toolkit, Artifact art, XWidgetSwtRenderer xWidgetSwtRenderer,
      XModifiedListener modListener, boolean isEditable) {
      super.widgetCreated(xWidget, toolkit, art, xWidgetSwtRenderer, modListener, isEditable);
      if (xWidget.getLabel().equals(TEAM_WORKFLOW) && defaultTeamWorkflows != null) {
         XXListArtifactDropWidget viewer = (XXListArtifactDropWidget) xWidget;
         viewer.setSelected(Collections.castAll(defaultTeamWorkflows));
      }
   }

   //////////////////////////////////////////
   // Operation
   //////////////////////////////////////////

   @Override
   public void runOperation(final VariableMap variableMap, IProgressMonitor monitor) {
      Runnable duplicateOperation = () -> runDuplicateOperation(variableMap);
      if (AtsUtil.isInTest()) {
         duplicateOperation.run();
      } else {
         Displays.ensureInDisplayThread(duplicateOperation);
      }
   }

   private void runDuplicateOperation(VariableMap variableMap) {
      try {
         List<Artifact> artifacts = variableMap.getArtifacts(TEAM_WORKFLOW);
         boolean duplicateTasks = variableMap.getBoolean(DUPLICATE_TASKS);
         boolean createNewWorkflow =
            variableMap.getString(DUPLICATE_METHOD).equals(CREATE_NEW_WORFLOW_IN_START_STATE);
         boolean duplicateWorkflow = variableMap.getString(DUPLICATE_METHOD).equals(DUPLICATE_WORKFLOW);
         String title = variableMap.getString(TITLE);

         if (artifacts.isEmpty()) {
            showError("Must drag in Team Workflow to duplicate.");
            return;
         }
         if (!createNewWorkflow && !duplicateWorkflow) {
            showError("Please select \"Duplicate Method\".");
            return;
         }
         if (duplicateTasks && createNewWorkflow) {
            showError("Can not create workflow as new and duplicate tasks.");
            return;
         }
         Artifact artifact = artifacts.iterator().next();
         if (!artifact.isOfType(AtsArtifactTypes.TeamWorkflow)) {
            showError("Artifact MUST be Team Workflow");
            return;
         }

         Collection<IAtsTeamWorkflow> teamWfs = new ArrayList<>();
         for (Artifact art : artifacts) {
            IAtsTeamWorkflow teamWf = AtsApiService.get().getWorkItemService().getTeamWf(art);
            if (teamWf != null) {
               teamWfs.add(teamWf);
            }
         }
         if (teamWfs.isEmpty()) {
            showError("No Team Workflows could be resolved.");
            return;
         }
         if (createNewWorkflow) {
            handleCreateNewWorkflow(teamWfs, title);
         } else {
            handleCreateDuplicate(teamWfs, duplicateTasks, title);
         }
      } catch (Exception ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      } finally {
         AtsUtilClient.setEmailEnabled(true);
      }
   }

   private void showError(String message) {
      if (AtsUtil.isInTest()) {
         log(message);
      } else {
         Displays.ensureInDisplayThread(() -> AWorkbench.popup("ERROR", message));
      }
   }

   //////////////////////////////////////////
   // Helpers
   //////////////////////////////////////////

   private void handleCreateNewWorkflow(Collection<IAtsTeamWorkflow> teamWfs, String title) {
      AtsUser user = AtsApiService.get().getUserService().getCurrentUser();

      DuplicateWorkflowAtStartStateOperation op =
         new DuplicateWorkflowAtStartStateOperation(teamWfs, title, user, AtsApiService.get());
      IValidatingOperation operation = op;

      XResultData results = validateAndRun(operation);

      if (!results.isErrors()) {
         openWorkflowEditors(op.getResults().values());
      }
   }

   private XResultData validateAndRun(IValidatingOperation operation) {
      XResultData results = operation.validate();

      if (results.isErrors()) {
         XResultDataUI.report(results, getName());
         return results;
      }

      results = operation.run();
      if (results.isErrors()) {
         XResultDataUI.report(results, getName());
         return results;
      }
      return results;
   }

   private void handleCreateDuplicate(Collection<IAtsTeamWorkflow> teamWfs, boolean duplicateTasks, String title) {
      AtsUser user = AtsApiService.get().getUserService().getCurrentUser();

      DuplicateWorkflowData data = new DuplicateWorkflowData();
      for (IAtsTeamWorkflow teamWf : teamWfs) {
         data.getTeamWfIds().add(teamWf.getArtifactId());
      }
      data.setAsUserArtId(user.getArtifactId().getIdString());
      data.setTitle(title);
      data.setDuplicateTasks(duplicateTasks);
      DuplicateWorkflowData result = AtsApiService.get().getActionService().duplicateWorkflowAsIs(data);
      if (!result.getRd().isErrors()) {
         List<IAtsTeamWorkflow> newTeamWfs = new ArrayList<>();
         for (org.eclipse.osee.framework.core.data.ArtifactId teamWfId : result.getNewTeamWfIds()) {
            newTeamWfs.add(AtsApiService.get().getWorkItemService().getTeamWf(teamWfId));
         }
         openWorkflowEditors(newTeamWfs);
      }
   }

   private void openWorkflowEditors(Collection<IAtsTeamWorkflow> teamWfs) {
      if (!AtsUtil.isInTest()) {
         Displays.ensureInDisplayThread(() -> {
            for (IAtsTeamWorkflow teamWf : teamWfs) {
               WorkflowEditor.edit(teamWf);
            }
         });
      }
   }

   /**
    * Return "Copy of"-title if all titles of workflows are the same, else ""
    */
   private String getDefaultTitle() {
      if (defaultTeamWorkflows != null && defaultTeamWorkflows.size() == 1) {
         return AXml.textToXml("Copy of " + defaultTeamWorkflows.iterator().next().getName());
      } else {
         return "";
      }
   }

   /**
    * @return the defaultTeamWorkflows
    */
   public Collection<? extends TeamWorkFlowArtifact> getDefaultTeamWorkflows() {
      return defaultTeamWorkflows;
   }

   /**
    * @param defaultTeamWorkflows the defaultTeamWorkflows to set
    */
   public void setDefaultTeamWorkflows(Collection<? extends TeamWorkFlowArtifact> defaultTeamWorkflows) {
      this.defaultTeamWorkflows = defaultTeamWorkflows;
   }

   //////////////////////////////////////////
   // Categories & Description
   //////////////////////////////////////////

   @Override
   public Collection<XNavItemCat> getCategories() {
      return Arrays.asList(AtsNavigateViewItems.ATS_UTIL);
   }

   @Override
   public String getDescriptionUsage() {
      return "Duplicate team workflow(s) as a carbon copy (all fields/states/assignees will be exactly as they are) or as new workflows in start state.";
   }

}
