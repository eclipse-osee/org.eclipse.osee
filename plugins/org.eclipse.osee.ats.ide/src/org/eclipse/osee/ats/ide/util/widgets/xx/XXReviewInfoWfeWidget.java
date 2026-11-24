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
package org.eclipse.osee.ats.ide.util.widgets.xx;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.eclipse.core.runtime.IProgressMonitor;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Status;
import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.jface.dialogs.IMessageProvider;
import org.eclipse.jface.dialogs.MessageDialog;
import org.eclipse.jface.window.Window;
import org.eclipse.osee.ats.api.review.IAtsAbstractReview;
import org.eclipse.osee.ats.api.review.ReviewFormalType;
import org.eclipse.osee.ats.api.util.IAtsChangeSet;
import org.eclipse.osee.ats.api.util.WidgetIdAts;
import org.eclipse.osee.ats.api.workdef.IStateToken;
import org.eclipse.osee.ats.api.workdef.model.ReviewBlockType;
import org.eclipse.osee.ats.api.workflow.transition.TransitionData;
import org.eclipse.osee.ats.api.workflow.transition.TransitionOption;
import org.eclipse.osee.ats.api.workflow.transition.TransitionResults;
import org.eclipse.osee.ats.core.workflow.state.TeamState;
import org.eclipse.osee.ats.ide.editor.tab.workflow.section.WfeWorkflowSection;
import org.eclipse.osee.ats.ide.internal.Activator;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.ats.ide.util.widgets.util.XXWorkItemData;
import org.eclipse.osee.ats.ide.workflow.AbstractWorkflowArtifact;
import org.eclipse.osee.ats.ide.workflow.review.AbstractReviewArtifact;
import org.eclipse.osee.ats.ide.workflow.review.NewPeerReviewDialog;
import org.eclipse.osee.ats.ide.workflow.review.NewPeerToPeerReviewJob;
import org.eclipse.osee.ats.ide.workflow.review.ReviewManager;
import org.eclipse.osee.ats.ide.workflow.teamwf.TeamWorkFlowArtifact;
import org.eclipse.osee.ats.ide.world.WorldEditor;
import org.eclipse.osee.ats.ide.world.WorldEditorSimpleProvider;
import org.eclipse.osee.framework.core.widget.WidgetId;
import org.eclipse.osee.framework.core.widget.XOption;
import org.eclipse.osee.framework.jdk.core.type.OseeCoreException;
import org.eclipse.osee.framework.jdk.core.util.Collections;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.skynet.widgets.XWidget;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.XXLabelValueWidget;
import org.eclipse.osee.framework.ui.swt.ALayout;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.Widgets;
import org.eclipse.swt.SWT;
import org.eclipse.swt.events.MouseAdapter;
import org.eclipse.swt.events.MouseEvent;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Label;
import org.eclipse.ui.forms.IMessageManager;
import org.eclipse.ui.forms.events.HyperlinkEvent;
import org.eclipse.ui.forms.events.IHyperlinkListener;
import org.eclipse.ui.forms.widgets.Hyperlink;
import org.osgi.service.component.annotations.Component;

/**
 * Displays the review total and review-state counts for a workflow.
 *
 * @author Donald G. Dunne
 */
@Component(service = XWidget.class, immediate = true)
public class XXReviewInfoWfeWidget extends XXLabelValueWidget {

   public static final WidgetId ID = WidgetIdAts.XXReviewInfoWfeWidget;

   protected XXWorkItemData xxWid = XXWorkItemData.SENTINEL;
   private final Composite comp;
   private Hyperlink createPeerReviewHyperlink;
   private Label createPeerReviewSpacer;
   private final IStateToken forState;
   private final Object refreshLock = new Object();
   private final List<Composite> stateComps = new ArrayList<>();
   private final TeamWorkFlowArtifact teamArt;
   private final WfeWorkflowSection workflowSection;
   private int reviewCount = -1;
   private String reviewSignature;
   private List<AbstractReviewArtifact> reviews = new ArrayList<>();
   private boolean refreshQueued;
   private boolean refreshRequested;

