/*********************************************************************
 * Copyright (c) 2024 Boeing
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

package org.eclipse.osee.ats.ide.navigate;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.eclipse.jface.dialogs.Dialog;
import org.eclipse.jface.dialogs.IDialogConstants;
import org.eclipse.jface.window.Window;
import org.eclipse.osee.ats.api.data.AtsUserGroups;
import org.eclipse.osee.ats.api.util.AtsImage;
import org.eclipse.osee.ats.api.workdef.model.WorkDefinition;
import org.eclipse.osee.ats.core.workflow.AtsWorkflowSampleUtil;
import org.eclipse.osee.ats.ide.editor.WorkflowEditor;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.ats.ide.workflow.AbstractWorkflowArtifact;
import org.eclipse.osee.framework.core.data.OseeData;
import org.eclipse.osee.framework.core.enums.CoreAttributeTypes;
import org.eclipse.osee.framework.core.enums.QueryOption;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.skynet.core.artifact.search.ArtifactQuery;
import org.eclipse.osee.framework.ui.plugin.xnavigate.XNavigateComposite.TableLoadOption;
import org.eclipse.osee.framework.ui.plugin.xnavigate.XNavigateItemAction;
import org.eclipse.osee.framework.ui.skynet.artifact.editor.ArtifactEditor;
import org.eclipse.osee.framework.ui.skynet.results.ResultsEditor;
import org.eclipse.osee.framework.ui.skynet.results.XResultDataUI;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.Widgets;
import org.eclipse.swt.SWT;
import org.eclipse.swt.layout.GridData;
import org.eclipse.swt.layout.GridLayout;
import org.eclipse.swt.widgets.Button;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;
import org.eclipse.swt.widgets.Label;
import org.eclipse.swt.widgets.Shell;

/**
 * Opens workflows tagged as samples in Workflow Editor, HTML from server and the Artifact Editor and reports results.
 *
 * @author Donald G. Dunne
 */
public class TestingOpenWorkflowSamples extends XNavigateItemAction {

   private static final String TITLE = "Testing - Open ATS Workflow Samples";

   public TestingOpenWorkflowSamples() {
      super(TITLE, AtsImage.WORKFLOW, Arrays.asList(AtsUserGroups.AtsAdmin), AtsNavigateViewItems.ATS_ADMIN_TESTING);
   }

   @Override
   public void run(TableLoadOption... tableLoadOptions) {
      Displays.ensureInDisplayThread(new Runnable() {
         @Override
         public void run() {
            OpenWorkflowSamplesDialog dialog = new OpenWorkflowSamplesDialog(Displays.getActiveShell());
            if (dialog.open() != Window.OK) {
               return;
            }
            XResultData rd = getResults(dialog.isOpenWfe(), dialog.isOpenHtml(), dialog.isOpenAe());
            XResultDataUI.reportAndOpen(rd, TITLE, OseeData.getPath().toFile(), "OpenWorkDefExamples.html", true);
         }
      });
   }

   public static XResultData getResults(boolean openWfe, boolean openHtml, boolean openAe) {
      XResultData rd = new XResultData();
      rd.log("Opening workflows tagged as examples\n");
      rd.logf("Editors: WFE=%s, HTML=%s, AE=%s%n", openWfe, openHtml, openAe);

      List<String> allIds = new ArrayList<>();
      List<String> openedLines = new ArrayList<>();
      List<Artifact> artifacts = ArtifactQuery.getArtifactListFromAttribute(CoreAttributeTypes.StaticId,
         AtsWorkflowSampleUtil.TESTING_OPEN_WORKFLOW_SAMPLES_STATIC_ID, AtsApiService.get().getAtsBranch(),
         QueryOption.TOKEN_COUNT__MATCH, QueryOption.TOKEN_DELIMITER__EXACT, QueryOption.TOKEN_MATCH_ORDER__MATCH);
      reportUncoveredWorkDefinitions(rd, artifacts);
      if (artifacts.isEmpty()) {
         rd.log("No tagged sample workflows found\n");
      }
      for (int index = 0; index < artifacts.size(); index++) {
         Artifact artifact = artifacts.get(index);
         if (!(artifact instanceof AbstractWorkflowArtifact)) {
            rd.logf("Skipping non-workflow artifact [%s]\n", artifact.getIdString());
            continue;
         }
         AbstractWorkflowArtifact workflow = (AbstractWorkflowArtifact) artifact;
         rd.logf("\n=== Work Def: %s (id=%s) ===\n", workflow.getWorkDefinition().getName(),
            workflow.getWorkDefinition().getId());
         String artInfo = String.format("[%s] type=[%s] id=[%s]", artifact.getName(), artifact.getArtifactTypeName(),
            artifact.getIdString());
         openedLines.add(String.format("%s - %s - %s", workflow.getAtsId(), workflow.getWorkDefinition().getName(),
            artifact.getName()));

         if (openWfe) {
            try {
               WorkflowEditor.editArtifact(workflow);
               rd.logf("   WFE opened: %s\n", artInfo);
            } catch (Exception ex) {
               rd.errorf("   WFE error: %s - %s\n", artInfo, ex.getMessage());
            }
         }

         if (openHtml) {
            try {
               String html = AtsApiService.get().getServerEndpoints().getActionUiEndpoint().getWorkflowHtml(
                  artifact.getIdString());
               ResultsEditor.open("Workflow", artifact.getName(), html);
               rd.logf("   WFE HTML opened: %s\n", artInfo);
            } catch (Exception ex) {
               rd.errorf("   WFE HTML error: %s - %s\n", artInfo, ex.getMessage());
            }
         }

         if (openAe) {
            try {
               ArtifactEditor.editArtifact(artifact);
               rd.logf("   ArtEd opened: %s\n", artInfo);
            } catch (Exception ex) {
               rd.errorf("   ArtEd error: %s - %s\n", artInfo, ex.getMessage());
            }
         }

         allIds.add(artifact.getIdString());
      }

      rd.logf("\n\n=== All Workflow IDs (comma delimited) ===\n%s\n", String.join(",", allIds));

      rd.logf("\n\n=== All Items Opened ===\n");
      for (String line : openedLines) {
         rd.logf("%s\n", line);
      }

      return rd;
   }

