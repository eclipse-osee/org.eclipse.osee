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

package org.eclipse.osee.framework.ui.skynet.preferences;

import java.io.File;
import java.util.logging.Level;
import org.eclipse.jface.preference.PreferencePage;
import org.eclipse.osee.framework.core.data.UserService;
import org.eclipse.osee.framework.core.enums.CoreUserGroups;
import org.eclipse.osee.framework.core.util.CoreImage;
import org.eclipse.osee.framework.jdk.core.type.OseeCoreException;
import org.eclipse.osee.framework.jdk.core.util.AHTML;
import org.eclipse.osee.framework.jdk.core.util.OseeProperties;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.skynet.core.OseeApiService;
import org.eclipse.osee.framework.ui.plugin.util.AWorkbench;
import org.eclipse.osee.framework.ui.skynet.internal.Activator;
import org.eclipse.osee.framework.ui.skynet.internal.ServiceUtil;
import org.eclipse.osee.framework.ui.skynet.render.RendererManager;
import org.eclipse.osee.framework.ui.skynet.widgets.dialog.HtmlDialog;
import org.eclipse.osee.framework.ui.swt.ImageManager;
import org.eclipse.swt.SWT;
import org.eclipse.swt.events.SelectionAdapter;
import org.eclipse.swt.events.SelectionEvent;
import org.eclipse.swt.events.SelectionListener;
import org.eclipse.swt.layout.GridData;
import org.eclipse.swt.layout.GridLayout;
import org.eclipse.swt.layout.RowLayout;
import org.eclipse.swt.widgets.Button;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;
import org.eclipse.swt.widgets.FileDialog;
import org.eclipse.swt.widgets.Group;
import org.eclipse.swt.widgets.Shell;
import org.eclipse.swt.widgets.Text;
import org.eclipse.ui.ISharedImages;
import org.eclipse.ui.IWorkbench;
import org.eclipse.ui.IWorkbenchPreferencePage;
import org.eclipse.ui.PlatformUI;

public class EditorsPreferencePage extends PreferencePage implements IWorkbenchPreferencePage {
   private static String CHANGE_REPORT_CLOSE_CHANGE_REPORT_EDITORS_ON_SHUTDOWN =
      "change.report.close.editors.on.shutdown";
   private static String USE_EXTERNAL_COMPARE_EDITOR_FOR_TEXT = "use.external.compare.editor.for.text";
   private static String EXTERNAL_COMPARE_EDITOR_FOR_TEXT = "external.compare.editor.for.text";
   private static String USE_SERVER_LINKS = "use.server.links";
   // Stored inverted so an unset setting shows lines by default
   private static String ARTIFACT_EDITOR_HIDE_LINES = "artifact.editor.hide.lines";
   private Button artifactEditorButton;
   private Button editButton;
   private Button useCompareEditorForTextCompares;
   private Button showTokenForChangeName;
   private Button useServerLinks;
   private Button showArtifactEditorLines;
   private Text compareEditorTextBox;

   public static boolean isCloseChangeReportEditorsOnShutdown() {
      return OseeApiService.userSvc().getBooleanSetting(CHANGE_REPORT_CLOSE_CHANGE_REPORT_EDITORS_ON_SHUTDOWN);
   }

   public static boolean isUseServerLinks() {
      return OseeApiService.userSvc().getBooleanSetting(USE_SERVER_LINKS);
   }

   /**
    * Separator lines in the Artifact Editor are never shown in Dark Mode; in Light Mode they are shown unless turned off
    * in this page.
    */
   public static boolean isShowArtifactEditorLines() {
      if (AWorkbench.isDarkMode()) {
         return false;
      }
      try {
         return !OseeApiService.userSvc().getBooleanSetting(ARTIFACT_EDITOR_HIDE_LINES);
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
         return true;
      }
   }

   public static boolean isUseExternalCompareEditorForText() {
      return OseeApiService.userSvc().getBooleanSetting(USE_EXTERNAL_COMPARE_EDITOR_FOR_TEXT);
   }

   public static String getExternalCompareEditorForText() {
      return OseeApiService.userSvc().getSetting(EXTERNAL_COMPARE_EDITOR_FOR_TEXT);
   }