   public XXReviewInfoWfeWidget() {
      this(null, null, null, null);
   }

   public XXReviewInfoWfeWidget(WfeWorkflowSection workflowSection, TeamWorkFlowArtifact teamArt,
      IStateToken forState, Composite comp) {
      super(ID, "Reviews", "");
      this.workflowSection = workflowSection;
      this.teamArt = teamArt;
      this.forState = forState;
      this.comp = comp;
      remove(XOption.READ);
      remove(XOption.VAL_SINGLE_SEL);
      set(XOption.WRITE, XOption.BUTTON_HYPER, XOption.VAL_NOT_APPLICABLE);
      if (teamArt != null) {
         xxWid = XXWorkItemData.get((Artifact) teamArt);
      }
      setToolTip("Blocking Reviews must be completed before transition.  Select to view all reviews.");
      if (Widgets.isAccessible(comp)) {
         createWidgets(workflowSection.getManagedForm(), comp, 6);
      }
   }

   @Override
   protected void createLabelWidget() {
      super.createLabelWidget();
      addAdminRightClickOption();
   }

   @Override
   public boolean handleSelection() {
      if (reviews.isEmpty()) {
         AWorkbench.popup("No Reviews Found");
      } else {
         WorldEditor.open(new WorldEditorSimpleProvider("Reviews for " + teamArt.toStringWithAtsId(),
            Collections.castAll(reviews)));
      }
      return false;
   }

   @Override
   protected String getSelectToModifyMsg() {
      return "Select to open all reviews";
   }

   @Override
   protected void initializeSelected() {
      setSelected("Loading...", false);
   }

   @Override
   public void refresh() {
      synchronized (refreshLock) {
         if (refreshQueued) {
            refreshRequested = true;
            return;
         }
         refreshQueued = true;
      }
      Job job = new Job("Refresh Workflow Review Information") {
         @Override
         protected IStatus run(IProgressMonitor monitor) {
            try {
               ReviewInfo reviewInfo = getReviewInfo();
               Displays.ensureInDisplayThread(() -> refreshReviewInfo(reviewInfo));
            } catch (Exception ex) {
               OseeLog.log(Activator.class, OseeLevel.SEVERE, ex);
               Displays.ensureInDisplayThread(() -> refreshReviewInfo(null));
            }
            return Status.OK_STATUS;
         }
      };
      job.setSystem(true);
      job.schedule();
   }

   private ReviewInfo getReviewInfo() {
      List<AbstractReviewArtifact> allReviews = new ArrayList<>(ReviewManager.getReviews(teamArt));
      allReviews.sort(Comparator.comparing(AbstractReviewArtifact::getAtsId));
      Map<String, ReviewStateInfo> stateInfos = new TreeMap<>();
      StringBuilder signature = new StringBuilder().append(allReviews.size());
      for (AbstractReviewArtifact review : allReviews) {
         String stateName = review.getCurrentStateName();
         ReviewStateInfo stateInfo = stateInfos.get(stateName);
         if (stateInfo == null) {
            stateInfo = new ReviewStateInfo();
            stateInfos.put(stateName, stateInfo);
         }
         stateInfo.count++;
         signature.append('|').append(review.getAtsId()).append('|').append(stateName).append('|').append(
            review.isBlocking()).append('|').append(review.isCompletedOrCancelled());
      }
      for (Map.Entry<String, ReviewStateInfo> entry : stateInfos.entrySet()) {
         entry.getValue().name = entry.getKey();
      }
      boolean hasBlockingReview = false;
      for (AbstractReviewArtifact review : ReviewManager.getReviews(teamArt, forState)) {
         if (review.isBlocking() && !review.isCompletedOrCancelled()) {
            hasBlockingReview = true;
            break;
         }
      }
      signature.append('|').append(hasBlockingReview);
      String value = allReviews.isEmpty() ? "No Reviews Created" : String.format(" Total: %d", allReviews.size());
      String blockingMessage = hasBlockingReview
         ? "\"" + forState.getName() + "\" State has a blocking Review that must be completed."
         : null;
      return new ReviewInfo(allReviews, stateInfos, signature.toString(), value, blockingMessage);
   }

