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

package org.eclipse.osee.framework.ui.skynet.widgets.dialog;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import org.eclipse.jface.dialogs.MessageDialog;
import org.eclipse.jface.viewers.IBaseLabelProvider;
import org.eclipse.jface.viewers.ICheckStateListener;
import org.eclipse.jface.viewers.IContentProvider;
import org.eclipse.jface.viewers.ISelectionChangedListener;
import org.eclipse.jface.viewers.SelectionChangedEvent;
import org.eclipse.jface.viewers.StructuredSelection;
import org.eclipse.jface.viewers.ViewerComparator;
import org.eclipse.osee.framework.core.util.Result;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.framework.ui.skynet.widgets.dialog.FilteredCheckboxTree.FilterableCheckboxTreeViewer;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.util.FilteredCheckboxTreeListener;
import org.eclipse.osee.framework.ui.swt.ALayout;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.ToStringContainsPatternFilter;
import org.eclipse.osee.framework.ui.swt.Widgets;
import org.eclipse.swt.SWT;
import org.eclipse.swt.events.SelectionAdapter;
import org.eclipse.swt.events.SelectionEvent;
import org.eclipse.swt.layout.GridData;
import org.eclipse.swt.layout.GridLayout;
import org.eclipse.swt.program.Program;
import org.eclipse.swt.widgets.Button;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;
import org.eclipse.swt.widgets.Label;
import org.eclipse.swt.widgets.TreeItem;
import org.eclipse.ui.dialogs.PatternFilter;

public class FilteredCheckboxTreeDialog<T> extends MessageDialog {

   protected Label statusLabel;
   protected Button okButton;
   private boolean okSelected = false;
   private FilteredCheckboxTree treeViewer;
   private Object input;
   private IContentProvider contentProvider;
   private final IBaseLabelProvider labelProvider;
   private Collection<T> initialSelections;
   private final ViewerComparator viewerComparator;
   private boolean showSelectButtons = false;
   private boolean expandChecked = false;
   private boolean multiSelect = true;
   private PatternFilter patternFilter;
   protected Collection<T> selectables = new ArrayList<>();
   private boolean clearAllowed;
   private boolean clearSelected = false;
   private String descUrl;
   private FilteredCheckboxTreeListener filteredCheckboxTreeListener;

   public FilteredCheckboxTreeDialog(String dialogTitle, String dialogMessage, IContentProvider contentProvider, IBaseLabelProvider labelProvider) {
      this(dialogTitle, dialogMessage, contentProvider, labelProvider, null);
   }

   public FilteredCheckboxTreeDialog(String dialogTitle, String dialogMessage, IContentProvider contentProvider, IBaseLabelProvider labelProvider, ViewerComparator viewerSorter) {
      this(dialogTitle, dialogMessage, contentProvider, labelProvider, viewerSorter, false);
   }

   public FilteredCheckboxTreeDialog(String dialogTitle, String dialogMessage, IContentProvider contentProvider, IBaseLabelProvider labelProvider, ViewerComparator viewerSorter, boolean clearAllowed) {
      super(Displays.getActiveShell(), dialogTitle, null, dialogMessage, MessageDialog.NONE,
         (clearAllowed ? new String[] {"OK", "Cancel", "Clear"} : new String[] {"OK", "Cancel"}), 0);
      this.contentProvider = contentProvider;
      this.labelProvider = labelProvider;
      this.viewerComparator = viewerSorter;
      this.clearAllowed = clearAllowed;
      this.patternFilter = new ToStringContainsPatternFilter();
      setShellStyle(getShellStyle() | SWT.RESIZE);
   }

   public FilteredCheckboxTreeDialog(String dialogTitle, String dialogMessage, Collection<T> selectables, IContentProvider contentProvider, IBaseLabelProvider labelProvider, ViewerComparator viewerSorter) {
      this(dialogTitle, dialogMessage, contentProvider, labelProvider, viewerSorter);
      this.selectables = selectables;
   }

