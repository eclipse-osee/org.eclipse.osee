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
package org.eclipse.osee.ats.ide.util.widgets.xx;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.eclipse.core.runtime.IProgressMonitor;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Status;
import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.jface.dialogs.MessageDialog;
import org.eclipse.osee.ats.api.util.WidgetIdAts;
import org.eclipse.osee.ats.api.workdef.StateColor;
import org.eclipse.osee.ats.api.workflow.IAtsTask;
import org.eclipse.osee.ats.api.workflow.transition.TransitionData;
import org.eclipse.osee.ats.api.workflow.transition.TransitionOption;
import org.eclipse.osee.ats.api.workflow.transition.TransitionResults;
import org.eclipse.osee.ats.core.workflow.state.TaskStates;
import org.eclipse.osee.ats.core.workflow.state.TeamState;
import org.eclipse.osee.ats.ide.editor.WorkflowEditor;
import org.eclipse.osee.ats.ide.internal.Activator;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.ats.ide.util.widgets.util.XXWorkItemData;
import org.eclipse.osee.ats.ide.workdef.StateColorToSwtColor;
import org.eclipse.osee.ats.ide.workflow.teamwf.TeamWorkFlowArtifact;
import org.eclipse.osee.framework.core.widget.WidgetId;
import org.eclipse.osee.framework.core.widget.XOption;
import org.eclipse.osee.framework.jdk.core.type.OseeCoreException;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.skynet.widgets.XWidget;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.XXLabelValueWidget;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.Widgets;
import org.eclipse.swt.SWT;
import org.eclipse.swt.events.MouseAdapter;
import org.eclipse.swt.events.MouseEvent;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Label;
import org.eclipse.ui.forms.IManagedForm;
import org.osgi.service.component.annotations.Component;

/**
 * @author Donald G. Dunne
 */
@Component(service = XWidget.class, immediate = true)
public class XXTaskInfoWfeWidget extends XXLabelValueWidget {

   public static WidgetId ID = WidgetIdAts.XXTaskInfoWfeWidget;

   protected XXWorkItemData xxWid = XXWorkItemData.SENTINEL;
   private final Composite comp;
   private final Object refreshLock = new Object();
   private final List<Label> stateLabels = new ArrayList<>();
   private final WorkflowEditor editor;
   private TeamWorkFlowArtifact teamWf;
   private int taskCount = -1;
   private String taskSignature;
   private boolean refreshQueued;
   private boolean refreshRequested;

   //////////////////////////////////////////
   // Constructors
   //////////////////////////////////////////

   public XXTaskInfoWfeWidget() {
      this(null, null, null, null);
   }

   public XXTaskInfoWfeWidget(final TeamWorkFlowArtifact teamWf, Composite comp) {
      this(null, teamWf, comp, null);
   }

   public XXTaskInfoWfeWidget(IManagedForm managedForm, final TeamWorkFlowArtifact teamWf, Composite comp,
      WorkflowEditor editor) {
      super(ID, "Tasks", "");
      this.comp = comp;
      this.editor = editor;
      this.teamWf = teamWf;
      remove(XOption.READ);
      remove(XOption.VAL_SINGLE_SEL);
      set(XOption.WRITE, XOption.BUTTON_HYPER, XOption.VAL_NOT_APPLICABLE);
      if (teamWf != null) {
         this.xxWid = XXWorkItemData.get((Artifact) teamWf);
      }
      setToolTip("Tasks must be completed before transtion.  Select \"Task\" tab to view tasks");
      if (Widgets.isAccessible(comp)) {
         createWidgets(managedForm, comp, 6);
      }
   }

   //////////////////////////////////////////
   // UI Construction
   //////////////////////////////////////////

   @Override
   protected void createLabelWidget() {
      super.createLabelWidget();
      addAdminRightClickOption();
   }

   @Override
   public boolean handleSelection() {
      if (editor != null) {
         editor.openTaskTab();
      }
      return false;
   }

   @Override
   protected String getSelectToModifyMsg() {
      return "Select to open Tasks tab";
   }

   //////////////////////////////////////////
   // Misc
   //////////////////////////////////////////

   public void addAdminRightClickOption() {
      try {
         final TeamWorkFlowArtifact teamWf = this.teamWf;
         // If ATS Admin, allow right-click to auto-complete tasks
         if (teamWf != null && AtsApiService.get().getUserService().isAtsAdmin()
            && !AtsApiService.get().getStoreService().isProductionDb()) {
            addLabelWidgetListener(new MouseAdapter() {
               @Override
               public void mouseUp(MouseEvent event) {
                  if (event.button == 3) {
                     if (!MessageDialog.openConfirm(Displays.getActiveShell(), "Auto Complete Tasks",
                        "ATS Admin\n\nAuto Complete Tasks?")) {
                        return;
                     }
                     try {
                        for (IAtsTask task : AtsApiService.get().getTaskService().getTasks(teamWf)) {
                           TransitionData transData = new TransitionData("Transition to Completed", Arrays.asList(task),
                              TaskStates.Completed.getName(), null, null, null,
                              TransitionOption.OverrideTransitionValidityCheck, TransitionOption.OverrideAssigneeCheck,
                              TransitionOption.None);
                           TransitionResults results =
                              AtsApiService.get().getWorkItemServiceIde().transition(transData);
                           if (!results.isEmpty()) {
                              AWorkbench.popup(String.format("Transition Error %s", results.toString()));
                              return;
                           }
                        }
                     } catch (OseeCoreException ex) {
                        OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
                     }
                  }
               }
            });
         }
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      }
   }