   private void refreshReviewInfo(ReviewInfo reviewInfo) {
      boolean rerun;
      synchronized (refreshLock) {
         refreshQueued = false;
         rerun = refreshRequested;
         refreshRequested = false;
      }
      try {
         if (reviewInfo != null && Widgets.isAccessible(comp) && (reviewInfo.reviews.size() != reviewCount
            || !reviewInfo.signature.equals(reviewSignature))) {
            reviewCount = reviewInfo.reviews.size();
            reviewSignature = reviewInfo.signature;
            reviews = reviewInfo.reviews;
            setSelected(reviewInfo.value, false);
            super.refresh();
            disposeStateComps();
            for (ReviewStateInfo stateInfo : reviewInfo.stateInfos.values()) {
               Composite stateComp = new Composite(comp, SWT.NONE);
               stateComp.setLayout(ALayout.getZeroMarginLayout(2, false));
               Label stateLabel = new Label(stateComp, SWT.BOLD);
               stateLabel.setText(stateInfo.name + ":");
               Label countLabel = new Label(stateComp, SWT.NONE);
               countLabel.setText(" " + stateInfo.count);
               stateComps.add(stateComp);
            }
            createPeerReviewLink();
            updateBlockingReviewMessage(reviewInfo.blockingMessage);
            comp.layout(true, true);
            if (getManagedForm() != null && Widgets.isAccessible(getManagedForm().getForm())) {
               getManagedForm().reflow(true);
            }
         }
      } finally {
         if (rerun && Widgets.isAccessible(comp)) {
            refresh();
         }
      }
   }

   private void createPeerReviewLink() {
      if (Widgets.isAccessible(createPeerReviewHyperlink)) {
         createPeerReviewHyperlink.dispose();
      }
      if (Widgets.isAccessible(createPeerReviewSpacer)) {
         createPeerReviewSpacer.dispose();
      }
      createPeerReviewSpacer = new Label(comp, SWT.NONE);
      createPeerReviewSpacer.setText("   ");
      createPeerReviewHyperlink = getToolkit().createHyperlink(comp, "Create New Peer Review", SWT.NONE);
      createPeerReviewHyperlink.addHyperlinkListener(new IHyperlinkListener() {
         @Override
         public void linkEntered(HyperlinkEvent event) {
            // No action
         }

         @Override
         public void linkExited(HyperlinkEvent event) {
            // No action
         }

         @Override
         public void linkActivated(HyperlinkEvent event) {
            addPeerToPeerReview();
         }
      });
   }

   private void addPeerToPeerReview() {
      try {
         if (workflowSection.getEditor().isDirty()) {
            workflowSection.getEditor().doSave(null);
         }
         NewPeerReviewDialog dialog = new NewPeerReviewDialog("Create New Peer Review",
            "Enter Title and Select Review Type.",
            AtsApiService.get().getWorkDefinitionService().getStateNames(teamArt.getWorkDefinition()), forState.getName(),
            null);
         dialog.setReviewTitle(AtsApiService.get().getReviewService().getDefaultReviewTitle(teamArt));
         if (dialog.open() == Window.OK) {
            if (!Strings.isValid(dialog.getReviewTitle())) {
               AWorkbench.popup("ERROR", "Must enter review title");
               return;
            }
            ReviewBlockType blockType =
               Strings.isValid(dialog.getBlockingType()) ? ReviewBlockType.valueOf(dialog.getBlockingType()) : null;
            ReviewFormalType reviewType =
               Strings.isValid(dialog.getReviewFormalType()) ? ReviewFormalType.valueOf(dialog.getReviewFormalType()) : null;
            NewPeerToPeerReviewJob job = new NewPeerToPeerReviewJob(teamArt, null, dialog.getReviewTitle(),
               dialog.getSelectedState(), blockType, reviewType);
            job.setUser(true);
            job.setPriority(Job.LONG);
            job.schedule();
         }
      } catch (Exception ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      }
   }