   public void setShowSelectButtons(boolean showSelectButtons) {
      this.showSelectButtons = showSelectButtons;
   }

   protected void createPreCustomArea(Composite parent) {
      // provided for subclass implementation
   }

   protected void createPostCustomArea(Composite parent) {
      // provided for subclass implementation
   }

   public void setInput(Object input) {
      this.input = input;
      if (treeViewer != null) {
         treeViewer.getViewer().setInput(input);
      }
   }

   public void setInitialSelections(Collection<T> initialSelections) {
      this.initialSelections = initialSelections;
      if (treeViewer != null) {
         getCheckboxTreeViewer().setCheckedElements(initialSelections.toArray());
      }
   }

   protected FilterableCheckboxTreeViewer getCheckboxTreeViewer() {
      return treeViewer.getCheckboxTreeViewer();
   }

   public Object[] getResult() {
      if (treeViewer == null) {
         return new Object[] {};
      }
      return getCheckboxTreeViewer().getCheckedElements();
   }

   @Override
   protected Control createCustomArea(Composite parent) {

      statusLabel = new Label(parent, SWT.NONE);
      statusLabel.setForeground(Displays.getSystemColor(SWT.COLOR_RED));
      createPreCustomArea(parent);

      Composite aiComp = new Composite(parent, SWT.NONE);
      aiComp.setLayout(ALayout.getZeroMarginLayout());
      aiComp.setLayoutData(new GridData(GridData.FILL_BOTH));

      treeViewer = new FilteredCheckboxTree(aiComp,
         SWT.CHECK | (multiSelect ? SWT.MULTI : SWT.NONE) | SWT.READ_ONLY | SWT.H_SCROLL | SWT.V_SCROLL | SWT.BORDER,
         patternFilter);
      GridData gd = new GridData(SWT.FILL, SWT.FILL, true, true);
      gd.heightHint = 350;
      treeViewer.getViewer().getTree().setLayoutData(gd);
      treeViewer.getViewer().setContentProvider(contentProvider);
      treeViewer.getViewer().setLabelProvider(labelProvider);
      treeViewer.getViewer().setAutoExpandLevel(0);
      if (viewerComparator != null) {
         treeViewer.getViewer().setComparator(viewerComparator);
      }
      treeViewer.getViewer().addSelectionChangedListener(new ISelectionChangedListener() {
         @Override
         public void selectionChanged(SelectionChangedEvent event) {
            updateStatusLabel();
         }
      });
      if (filteredCheckboxTreeListener != null) {
         filteredCheckboxTreeListener.treeViewerCreated(treeViewer);
      }
      if (selectables != null && !selectables.isEmpty()) {
         setInput(selectables);
         for (T selectable : selectables) {
            treeViewer.getCheckboxTreeViewer().getOrCreateItem(selectable);
         }
      }

      if (input != null) {
         treeViewer.getViewer().setInput(input);
      }
      if (initialSelections != null) {
         treeViewer.setInitalChecked(initialSelections);
      }
      updateStatusLabel();

      if (showSelectButtons) {
         Composite comp = new Composite(parent, SWT.NONE);
         comp.setLayout(new GridLayout(2, false));
         comp.setLayoutData(new GridData());

         Button selectAllButton = new Button(comp, SWT.PUSH);
         selectAllButton.setText("Select All");
         selectAllButton.addSelectionListener(new SelectionAdapter() {
            @Override
            public void widgetSelected(SelectionEvent e) {
               treeViewer.setCheckAll(true);
               updateStatusLabel();
            }
         });

         Button deSelectAllButton = new Button(comp, SWT.PUSH);
         deSelectAllButton.setText("De-Select All");
         deSelectAllButton.addSelectionListener(new SelectionAdapter() {
            @Override
            public void widgetSelected(SelectionEvent e) {
               treeViewer.setCheckAll(false);
               updateStatusLabel();
            }
         });
      }
      if (expandChecked) {
         getCheckboxTreeViewer().expandChecked();
      }

      if (Strings.isValid(descUrl)) {
         Composite composite = new Composite(parent, SWT.None);
         composite.setLayout(new GridLayout());
         composite.setLayoutData(new GridData());

         final Button button = new Button(composite, SWT.PUSH);
         button.setText("Show Descriptions");
         button.addSelectionListener(new SelectionAdapter() {
            @Override
            public void widgetSelected(SelectionEvent e) {
               Program.launch(descUrl);
               close();
            }
         });
      }

      createPostCustomArea(parent);

      // This resolves a bug where check of a item after scroll down, jumps scroll to top
      if (treeViewer.getViewer().getTree().getItems().length > 0) {
         TreeItem item = treeViewer.getViewer().getTree().getItem(0);
         StructuredSelection newSelection = new StructuredSelection(Arrays.asList(item));
         treeViewer.getViewer().setSelection(newSelection);
      }

      return parent;
   }

