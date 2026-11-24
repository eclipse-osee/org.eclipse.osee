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
package org.eclipse.osee.ats.ide.operation;

import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.jface.action.Action;
import org.eclipse.jface.resource.ImageDescriptor;
import org.eclipse.jface.window.Window;
import org.eclipse.osee.ats.api.review.ReviewFormalType;
import org.eclipse.osee.ats.api.util.AtsImage;
import org.eclipse.osee.ats.api.workdef.model.ReviewBlockType;
import org.eclipse.osee.ats.ide.editor.WorkflowEditor;
import org.eclipse.osee.ats.ide.internal.Activator;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.ats.ide.workflow.review.NewPeerReviewDialog;
import org.eclipse.osee.ats.ide.workflow.review.NewPeerToPeerReviewJob;
import org.eclipse.osee.ats.ide.workflow.teamwf.TeamWorkFlowArtifact;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.swt.ImageManager;

/**
 * Creates a peer review for the editor's team workflow. The related-to state defaults to the workflow's current state
 * unless a default state is supplied (e.g. a state section's Review footer).
 */
public class CreatePeerReviewAction extends Action {

   private final WorkflowEditor editor;
   private final String defaultStateName;

   public CreatePeerReviewAction(WorkflowEditor editor) {
      this(editor, null);
   }

   public CreatePeerReviewAction(WorkflowEditor editor, String defaultStateName) {
      super("Create New Peer Review");
      this.editor = editor;
      this.defaultStateName = defaultStateName;
      setToolTipText(getText());
   }

   @Override
   public void run() {
      try {
         if (editor.isDirty()) {
            editor.doSave(null);
            // Don't create the review against unsaved workflow changes if the save failed
            if (editor.isDirty()) {
               AWorkbench.popup("ERROR", "Workflow could not be saved; resolve unsaved changes and try again.");
               return;
            }
         }
         TeamWorkFlowArtifact teamWf = (TeamWorkFlowArtifact) editor.getWorkItem();
         NewPeerReviewDialog dialog = new NewPeerReviewDialog("Create New Peer Review",
            "Enter Title and Select Review Type.",
            AtsApiService.get().getWorkDefinitionService().getStateNames(teamWf.getWorkDefinition()),
            Strings.isValid(defaultStateName) ? defaultStateName : teamWf.getCurrentStateName(), null);
         dialog.setReviewTitle(AtsApiService.get().getReviewService().getDefaultReviewTitle(teamWf));
         if (dialog.open() == Window.OK) {
            if (!Strings.isValid(dialog.getReviewTitle())) {
               AWorkbench.popup("ERROR", "Must enter review title");
               return;
            }
            ReviewBlockType blockType =
               Strings.isValid(dialog.getBlockingType()) ? ReviewBlockType.valueOf(dialog.getBlockingType()) : null;
            ReviewFormalType reviewType =
               Strings.isValid(dialog.getReviewFormalType()) ? ReviewFormalType.valueOf(dialog.getReviewFormalType()) : null;
            NewPeerToPeerReviewJob job = new NewPeerToPeerReviewJob(teamWf, null, dialog.getReviewTitle(),
               dialog.getSelectedState(), blockType, reviewType);
            job.setUser(true);
            job.setPriority(Job.LONG);
            job.schedule();
         }
      } catch (Exception ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      }
   }

   @Override
   public ImageDescriptor getImageDescriptor() {
      return ImageManager.getImageDescriptor(AtsImage.PEER_REVIEW);
   }
}