   private void updateBlockingReviewMessage(String blockingMessage) {
      Hyperlink label = getLabelLinkWidget();
      if (getManagedForm() == null || !Widgets.isAccessible(label)) {
         return;
      }
      IMessageManager messageManager = getManagedForm().getMessageManager();
      if (messageManager == null) {
         return;
      }
      if (blockingMessage == null) {
         messageManager.removeMessage("validation.error", label);
      } else {
         messageManager.addMessage("validation.error", blockingMessage, null, IMessageProvider.ERROR, label);
      }
   }

   private void disposeStateComps() {
      for (Composite stateComp : stateComps) {
         if (Widgets.isAccessible(stateComp)) {
            stateComp.dispose();
         }
      }
      stateComps.clear();
   }

   private void addAdminRightClickOption() {
      if (AtsApiService.get().getUserService().isAtsAdmin() && !AtsApiService.get().getStoreService().isProductionDb()) {
         addLabelWidgetListener(new MouseAdapter() {
            @Override
            public void mouseUp(MouseEvent event) {
               if (event.button == 3 && MessageDialog.openConfirm(Displays.getActiveShell(), "Auto Complete Reviews",
                  "ATS Admin\n\nAuto Complete Reviews?")) {
                  autoCompleteReviews();
               }
            }
         });
      }
   }

   private void autoCompleteReviews() {
      try {
         List<AbstractWorkflowArtifact> reviewsToComplete = new ArrayList<>();
         IAtsChangeSet changes = AtsApiService.get().createChangeSet("Auto Complete Reviews");
         for (IAtsAbstractReview review : ReviewManager.getReviewsFromCurrentState(teamArt)) {
            AbstractReviewArtifact reviewArt =
               (AbstractReviewArtifact) AtsApiService.get().getQueryService().getArtifact(review);
            if (!reviewArt.isCompletedOrCancelled()) {
               if (reviewArt.isUnAssigned()) {
                  changes.setAssignee(reviewArt, AtsApiService.get().getUserService().getCurrentUser());
               }
               reviewsToComplete.add(reviewArt);
            }
         }
         if (reviewsToComplete.isEmpty()) {
            return;
         }
         changes.execute();
         TransitionData transitionData = new TransitionData("ATS Auto Complete Reviews", Collections.castAll(reviewsToComplete),
            TeamState.Completed.getName(), null, null, null, TransitionOption.OverrideTransitionValidityCheck,
            TransitionOption.None);
         TransitionResults results = AtsApiService.get().getWorkItemServiceIde().transition(transitionData);
         if (!results.isEmpty()) {
            AWorkbench.popup(String.format("Transition Error %s", results));
         }
         workflowSection.getEditor().refresh();
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      }
   }

   @Override
   public void dispose() {
      disposeStateComps();
      if (Widgets.isAccessible(createPeerReviewHyperlink)) {
         createPeerReviewHyperlink.dispose();
      }
      if (Widgets.isAccessible(createPeerReviewSpacer)) {
         createPeerReviewSpacer.dispose();
      }
      updateBlockingReviewMessage(null);
      super.dispose();
   }

   @Override
   public String toString() {
      return "XXReviewInfoWfeWidget for SMA \"" + teamArt + "\"";
   }

   private static final class ReviewInfo {
      private final List<AbstractReviewArtifact> reviews;
      private final Map<String, ReviewStateInfo> stateInfos;
      private final String signature;
      private final String value;
      private final String blockingMessage;

      private ReviewInfo(List<AbstractReviewArtifact> reviews, Map<String, ReviewStateInfo> stateInfos,
         String signature, String value, String blockingMessage) {
         this.reviews = reviews;
         this.stateInfos = stateInfos;
         this.signature = signature;
         this.value = value;
         this.blockingMessage = blockingMessage;
      }
   }

   private static final class ReviewStateInfo {
      private int count;
      private String name;
   }
}