   //////////////////////////////////////////
   // Initialization
   //////////////////////////////////////////

   @Override
   public void setArtifact(Artifact artifact) {
      xxWid = XXWorkItemData.get(artifact);
      teamWf = artifact instanceof TeamWorkFlowArtifact ? (TeamWorkFlowArtifact) artifact : null;
      super.setArtifact(artifact);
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
      final TeamWorkFlowArtifact taskTeamWf = teamWf;
      Job job = new Job("Refresh Workflow Task Information") {
         @Override
         protected IStatus run(IProgressMonitor monitor) {
            try {
               TaskInfo taskInfo = getTaskInfo(taskTeamWf);
               Displays.ensureInDisplayThread(() -> refreshTaskInfo(taskInfo));
            } catch (Exception ex) {
               OseeLog.log(Activator.class, OseeLevel.SEVERE, ex);
               Displays.ensureInDisplayThread(() -> refreshTaskInfo(null));
            }
            return Status.OK_STATUS;
         }
      };
      job.setSystem(true);
      job.schedule();
   }

   private TaskInfo getTaskInfo(TeamWorkFlowArtifact taskTeamWf) {
      Map<String, TaskStateInfo> stateInfos = new TreeMap<>();
      Collection<IAtsTask> tasks = taskTeamWf == null ? Collections.emptyList()
         : AtsApiService.get().getTaskService().getTasks(taskTeamWf);
      for (IAtsTask task : tasks) {
         if (task.getStateDefinition() == null) {
            continue;
         }
         String currTaskName = task.getStateDefinition().getName();
         TaskStateInfo stateInfo = stateInfos.get(currTaskName);
         if (stateInfo != null) {
            stateInfo.count++;
         } else {
            stateInfo = new TaskStateInfo();
            stateInfo.count = 1;
            StateColor currColor = TeamState.resolveStateColor(task.getStateDefinition());
            stateInfo.color = StateColorToSwtColor.convert(currColor == null ? StateColor.BLACK : currColor);
            stateInfos.put(currTaskName, stateInfo);
         }
      }
      StringBuilder signature = new StringBuilder().append(tasks.size());
      for (Map.Entry<String, TaskStateInfo> entry : stateInfos.entrySet()) {
         TaskStateInfo stateInfo = entry.getValue();
         stateInfo.label = "\"" + entry.getKey() + "\": " + stateInfo.count + " ";
         signature.append('|').append(entry.getKey()).append('|').append(stateInfo.count).append('|').append(
            stateInfo.color);
      }
      String value = tasks.isEmpty() ? "No Tasks Created" : String.format(" Total: %d", tasks.size());
      return new TaskInfo(tasks.size(), stateInfos, signature.toString(), value);
   }

   private void refreshTaskInfo(TaskInfo taskInfo) {
      boolean rerun;
      synchronized (refreshLock) {
         refreshQueued = false;
         rerun = refreshRequested;
         refreshRequested = false;
      }
      try {
         if (taskInfo == null) {
            // Load failed (already logged); show it instead of "Loading..." and clear the signature so the next
            // successful refresh re-renders
            if (Widgets.isAccessible(comp)) {
               taskSignature = null;
               setSelected("Error loading tasks; see Error Log", false);
               super.refresh();
            }
         } else if (Widgets.isAccessible(comp) && (taskInfo.taskCount != taskCount
            || !taskInfo.signature.equals(taskSignature))) {
            taskCount = taskInfo.taskCount;
            taskSignature = taskInfo.signature;
            setSelected(taskInfo.value, false);
            super.refresh();
            disposeStateLabels();
            for (Map.Entry<String, TaskStateInfo> entry : taskInfo.stateInfos.entrySet()) {
               Label label = new Label(comp, SWT.NONE);
               label.setText(entry.getValue().label);
               label.setForeground(Displays.getSystemColor(entry.getValue().color));
               stateLabels.add(label);
            }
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

   private void disposeStateLabels() {
      for (Label label : stateLabels) {
         if (Widgets.isAccessible(label)) {
            label.dispose();
         }
      }
      stateLabels.clear();
   }

   @Override
   public void dispose() {
      disposeStateLabels();
      super.dispose();
   }

   private static final class TaskInfo {
      private final int taskCount;
      private final Map<String, TaskStateInfo> stateInfos;
      private final String signature;
      private final String value;

      private TaskInfo(int taskCount, Map<String, TaskStateInfo> stateInfos, String signature, String value) {
         this.taskCount = taskCount;
         this.stateInfos = stateInfos;
         this.signature = signature;
         this.value = value;
      }
   }

   private static final class TaskStateInfo {
      private int count;
      private int color;
      private String label;
   }

}
