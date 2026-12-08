/*********************************************************************
 * Copyright (c) 2023 Boeing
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

import java.io.BufferedInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Map.Entry;
import java.util.logging.Level;
import org.eclipse.jface.dialogs.MessageDialog;
import org.eclipse.jface.window.Window;
import org.eclipse.osee.ats.api.util.IAtsChangeSet;
import org.eclipse.osee.ats.api.workflow.AtsAttachment;
import org.eclipse.osee.ats.api.workflow.AtsAttachments;
import org.eclipse.osee.ats.ide.config.editor.AtsConfigLabelProvider;
import org.eclipse.osee.ats.ide.editor.WorkflowEditor;
import org.eclipse.osee.ats.ide.editor.tab.workflow.header.WfeAttachmentsComposite;
import org.eclipse.osee.ats.ide.editor.tab.workflow.header.WfeEditorAddSupportingFiles;
import org.eclipse.osee.ats.ide.internal.AtsApiService;
import org.eclipse.osee.ats.ide.util.widgets.util.XXWorkItemData;
import org.eclipse.osee.ats.ide.workflow.AbstractWorkflowArtifact;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.enums.CoreArtifactTypes;
import org.eclipse.osee.framework.core.enums.CoreAttributeTypes;
import org.eclipse.osee.framework.core.enums.CoreBranches;
import org.eclipse.osee.framework.core.enums.CoreRelationTypes;
import org.eclipse.osee.framework.core.exception.ArtifactDoesNotExist;
import org.eclipse.osee.framework.core.widget.WidgetId;
import org.eclipse.osee.framework.jdk.core.type.Pair;
import org.eclipse.osee.framework.jdk.core.util.Lib;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.plugin.core.util.Jobs;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.skynet.core.artifact.search.ArtifactQuery;
import org.eclipse.osee.framework.skynet.core.relation.RelationLink;
import org.eclipse.osee.framework.skynet.core.transaction.SkynetTransaction;
import org.eclipse.osee.framework.skynet.core.transaction.TransactionManager;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.plugin.util.ArrayTreeContentProvider;
import org.eclipse.osee.framework.ui.skynet.util.StringNameComparator;
import org.eclipse.osee.framework.ui.skynet.widgets.dialog.FilteredTreeDialog;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.XXLabelValueWidget;
import org.eclipse.osee.framework.ui.swt.ALayout;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.Widgets;
import org.eclipse.swt.SWT;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.ui.forms.events.HyperlinkEvent;
import org.eclipse.ui.forms.events.IHyperlinkListener;
import org.eclipse.ui.forms.widgets.Hyperlink;

/**
 * This widget allows a copy of a file/artifact to be related to the given Workflow. It provides for ability to replace
 * that attachment, open/edit the attachment and delete the attachment. And example would be for use in peer reviews for
 * attaching peer review checklist spreadsheets.
 *
 * @author Bhawana Mishra
 */

public abstract class XXAbstractAttachmentArtWidget extends XXLabelValueWidget {

   private final static String SELECT = "Select";

   protected XXWorkItemData xxWid = XXWorkItemData.SENTINEL;
   private final String configKey;
   protected final HashMap<String, BranchId> nameLocationBranchMap = new HashMap<>();
   private Hyperlink readHyperlink;
   private Hyperlink editHyperlink;
   private Hyperlink deleteHyperlink;
   private Hyperlink selectHyperlink;
   private Composite parent;
   private WorkflowEditor editor;

   //////////////////////////////////////////
   // Constructors
   //////////////////////////////////////////

   public XXAbstractAttachmentArtWidget(WidgetId widgetId, String displayLabel, String configKey) {
      super(widgetId, displayLabel, configKey);
      this.configKey = configKey;
   }

   //////////////////////////////////////////
   // UI Construction
   //////////////////////////////////////////

   @Override
   protected void createControls(Composite parent, int horizontalSpan) {
      super.createControls(parent, horizontalSpan);
      this.parent = getComp();
      this.parent.setLayout(ALayout.getZeroMarginLayout(7, false));
      editor = WorkflowEditor.getWorkflowEditor(xxWid.getWorkItem());
      if (editor != null) {
         selectHyperlink = editor.getToolkit().createHyperlink(this.parent, SELECT, SWT.NONE);
         selectHyperlink.setToolTipText("Select to add/replace attachment");
         addListener(this.parent, editor);
      }
      refresh();
      moveValueToEndOfRow();
      reflowAttachmentControls();
   }

