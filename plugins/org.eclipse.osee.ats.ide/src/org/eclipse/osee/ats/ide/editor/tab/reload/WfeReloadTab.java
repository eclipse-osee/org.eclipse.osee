/*********************************************************************
 * Copyright (c) 2020 Boeing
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

package org.eclipse.osee.ats.ide.editor.tab.reload;

import java.util.logging.Level;
import org.eclipse.core.runtime.IProgressMonitor;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Status;
import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.osee.ats.api.IAtsWorkItem;
import org.eclipse.osee.ats.api.util.AtsImage;
import org.eclipse.osee.ats.ide.editor.WorkflowEditor;
import org.eclipse.osee.ats.ide.internal.Activator;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.ats.ide.navigate.RecentlyVisitedNavigateItems;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.util.CoreImage;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.plugin.core.util.Jobs;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.ExceptionComposite;
import org.eclipse.osee.framework.ui.swt.ImageManager;
import org.eclipse.osee.framework.ui.swt.Widgets;
import org.eclipse.swt.SWT;
import org.eclipse.swt.events.SelectionAdapter;
import org.eclipse.swt.events.SelectionEvent;
import org.eclipse.swt.graphics.Image;
import org.eclipse.swt.layout.GridData;
import org.eclipse.swt.layout.GridLayout;
import org.eclipse.swt.widgets.Button;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Label;
import org.eclipse.ui.IEditorPart;
import org.eclipse.ui.IEditorReference;
import org.eclipse.ui.ISharedImages;
import org.eclipse.ui.IWorkbenchPage;
import org.eclipse.ui.PlatformUI;
import org.eclipse.ui.forms.IManagedForm;
import org.eclipse.ui.forms.editor.FormPage;

/**
 * @author Donald G. Dunne
 */
public class WfeReloadTab extends FormPage {
   private IManagedForm managedForm;
   private Composite bodyComp;
   public final static String ID = "ats.reload.tab";
   private final WorkflowEditor editor;
   private final String title;
   private final BranchId branch;
   private Button reloadButton;
   private boolean reloading = false;

   public WfeReloadTab(WorkflowEditor editor) {
      super(editor, ID, "Reload");
      this.editor = editor;
      this.title = editor.getWfeInput().getSavedTitle();
      this.branch = editor.getWfeInput().getBranchId();
   }

   @Override
   protected void createFormContent(IManagedForm managedForm) {
      super.createFormContent(managedForm);

      this.managedForm = managedForm;
      try {
         updateTitleBar();

         bodyComp = managedForm.getForm().getBody();
         bodyComp.setLayout(new GridLayout(1, false));
         bodyComp.setLayoutData(new GridData(SWT.LEFT, SWT.LEFT, true, false));

         if (AtsApiService.get().getAtsBranch().notEqual(branch)) {
            Label imageLabel = new Label(bodyComp, SWT.NONE);
            imageLabel.setLayoutData(new GridData(SWT.FILL, SWT.BEGINNING, false, true));
            Image image = PlatformUI.getWorkbench().getSharedImages().getImage(ISharedImages.IMG_OBJS_ERROR_TSK);
            imageLabel.setImage(image);
            imageLabel.setText("Saved item not on currently configured ATS Branch.  Unable to reload.");
         } else {
            Composite buttonComp = new Composite(bodyComp, SWT.NONE);
            buttonComp.setLayout(new GridLayout(2, false));
            buttonComp.setLayoutData(new GridData(SWT.LEFT, SWT.LEFT, false, false));
            managedForm.getToolkit().adapt(buttonComp);

            reloadButton = new Button(buttonComp, SWT.PUSH);
            reloadButton.setText("Reload");
            reloadButton.setImage(ImageManager.getImage(CoreImage.REFRESH));
            GridData reloadGd = new GridData(SWT.LEFT, SWT.CENTER, false, false);
            reloadGd.widthHint = 100; // Accommodate "Reloading..." text
            reloadButton.setLayoutData(reloadGd);
            reloadButton.addSelectionListener(new SelectionAdapter() {

               @Override
               public void widgetSelected(SelectionEvent e) {
                  if (reloading) {
                     AWorkbench.popup("Editor Reloading...");
                  } else {
                     reloading = true;
                     reloadEditor();
                  }
               }
            });

            Button reloadAllButton = new Button(buttonComp, SWT.PUSH);
            reloadAllButton.setText("Reload All");
            reloadAllButton.setImage(ImageManager.getImage(CoreImage.REFRESH));
            reloadAllButton.setBackground(Displays.getSystemColor(SWT.COLOR_LIST_BACKGROUND));
            GridData reloadAllGd = new GridData(SWT.LEFT, SWT.CENTER, false, false);
            reloadAllGd.widthHint = 100; // Accommodate "Reloading..." text
            reloadAllButton.setLayoutData(reloadAllGd);
            reloadAllButton.addSelectionListener(new SelectionAdapter() {

               @Override
               public void widgetSelected(SelectionEvent e) {
                  reloadAllEditors();
               }
            });
         }

      } catch (Exception ex) {
         handleException(ex);
      }
   }