   @Override
   public Control createContents(Composite parent) {
      Composite composite = new Composite(parent, SWT.NULL);
      composite.setLayout(new GridLayout());
      composite.setLayoutData(new GridData(SWT.FILL, SWT.FILL, true, false));

      setDefaultPresentation(composite);

      useCompareEditorForTextCompares = new Button(composite, SWT.CHECK);
      useCompareEditorForTextCompares.setLayoutData(new GridData(SWT.LEFT, SWT.TOP, true, false));
      useCompareEditorForTextCompares.setText("Close Change Report Editors on Shutdown");
      try {
         boolean value =
            OseeApiService.userSvc().getBooleanSetting(CHANGE_REPORT_CLOSE_CHANGE_REPORT_EDITORS_ON_SHUTDOWN);
         useCompareEditorForTextCompares.setSelection(value);
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
      }

      try {
         showTokenForChangeName = new Button(composite, SWT.CHECK);
         showTokenForChangeName.setLayoutData(new GridData(SWT.LEFT, SWT.TOP, true, false));
         showTokenForChangeName.setText("Show Tokens for Change Names");
         try {
            boolean showToken = OseeApiService.userSvc().isShowTokenForChangeName();
            showTokenForChangeName.setSelection(showToken);
         } catch (OseeCoreException ex) {
            OseeLog.log(Activator.class, Level.SEVERE, ex);
         }
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
      }
      try {
         useServerLinks = new Button(composite, SWT.CHECK);
         useServerLinks.setLayoutData(new GridData(SWT.LEFT, SWT.TOP, true, false));
         useServerLinks.setText("Use server links on drag and drop");
         boolean value = OseeApiService.userSvc().getBooleanSetting(USE_SERVER_LINKS);
         useServerLinks.setSelection(value);
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
      }

      try {
         showArtifactEditorLines = new Button(composite, SWT.CHECK);
         showArtifactEditorLines.setLayoutData(new GridData(SWT.LEFT, SWT.TOP, true, false));
         showArtifactEditorLines.setText("Show separator lines in Artifact Editor (Light Mode only)");
         boolean hide = OseeApiService.userSvc().getBooleanSetting(ARTIFACT_EDITOR_HIDE_LINES);
         showArtifactEditorLines.setSelection(!hide);
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
      }

      createCompareEditorPreference(composite);

      return composite;
   }

   private void createCompareEditorPreference(Composite parent) {
      useCompareEditorForTextCompares = new Button(parent, SWT.CHECK);
      useCompareEditorForTextCompares.setLayoutData(new GridData(SWT.LEFT, SWT.TOP, true, false));
      useCompareEditorForTextCompares.setText("Use External Compare Editor for text compares");
      try {
         boolean value = OseeApiService.userSvc().getBooleanSetting(USE_EXTERNAL_COMPARE_EDITOR_FOR_TEXT);
         useCompareEditorForTextCompares.setSelection(value);
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
      }

      Composite composite = new Composite(parent, SWT.NULL);
      composite.setLayout(new GridLayout(3, false));
      composite.setLayoutData(new GridData(SWT.FILL, SWT.FILL, true, false));

      compareEditorTextBox = new Text(composite, SWT.BORDER);
      try {
         String value = OseeApiService.userSvc().getSetting(EXTERNAL_COMPARE_EDITOR_FOR_TEXT);
         compareEditorTextBox.setText(value);
      } catch (Exception ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
      }

      Button fileDialog = new Button(composite, SWT.NONE);
      fileDialog.setImage(PlatformUI.getWorkbench().getSharedImages().getImage(ISharedImages.IMG_OBJ_FILE));
      final Shell shell = composite.getShell();
      final Text fUserNameTextBox = compareEditorTextBox;
      fileDialog.addSelectionListener(new SelectionAdapter() {

         @Override
         public void widgetSelected(SelectionEvent e) {
            FileDialog dialog = new FileDialog(shell, SWT.OPEN);
            dialog.setFilterExtensions(new String[] {"*.*"});
            String defaultDir = fUserNameTextBox.getText();
            File dir = new File(defaultDir);
            if (dir.isFile() || dir.isDirectory()) {
               dialog.setFilterPath(defaultDir);
            } else {
               dialog.setFilterPath("c:\\");
            }

            String result = dialog.open();
            if (Strings.isValid(result)) {
               fUserNameTextBox.setText(result);
            }
         }
      });
      Button helpButton = new Button(composite, SWT.NONE);
      helpButton.setImage(ImageManager.getImage(CoreImage.HELP));
      helpButton.addSelectionListener(new SelectionAdapter() {

         @Override
         public void widgetSelected(SelectionEvent e) {
            HtmlDialog dialog = new HtmlDialog("External Compare Editor", "", AHTML.simplePage(
               "Example: </br></br>C:\\Program Files (x86)\\Beyond Compare 4\\BComp.exe \"%s\" \"%s\"</br></br>" + //
                  "%s will be replaced with filenames."));
            dialog.open();
         }
      });
   }