   //////////////////////////////////////////
   // Refresh / Lifecycle
   //////////////////////////////////////////

   @Override
   public void refresh() {
      if (Widgets.isAccessible(parent)) {
         Pair<Artifact, RelationLink> entry = getSelectedAttachment();
         Artifact attachmentArt = entry.getFirst();
         boolean controlsChanged = false;
         if (attachmentArt != null) {
            setSelected(getAttachmentDisplay(attachmentArt), false);
            if (!Widgets.isAccessible(readHyperlink)) {
               if (editor != null) {
                  readHyperlink = WfeAttachmentsComposite.createReadHyperlink(
                     (AbstractWorkflowArtifact) xxWid.getWorkItem(), attachmentArt, parent, editor, "Read");
                  editHyperlink = WfeAttachmentsComposite.createEditHyperlink(attachmentArt, parent, editor);
                  deleteHyperlink = WfeAttachmentsComposite.createDeleteHyperlink(
                     (AbstractWorkflowArtifact) xxWid.getWorkItem(), attachmentArt, entry.getSecond(), parent, editor);
                  controlsChanged = true;
               }
            }
         } else {
            if (Widgets.isAccessible(readHyperlink)) {
               readHyperlink.dispose();
               editHyperlink.dispose();
               deleteHyperlink.dispose();
               controlsChanged = true;
            }
            setSelected("", false);
         }
         super.refresh();
         if (controlsChanged) {
            moveValueToEndOfRow();
            reflowAttachmentControls();
         }
      }
   }

   private String getAttachmentDisplay(Artifact attachment) {
      return String.format("File Extension [%s] - Name [%s]",
         attachment.getSoleAttributeValue(CoreAttributeTypes.Extension, "unk"), attachment.getName());
   }

   private void moveValueToEndOfRow() {
      if (Widgets.isAccessible(valueWidget)) {
         valueWidget.moveBelow(null);
      }
   }

   private void reflowAttachmentControls() {
      if (Widgets.isAccessible(parent)) {
         parent.layout(true, true);
      }
      if (getManagedForm() != null && Widgets.isAccessible(getManagedForm().getForm())) {
         getManagedForm().reflow(true);
      }
   }

   //////////////////////////////////////////
   // Misc
   //////////////////////////////////////////

   public void addListener(Composite lComp, WorkflowEditor editor) {

      try {
         selectHyperlink.addHyperlinkListener(new IHyperlinkListener() {

            @Override
            public void linkEntered(HyperlinkEvent e) {
               // do nothing
            }

            @Override
            public void linkExited(HyperlinkEvent e) {
               // do nothing
            }

            @Override
            public void linkActivated(HyperlinkEvent e) {

               getNameToLocationMap();
               FilteredTreeDialog dialog = new FilteredTreeDialog("Select Attachment", "Select item to attach",
                  new ArrayTreeContentProvider(), new AtsConfigLabelProvider(null));
               dialog.setComparator(new StringNameComparator());
               dialog.setInput(getAllAttachments());

               // Determine if file is already attached and ask if want to replace
               if (isAttachmentAttached()) {
                  if (!MessageDialog.openConfirm(Displays.getActiveShell(), "Attach Selected",
                     "There is already one attachment attached, Do you want to delete and replace with the new one?")) {
                     return;
                  }
                  deletePreviouslySelectedArtifact();
               }

               if (dialog.open() == Window.OK) {

                  // Check if these files are stored in OSEE
                  String selection = dialog.getSelectedFirst();
                  String[] nameLocation;
                  for (Entry<String, BranchId> entry : nameLocationBranchMap.entrySet()) {
                     if (entry.getKey().contains(selection)) {
                        nameLocation = entry.getKey().split(";");
                        String attachmentName = nameLocation[0];
                        String location = nameLocation[1];
                        BranchId branchId = entry.getValue();
                        if (location.equals("osee")) {
                           try {
                              Artifact art = ArtifactQuery.getArtifactFromTypeAndName(CoreArtifactTypes.GeneralDocument,
                                 attachmentName, branchId);
                              Artifact duplicateArt = art.duplicate((CoreBranches.COMMON));
                              SkynetTransaction transaction = TransactionManager.createTransaction(CoreBranches.COMMON,
                                 "Duplicate and store attachment");
                              ((Artifact) xxWid.getWorkItem().getStoreObject()).addRelation(
                                 CoreRelationTypes.SupportingInfo_SupportingInfo, duplicateArt);
                              duplicateArt.addAttribute(CoreAttributeTypes.StaticId, getAttachmentStaticId());
                              transaction.addArtifact(duplicateArt);
                              transaction.execute();
                           } catch (ArtifactDoesNotExist ex) {
                              AWorkbench.popup("Selected attachment does not exist");
                           }
                           return;
                        } else {
                           File file = new File(location);
                           if (!file.exists()) {
                              AWorkbench.popup("Error Attaching Attachment", String.format(
                                 "Selected file [%s] does not exist.  Aborting.", file.getAbsolutePath()));
                              return;
                           }
                           List<File> selectedFile = new ArrayList<>();
                           selectedFile.add(file);

                           Jobs.startJob(new WfeEditorAddSupportingFiles(xxWid.getWorkItem(), selectedFile,
                              getAttachmentStaticId()), true);
                        }
                     }
                  }
               }
            }
         });
      } catch (Exception ex) {
         AWorkbench.popup("Hyperlink does not exist");
      }
   }