   private static void reportUncoveredWorkDefinitions(XResultData rd, Collection<Artifact> artifacts) {
      Set<Long> coveredWorkDefIds = new HashSet<>();
      for (Artifact artifact : artifacts) {
         if (artifact instanceof AbstractWorkflowArtifact) {
            coveredWorkDefIds.add(((AbstractWorkflowArtifact) artifact).getWorkDefinition().getId());
         }
      }
      List<WorkDefinition> uncovered = new ArrayList<>();
      for (WorkDefinition workDef : AtsApiService.get().getWorkDefinitionService().getAllWorkDefinitions()) {
         if (!coveredWorkDefIds.contains(workDef.getId())) {
            uncovered.add(workDef);
         }
      }
      uncovered.sort(Comparator.comparing(WorkDefinition::toStringWithId));
      rd.logf("%n=== Registered Work Definitions Not Covered by Tagged Samples (%d) ===%n", uncovered.size());
      for (WorkDefinition workDef : uncovered) {
         rd.logf("%s%n", workDef.toStringWithId());
      }
      if (uncovered.isEmpty()) {
         rd.log("All registered Work Definitions are covered.\n");
      }
      rd.log("\n");
   }

   @Override
   public String getDescription() {
      return "Open workflows tagged as samples in the selected editors (Workflow Editor, Workflow HTML, Artifact " //
         + "Editor) with a results report.";
   }

   private static final class OpenWorkflowSamplesDialog extends Dialog {

      private Button aeButton;
      private Button htmlButton;
      private Button wfeButton;
      private boolean openAe;
      private boolean openHtml;
      private boolean openWfe;

      private OpenWorkflowSamplesDialog(Shell parentShell) {
         super(parentShell);
      }

      @Override
      protected Control createDialogArea(Composite parent) {
         Composite area = (Composite) super.createDialogArea(parent);
         Composite body = new Composite(area, SWT.NONE);
         body.setLayoutData(new GridData(SWT.FILL, SWT.FILL, true, true));
         body.setLayout(new GridLayout(1, false));

         Label message = new Label(body, SWT.WRAP);
         message.setLayoutData(new GridData(SWT.FILL, SWT.CENTER, true, false));
         message.setText(
            "Select which editors to open for each tagged workflow sample.\n\n" + "This may open many editors.");

         wfeButton = new Button(body, SWT.CHECK);
         wfeButton.setText("Workflow Editor (WFE)");
         wfeButton.setSelection(true);
         htmlButton = new Button(body, SWT.CHECK);
         htmlButton.setText("Workflow HTML");
         aeButton = new Button(body, SWT.CHECK);
         aeButton.setText("Artifact Editor (AE)");
         for (Button button : new Button[] {wfeButton, htmlButton, aeButton}) {
            button.addListener(SWT.Selection, e -> updateOkButton());
         }
         return area;
      }

      @Override
      protected void createButtonsForButtonBar(Composite parent) {
         super.createButtonsForButtonBar(parent);
         updateOkButton();
      }

      /**
       * OK needs at least one editor selected; otherwise the run would only produce an empty report.
       */
      private void updateOkButton() {
         Button okButton = getButton(IDialogConstants.OK_ID);
         if (Widgets.isAccessible(okButton)) {
            okButton.setEnabled(wfeButton.getSelection() || htmlButton.getSelection() || aeButton.getSelection());
         }
      }

      @Override
      protected void configureShell(Shell shell) {
         super.configureShell(shell);
         shell.setText(TITLE);
      }

      @Override
      protected void okPressed() {
         openWfe = wfeButton.getSelection();
         openHtml = htmlButton.getSelection();
         openAe = aeButton.getSelection();
         super.okPressed();
      }

      private boolean isOpenWfe() {
         return openWfe;
      }

      private boolean isOpenHtml() {
         return openHtml;
      }

      private boolean isOpenAe() {
         return openAe;
      }
   }
}