   private void setDefaultPresentation(Composite composite) {
      // TODO Temporary until editor opening can be configured by users
      Group group = new Group(composite, SWT.NULL);
      group.setText("Default Presentation (if applicable)");
      group.setLayout(new RowLayout(SWT.VERTICAL));
      artifactEditorButton = new Button(group, SWT.CHECK);
      artifactEditorButton.setText("Artifact Editor");
      artifactEditorButton.addSelectionListener(new SelectionListener() {

         @Override
         public void widgetSelected(SelectionEvent e) {
            if (artifactEditorButton.getSelection()) {
               editButton.setEnabled(false);
               editButton.setSelection(false);
            } else {
               editButton.setEnabled(true);
            }
         }

         @Override
         public void widgetDefaultSelected(SelectionEvent e) {
            //
         }
      });

      editButton = new Button(group, SWT.CHECK);
      editButton.setText("Edit Mode");
      editButton.addSelectionListener(new SelectionListener() {

         @Override
         public void widgetSelected(SelectionEvent e) {
            if (editButton.getSelection()) {
               artifactEditorButton.setEnabled(false);
               artifactEditorButton.setSelection(false);
            } else {
               artifactEditorButton.setEnabled(true);
            }
         }

         @Override
         public void widgetDefaultSelected(SelectionEvent e) {
            //
         }
      });

      try {
         artifactEditorButton.setSelection(RendererManager.isDefaultArtifactEditor());
         editButton.setSelection(
            OseeApiService.userSvc().getBooleanSetting(OseeProperties.DOUBLE_CLICK_SETTING_KEY_EDIT));
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
      }
   }

   /**
    * initialize the preference store to use with the workbench
    */
   @Override
   public void init(IWorkbench workbench) {
      // do nothing
   }

   @Override
   protected void performDefaults() {
      // do nothing
   }

   @Override
   protected void performApply() {
      performOk();
   }

   @Override
   public boolean performOk() {
      try {
         boolean editOnOpen = editButton.getSelection();
         OseeApiService.userSvc().setSetting(OseeProperties.DOUBLE_CLICK_SETTING_KEY_EDIT, String.valueOf(editOnOpen));

         UserService userService = ServiceUtil.getOseeClient().userService();
         if (editOnOpen) {
            userService.getUserGroup(CoreUserGroups.DefaultArtifactEditor).removeMember(OseeApiService.user(), true);
         } else {
            userService.getUserGroup(CoreUserGroups.DefaultArtifactEditor).addMember(OseeApiService.user(), true);
         }
         RendererManager.clearCaches();
         RendererManager.setDefaultArtifactEditor(artifactEditorButton.getSelection());

         if (useCompareEditorForTextCompares != null) {
            boolean result = useCompareEditorForTextCompares.getSelection();
            OseeApiService.userSvc().setSetting(CHANGE_REPORT_CLOSE_CHANGE_REPORT_EDITORS_ON_SHUTDOWN,
               String.valueOf(result));
         }
         boolean resultServerLink = useServerLinks.getSelection();
         OseeApiService.userSvc().setSetting(USE_SERVER_LINKS, String.valueOf(resultServerLink));
         if (showArtifactEditorLines != null) {
            boolean hide = !showArtifactEditorLines.getSelection();
            OseeApiService.userSvc().setSetting(ARTIFACT_EDITOR_HIDE_LINES, String.valueOf(hide));
         }

         if (showTokenForChangeName != null) {
            boolean set = showTokenForChangeName.getSelection();
            OseeApiService.userSvc().setShowTokenForChangeName(set);
         }
         if (useCompareEditorForTextCompares != null) {
            boolean result = useCompareEditorForTextCompares.getSelection();
            OseeApiService.userSvc().setSetting(USE_EXTERNAL_COMPARE_EDITOR_FOR_TEXT, String.valueOf(result));
         }
         if (compareEditorTextBox != null) {
            String editor = compareEditorTextBox.getText();
            OseeApiService.userSvc().setSetting(EXTERNAL_COMPARE_EDITOR_FOR_TEXT, editor);
         }

         OseeApiService.userArt().persist(getClass().getSimpleName());
      } catch (OseeCoreException ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      }
      return super.performOk();
   }

   /**
    * getters and setters are for tests
    */

   public Button getArtifactEditorButton() {
      return artifactEditorButton;
   }

   public void setArtifactEditorButton(Button artifactEditorButton) {
      this.artifactEditorButton = artifactEditorButton;
   }

   public Button getEditButton() {
      return editButton;
   }

   public void setEditButton(Button editButton) {
      this.editButton = editButton;
   }

   public Button getUseServerLinks() {
      return useServerLinks;
   }

   public void setUseServerLinks(Button useServerLinks) {
      this.useServerLinks = useServerLinks;
   }
}