   private Pair<Artifact, RelationLink> getSelectedAttachment() {
      Artifact workflowArt = (AbstractWorkflowArtifact) xxWid.getWorkItem();
      Artifact thatArt = null;
      RelationLink relation = null;
      for (final RelationLink rel : workflowArt.getRelations(CoreRelationTypes.SupportingInfo_SupportingInfo)) {
         if (rel.getArtifactB().getTags().contains(getAttachmentStaticId())) {
            thatArt = rel.getArtifactB();
            relation = rel;
         }
      }
      return new Pair<Artifact, RelationLink>(thatArt, relation);
   }

   private boolean isAttachmentAttached() {
      Pair<Artifact, RelationLink> artRelPair = getSelectedAttachment();
      return artRelPair.getFirst() != null && artRelPair.getSecond() != null;
   }

   /**
    * This id is added to a attachment when it's copy and attached to the workflow. This Id has to be different for
    * every different types of attachment.
    */
   public abstract String getAttachmentStaticId();

   /**
    * @return json representation of Attachments/Attachment to be used.
    */
   protected String getFileListString() {
      return AtsApiService.get().getConfigValue(configKey);
   }

   public static void getUrlToFile(String urlStr, File outFile) throws IOException {
      URL url = new URL(urlStr);
      InputStream inputStream = null;
      try {
         inputStream = new BufferedInputStream(url.openStream());
         Lib.inputStreamToFile(inputStream, outFile);
      } finally {
         Lib.close(inputStream);
      }
   }

   protected Map<String, BranchId> getNameToLocationMap() {
      String locationList = getFileListString();
      try {
         AtsAttachments allAttachments = AtsApiService.get().jaxRsApi().readValue(locationList, AtsAttachments.class);
         for (AtsAttachment attachment : allAttachments.getAttachments()) {
            nameLocationBranchMap.put(attachment.getName() + ";" + attachment.getlocation(), attachment.getBranch());
         }
      } catch (Exception ex) {
         // JSON may be invalid; log and return empty map
         OseeLog.log(getClass(), Level.WARNING, "Error parsing attachments JSON", ex);
      }
      return nameLocationBranchMap;
   }

   private void deletePreviouslySelectedArtifact() {
      IAtsChangeSet changes = AtsApiService.get().createChangeSet("Delete Related Artifact");
      Pair<Artifact, RelationLink> entry = getSelectedAttachment();
      changes.deleteArtifact(entry.getFirst());
      changes.execute();
   }

   private List<String> getAllAttachments() {
      List<String> allAttachments = new ArrayList<>();
      for (Entry<String, BranchId> entry : nameLocationBranchMap.entrySet()) {
         String[] nameLocation = entry.getKey().split(";");
         allAttachments.add(nameLocation[0]);
      }
      return allAttachments;
   }

   //////////////////////////////////////////
   // Initialization
   //////////////////////////////////////////

   @Override
   public void setArtifact(Artifact artifact) {
      xxWid = XXWorkItemData.get(artifact);
      super.setArtifact(artifact);
   }

}
