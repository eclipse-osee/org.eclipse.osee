/*********************************************************************
 * Copyright (c) 2014 Boeing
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

package org.eclipse.osee.framework.ui.skynet.widgets.dialog;

import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import org.eclipse.jface.dialogs.IDialogConstants;
import org.eclipse.jface.viewers.ILabelProvider;
import org.eclipse.jface.viewers.ITreeContentProvider;
import org.eclipse.osee.framework.core.data.AttributeTypeToken;
import org.eclipse.osee.framework.core.util.Result;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.skynet.core.attribute.AttributeTypeManager;
import org.eclipse.osee.framework.ui.plugin.util.ArrayTreeContentProvider;
import org.eclipse.osee.framework.ui.skynet.artifact.editor.tab.art.AttributeTypeLabelProvider;
import org.eclipse.osee.framework.ui.skynet.internal.Activator;
import org.eclipse.osee.framework.ui.skynet.util.AttributeTypeNameComparator;
import org.eclipse.swt.graphics.Point;
import org.eclipse.swt.layout.GridData;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;

/**
 * @author Donald G. Dunne
 */
public class FilteredCheckboxAttributeTypeDialog extends FilteredCheckboxTreeDialog<AttributeTypeToken> {

   public FilteredCheckboxAttributeTypeDialog(String title, String message) {
      this(title, message, AttributeTypeManager.getAllTypes(), new ArrayTreeContentProvider(),
         new AttributeTypeLabelProvider());
   }

   public FilteredCheckboxAttributeTypeDialog(String title, String message, Collection<? extends AttributeTypeToken> selectable) {
      this(title, message, selectable, new ArrayTreeContentProvider(), new AttributeTypeLabelProvider());
   }

   public FilteredCheckboxAttributeTypeDialog(String title, String message, Collection<? extends AttributeTypeToken> selectable, ILabelProvider labelProvider) {
      this(title, message, selectable, new ArrayTreeContentProvider(), labelProvider);
   }

   public FilteredCheckboxAttributeTypeDialog(String title, String message, Collection<? extends AttributeTypeToken> selectable, ILabelProvider labelProvider, org.eclipse.jface.viewers.ViewerComparator comparator) {
      super(title, message, new ArrayTreeContentProvider(), labelProvider, comparator);
      this.selectables.addAll(selectable);
   }

   public FilteredCheckboxAttributeTypeDialog(String title, String message, Collection<? extends AttributeTypeToken> selectable, ITreeContentProvider contentProvider, ILabelProvider labelProvider) {
      super(title, message, contentProvider, labelProvider, new AttributeTypeNameComparator());
      this.selectables.addAll(selectable);
   }

   public FilteredCheckboxAttributeTypeDialog(String title, Collection<? extends AttributeTypeToken> selectable) {
      this(title, title, selectable, new AttributeTypeLabelProvider());
   }

   @Override
   protected Point getInitialSize() {
      Point size = super.getInitialSize();
      return new Point(getNormalDialogWidth(), size.y);
   }

   private int getNormalDialogWidth() {
      return convertHorizontalDLUsToPixels(IDialogConstants.MINIMUM_MESSAGE_AREA_WIDTH);
   }

   @Override
   public Collection<AttributeTypeToken> getChecked() {
      if (super.getTreeViewer() == null) {
         return Collections.emptyList();
      }
      Set<AttributeTypeToken> checked = new HashSet<>();
      for (Object obj : getResult()) {
         checked.add((AttributeTypeToken) obj);
      }
      return checked;
   }

   @Override
   protected Control createDialogArea(Composite container) {
      Control comp = super.createDialogArea(container);
      int normalDialogWidth = getNormalDialogWidth();
      GridData filteredTreeLayoutData = new GridData(GridData.FILL_BOTH);
      filteredTreeLayoutData.widthHint = normalDialogWidth;
      getTreeViewer().setLayoutData(filteredTreeLayoutData);
      if (getTreeViewer().getViewer().getTree().getLayoutData() instanceof GridData treeLayoutData) {
         treeLayoutData.widthHint = normalDialogWidth;
      }
      try {
         getTreeViewer().getViewer().setInput(selectables);
      } catch (Exception ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      }
      return comp;
   }

   @Override
   protected Result isComplete() {
      return super.isComplete();
   }

   public Collection<? extends AttributeTypeToken> getSelectable() {
      return selectables;
   }

   public void setSelectable(Collection<? extends AttributeTypeToken> selectable) {
      this.selectables.addAll(selectable);
   }
}
