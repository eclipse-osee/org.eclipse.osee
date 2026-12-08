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
package org.eclipse.osee.ats.ide.editor.tab.workflow.util;

import org.eclipse.core.runtime.IProgressMonitor;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Status;
import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.jface.action.Action;
import org.eclipse.osee.ats.api.IAtsWorkItem;
import org.eclipse.osee.ats.ide.editor.WorkflowEditor;
import org.eclipse.osee.ats.ide.internal.Activator;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.framework.core.data.ArtifactId;
import org.eclipse.osee.framework.core.util.CoreImage;
import org.eclipse.osee.framework.jdk.core.result.Manipulations;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.skynet.results.XResultDataUI;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.ImageManager;

/**
 * Opens a print preview using the server-rendered workflow HTML.
 *
 * @author Donald G. Dunne
 */
public class WfePrint extends Action {

   private final WorkflowEditor editor;
   private final IAtsWorkItem suppliedWorkItem;

   public WfePrint(WorkflowEditor editor) {
      this(editor, null);
   }

   public WfePrint(IAtsWorkItem workItem) {
      this(null, workItem);
   }

   private WfePrint(WorkflowEditor editor, IAtsWorkItem workItem) {
      super("Print Preview");
      this.editor = editor;
      this.suppliedWorkItem = workItem;
      setToolTipText("Open print preview of this workflow");
      setImageDescriptor(ImageManager.getImageDescriptor(CoreImage.PRINT));
   }

   @Override
   public void run() {
      IAtsWorkItem workItem = getWorkItem();
      if (workItem == null) {
         AWorkbench.popup("Workflow is not available to print.");
         return;
      }
      String title = "Print Preview of " + workItem.getName();
      // Server render is a network round trip; keep it off the UI thread
      Job job = new Job(title) {
         @Override
         protected IStatus run(IProgressMonitor monitor) {
            try {
               XResultData resultData = getResultData(workItem);
               Displays.ensureInDisplayThread(() -> XResultDataUI.report(resultData, title, Manipulations.RAW_HTML));
            } catch (Exception ex) {
               OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
            }
            return Status.OK_STATUS;
         }
      };
      job.setUser(true);
      job.schedule();
   }

   public XResultData getResultData() {
      return getResultData(getWorkItem());
   }

   private XResultData getResultData(IAtsWorkItem workItem) {
      XResultData resultData = new XResultData();
      if (workItem != null) {
         resultData.addRaw(
            AtsApiService.get().getServerEndpoints().getActionUiEndpoint().getWorkflowHtml(workItem.getIdString()));
      }
      return resultData;
   }

   private IAtsWorkItem getWorkItem() {
      if (suppliedWorkItem != null) {
         return suppliedWorkItem;
      }
      if (editor == null) {
         return null;
      }
      IAtsWorkItem workItem = editor.getWorkItem();
      if (workItem == null && editor.getWfeInput() != null) {
         ArtifactId savedId = editor.getWfeInput().getSavedArtUuid();
         if (savedId != null && savedId.isValid()) {
            workItem = AtsApiService.get().getWorkItemService().getWorkItem(savedId.getId());
         }
      }
      return workItem;
   }
}