   public void addCheckStateListener(ICheckStateListener listener) {
      getCheckboxTreeViewer().addCheckStateListener(listener);
   }

   protected void updateStatusLabel() {
      Result result = isComplete();
      if (result.isFalse()) {
         statusLabel.setText(result.getText());
      } else {
         statusLabel.setText("");
      }
      statusLabel.getParent().layout();
      updateButtons();
   }

   @Override
   protected Control createButtonBar(Composite parent) {
      Control c = super.createButtonBar(parent);
      okButton = getButton(0);
      okButton.setEnabled(false);
      okButton.addSelectionListener(new SelectionAdapter() {
         @Override
         public void widgetSelected(SelectionEvent e) {
            okSelected = true;
         }
      });
      if (clearAllowed) {
         Button clearButton = getButton(2);
         clearButton.addSelectionListener(new SelectionAdapter() {
            @Override
            public void widgetSelected(SelectionEvent e) {
               clearSelected = true;
            }
         });
      }
      // Deferred so the filter field keeps focus after the dialog finishes opening
      getShell().getDisplay().asyncExec(() -> {
         if (treeViewer != null && Widgets.isAccessible(treeViewer.getFilterControl())) {
            treeViewer.getFilterControl().setFocus();
         }
      });

      return c;
   }

   protected Result isComplete() {
      return Result.TrueResult;
   }

   private void updateButtons() {
      if (okButton != null) {
         okButton.setEnabled(isComplete().isTrue());
      }
   }

   public FilteredCheckboxTree getTreeViewer() {
      return treeViewer;
   }

   public void setExpandChecked(boolean expandChecked) {
      this.expandChecked = expandChecked;
   }

   public void setMultiSelect(boolean multiSelect) {
      this.multiSelect = multiSelect;
   }

   public void setPatternFilter(PatternFilter patternFilter) {
      this.patternFilter = patternFilter;
   }

   @SuppressWarnings("unchecked")
   public Collection<T> getChecked() {
      List<T> checked = new ArrayList<>();
      for (Object obj : getResult()) {
         checked.add((T) obj);
      }
      return checked;
   }

   public Collection<T> getInitialSelections() {
      return initialSelections;
   }

   public void setContentProvider(IContentProvider contentProvider) {
      this.contentProvider = contentProvider;
   }

   public boolean isClearSelected() {
      return clearSelected;
   }

   public boolean isClearAllowed() {
      return clearAllowed;
   }

   public void setClearAllowed(boolean clearAllowed) {
      this.clearAllowed = clearAllowed;
   }

   public void setDescUrl(String descUrl) {
      this.descUrl = descUrl;
   }

   public void setFilteredCheckboxTreeListener(FilteredCheckboxTreeListener filteredCheckboxTreeListener) {
      this.filteredCheckboxTreeListener = filteredCheckboxTreeListener;
   }

   public boolean isOkSelected() {
      return okSelected;
   }

}
