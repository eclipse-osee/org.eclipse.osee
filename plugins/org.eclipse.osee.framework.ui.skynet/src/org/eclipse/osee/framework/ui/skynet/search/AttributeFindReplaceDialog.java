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

package org.eclipse.osee.framework.ui.skynet.search;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.logging.Level;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;
import org.eclipse.core.runtime.IProgressMonitor;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Status;
import org.eclipse.core.runtime.jobs.Job;
import org.eclipse.jface.dialogs.IDialogConstants;
import org.eclipse.osee.framework.core.data.AttributeTypeToken;
import org.eclipse.osee.framework.core.util.Result;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.plugin.core.util.Jobs;
import org.eclipse.osee.framework.skynet.core.artifact.Artifact;
import org.eclipse.osee.framework.skynet.core.artifact.Attribute;
import org.eclipse.osee.framework.skynet.core.attribute.AttributeTypeManager;
import org.eclipse.osee.framework.skynet.core.transaction.TransactionManager;
import org.eclipse.osee.framework.ui.skynet.artifact.editor.tab.art.AttributeTypeLabelProvider;
import org.eclipse.osee.framework.ui.skynet.internal.Activator;
import org.eclipse.osee.framework.ui.skynet.widgets.dialog.FilteredCheckboxAttributeTypeDialog;
import org.eclipse.swt.SWT;
import org.eclipse.swt.layout.GridData;
import org.eclipse.swt.layout.GridLayout;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;
import org.eclipse.swt.widgets.Label;
import org.eclipse.swt.widgets.Text;

/**
 * Dialog for performing find/replace of attribute values on a set of <code>Artifact</code>'s. The attribute types to
 * modify are chosen from a filterable checkbox list of the types valid on the artifacts' branch.
 *
 * @author Robert A. Fisher
 */
public class AttributeFindReplaceDialog extends FilteredCheckboxAttributeTypeDialog {

   private static final String TITLE = "Find/Replace Attribute Value";

   private final List<Artifact> artifacts;
   private Text txtFindRegEx;
   private Text txtReplaceStr;

   public AttributeFindReplaceDialog(List<Artifact> artifacts) {
      super(TITLE, "Select the attribute type(s) to perform the find/replace against.", getAttributeTypes(artifacts),
         new AttributeTypeLabelProvider(false), new AttributeTypeLabelProvider.Comparator());
      this.artifacts = artifacts == null ? Collections.emptyList() : artifacts;
   }

   private static Collection<AttributeTypeToken> getAttributeTypes(List<Artifact> artifacts) {
      if (artifacts == null || artifacts.isEmpty()) {
         return Collections.emptyList();
      }
      try {
         return AttributeTypeManager.getValidAttributeTypes(artifacts.get(0).getBranch());
      } catch (Exception ex) {
         OseeLog.log(Activator.class, Level.SEVERE, ex);
         return Collections.emptyList();
      }
   }

   //////////////////////////////////////////
   // UI Construction
   //////////////////////////////////////////

   @Override
   protected void createPostCustomArea(Composite parent) {
      Composite comp = new Composite(parent, SWT.NONE);
      comp.setLayout(new GridLayout(2, false));
      comp.setLayoutData(new GridData(SWT.FILL, SWT.CENTER, true, false));

      txtFindRegEx = createText(comp, "Find (regex):",
         "The regular expression to perform matching with against the attribute value");
      txtReplaceStr = createText(comp, "Replace With:",
         "The value to put in place of the value matched by the Find regular expression");

      txtFindRegEx.addModifyListener(e -> updateStatusLabel());
      // Base dialog only re-validates on selection change; checking a type must also update OK
      addCheckStateListener(e -> updateStatusLabel());
   }

   private Text createText(Composite parent, String labelText, String toolTip) {
      Label label = new Label(parent, SWT.LEFT);
      label.setText(labelText);
      label.setToolTipText(toolTip);
      Text text = new Text(parent, SWT.BORDER);
      text.setLayoutData(new GridData(SWT.FILL, SWT.CENTER, true, false));
      text.setToolTipText(toolTip);
      return text;
   }

   @Override
   protected Control createButtonBar(Composite parent) {
      Control control = super.createButtonBar(parent);
      // Base disables OK on creation; evaluate the real state now that the button exists
      updateStatusLabel();
      return control;
   }

   //////////////////////////////////////////
   // Validation
   //////////////////////////////////////////

   @Override
   protected Result isComplete() {
      if (artifacts.isEmpty()) {
         return new Result("No artifacts to modify.");
      }
      if (getChecked().isEmpty()) {
         return new Result("Select at least one attribute type.");
      }
      if (txtFindRegEx == null || txtFindRegEx.getText().isEmpty()) {
         return new Result("Enter a Find regular expression.");
      }
      try {
         Pattern.compile(txtFindRegEx.getText());
      } catch (PatternSyntaxException ex) {
         return new Result("Invalid Find regular expression: " + ex.getDescription());
      }
      return Result.TrueResult;
   }

   //////////////////////////////////////////
   // Storage
   //////////////////////////////////////////

   /**
    * MessageDialog closes on any button without calling okPressed, so the find/replace is started here. Values are
    * captured before super closes the dialog and disposes the widgets.
    */
   @Override
   protected void buttonPressed(int buttonId) {
      if (buttonId == IDialogConstants.OK_ID && isComplete().isTrue()) {
         startFindReplace(Pattern.compile(txtFindRegEx.getText()), txtReplaceStr.getText(),
            new ArrayList<>(getChecked()));
      }
      super.buttonPressed(buttonId);
   }

   private void startFindReplace(Pattern pattern, String replaceText, Collection<AttributeTypeToken> attributeTypes) {
      Job job = new Job(TITLE) {

         @Override
         protected IStatus run(IProgressMonitor monitor) {
            try {
               monitor.beginTask("Find/Replace " + attributeTypes + " Attribute Value", artifacts.size());
               for (Artifact artifact : artifacts) {
                  if (monitor.isCanceled()) {
                     return Status.CANCEL_STATUS;
                  }
                  monitor.subTask("Modifying " + artifact.getName());
                  for (AttributeTypeToken attributeType : attributeTypes) {
                     for (Attribute<?> attribute : artifact.getAttributes(attributeType)) {
                        Matcher matcher = pattern.matcher(attribute.toString());
                        // Only write attributes that match so unmatched ones aren't dirtied and persisted
                        if (matcher.find()) {
                           attribute.setFromString(matcher.replaceAll(replaceText));
                        }
                     }
                  }
                  monitor.worked(1);
               }
               TransactionManager.persistInTransaction("Attribute find replace dialog", artifacts);
               return Status.OK_STATUS;
            } catch (Exception ex) {
               return new Status(IStatus.ERROR, Activator.PLUGIN_ID, IStatus.OK, ex.getMessage(), ex);
            } finally {
               monitor.done();
            }
         }
      };
      Jobs.startJob(job);
   }
}