   private void handleException(Exception ex) {
      if (Widgets.isAccessible(bodyComp)) {
         bodyComp.dispose();
      }
      OseeLog.log(Activator.class, Level.SEVERE, ex);
      new ExceptionComposite(bodyComp, ex);
      bodyComp.layout();
   }

   private void updateTitleBar() {
      String displayableTitle = Strings.escapeAmpersands(title);
      if (managedForm != null && Widgets.isAccessible(managedForm.getForm())) {
         managedForm.getForm().setText(displayableTitle);
         managedForm.getForm().setImage(ImageManager.getImage(AtsImage.WORKFLOW));
      }
      setPartName(displayableTitle);
   }

   @Override
   public void showBusy(boolean busy) {
      super.showBusy(busy);
      IManagedForm managedForm = getManagedForm();
      if (managedForm != null && Widgets.isAccessible(getManagedForm().getForm())) {
         getManagedForm().getForm().getForm().setBusy(busy);
      }
   }

   public void reloadEditor() {
      LoadAndRefreshJob loadAndRefresh = new LoadAndRefreshJob(title);
      Jobs.startJob(loadAndRefresh, true);
   }

   public void reloadEditor(String title) {
      LoadAndRefreshJob loadAndRefresh = new LoadAndRefreshJob(title);
      Jobs.startJob(loadAndRefresh, true);
   }

   private void reloadAllEditors() {
      IWorkbenchPage page = PlatformUI.getWorkbench().getActiveWorkbenchWindow().getActivePage();
      IEditorReference[] editorRefs = page.getEditorReferences();
      for (IEditorReference editorRef : editorRefs) {
         try {
            if (WorkflowEditor.EDITOR_ID.equals(editorRef.getId())) {
               IEditorPart part = editorRef.getEditor(true);
               if (part instanceof WorkflowEditor) {
                  WorkflowEditor wfEditor = (WorkflowEditor) part;
                  WfeReloadTab wfeReloadTab = wfEditor.getReloadTab();
                  if (wfeReloadTab != null) {
                     wfeReloadTab.reloadEditor();
                  }
               }
            }
         } catch (Exception ex) {
            OseeLog.log(Activator.class, Level.WARNING, ex);
         }
      }
   }

   private class LoadAndRefreshJob extends Job {

      public LoadAndRefreshJob(String name) {
         super(name);
      }

      @Override
      protected IStatus run(IProgressMonitor monitor) {

         final int currentPage = editor.getActivePage();

         Displays.ensureInDisplayThread(new Runnable() {

            @Override
            public void run() {
               if (Widgets.isAccessible(editor.getReloadButton())) {
                  if (editor.getReloadButton() != null) {
                     editor.getReloadButton().setText("Reloading...");
                     editor.getReloadButton().getParent().layout(true);
                  }
               }
               IManagedForm managedForm = getManagedForm();
               if (managedForm != null && Widgets.isAccessible(getManagedForm().getForm())) {
                  getManagedForm().getForm().getForm().setBusy(true);
               }
            }
         });

         Thread reload = new Thread(new Runnable() {

            @Override
            public void run() {
               IAtsWorkItem workItem = editor.getWorkItem();
               if (workItem == null) {
                  workItem = AtsApiService.get().getWorkItemService().getWorkItem(
                     editor.getWfeInput().getSavedArtUuid().getId());
               }
               if (workItem == null) {
                  // The saved editor can legitimately outlive a deleted or purged workflow.
                  editor.closeEditor();
                  return;
               }
               final Artifact artifact = (Artifact) workItem.getStoreObject();

               //               try {
               //                  // Cause access policy to be loaded if not already
               //                  artifact.isReadOnly();
               //               } catch (Exception ex) {
               //                  // do nothing
               //               }

               final IAtsWorkItem fWorkItem = workItem;
               Displays.ensureInDisplayThread(new Runnable() {

                  @Override
                  public void run() {
                     editor.getWfeInput().setArtifact(artifact);
                     editor.disposeTabs();
                     editor.loadPages();
                     editor.setPage(currentPage);
                     editor.refreshOutline();
                     RecentlyVisitedNavigateItems.addVisited(fWorkItem);
                  }
               });
            }
         });
         reload.start();
         return Status.OK_STATUS;
      }

   }

   public Button getReloadButtion() {
      return reloadButton;
   };

}
