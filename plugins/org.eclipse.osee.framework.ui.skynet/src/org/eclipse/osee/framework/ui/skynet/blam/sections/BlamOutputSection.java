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

package org.eclipse.osee.framework.ui.skynet.blam.sections;

import java.io.File;
import java.util.ArrayList;
import org.eclipse.jface.action.Action;
import org.eclipse.jface.action.ActionContributionItem;
import org.eclipse.osee.framework.core.data.OseeData;
import org.eclipse.osee.framework.core.operation.OperationLogger;
import org.eclipse.osee.framework.jdk.core.result.IResultDataListener;
import org.eclipse.osee.framework.jdk.core.result.Manipulations;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.jdk.core.util.Collections;
import org.eclipse.osee.framework.jdk.core.util.Lib;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.framework.ui.skynet.blam.AbstractBlam;
import org.eclipse.osee.framework.ui.skynet.blam.BlamEditor;
import org.eclipse.osee.framework.ui.skynet.internal.Activator;
import org.eclipse.osee.framework.ui.skynet.results.XResultDataUI;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.XXTextWidget;
import org.eclipse.osee.framework.ui.swt.ALayout;
import org.eclipse.osee.framework.ui.swt.Displays;
import org.eclipse.osee.framework.ui.swt.Widgets;
import org.eclipse.swt.SWT;
import org.eclipse.swt.custom.StyleRange;
import org.eclipse.swt.graphics.Color;
import org.eclipse.swt.layout.GridData;
import org.eclipse.swt.layout.GridLayout;
import org.eclipse.swt.program.Program;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.ToolBar;
import org.eclipse.ui.forms.IManagedForm;
import org.eclipse.ui.forms.widgets.FormToolkit;
import org.eclipse.ui.forms.widgets.Section;

/**
 * @author Roberto E. Escobar
 */
public class BlamOutputSection extends BaseBlamSection {

   private static final int OUTPUT_MIN_HEIGHT = 150;
   private static final int OUTPUT_MAX_HEIGHT = 500;
   private static final int OUTPUT_WIDTH = 200;
   private static final String OUTPUT_FILE_SUFFIX = "-output.html";
   private static final String OPEN_OUTPUT_TEXT = "Open Results in Browser";
   private static final String OPEN_OUTPUT_TOOLTIP = "Write the BLAM results to OseeData and open them in the system browser";
   private XXTextWidget outputText;
   private OperationLogger operationLogger;
   private XResultData rd;
   private final Action executBlamAction;
   private Action openOutputAction;
   private final IResultDataListener resultDataListener = new IResultDataListener() {

      @Override
      public void log(XResultData.Type type, String text) {
         appendText(text, type);
      }
   };

   public BlamOutputSection(BlamEditor editor, AbstractBlam abstractBlam, Composite parent, FormToolkit toolkit, int style, Action executBlamAction) {
      super(editor, abstractBlam, parent, toolkit, style);
      this.executBlamAction = executBlamAction;
      this.operationLogger = new InternalLogger();
   }

   public void simluateRun() {
      this.executBlamAction.run();
   }

   @Override
   public void initialize(IManagedForm form) {
      super.initialize(form);
      Section section = getSection();
      section.setText("Execute");
      section.setLayout(new GridLayout());
      section.setLayoutData(new GridData(SWT.FILL, SWT.FILL, true, true));

      final FormToolkit toolkit = getManagedForm().getToolkit();
      Composite composite = toolkit.createComposite(getSection(), toolkit.getBorderStyle() | SWT.WRAP);
      composite.setLayout(new GridLayout());
      composite.setLayoutData(new GridData(SWT.FILL, SWT.FILL, true, true));

      ToolBar toolBar = ALayout.createCommonToolBar(composite);
      if (executBlamAction != null) {
         ActionContributionItem contributionItem = new ActionContributionItem(executBlamAction);
         contributionItem.setMode(ActionContributionItem.MODE_FORCE_TEXT);
         contributionItem.fill(toolBar, -1);
      }
      openOutputAction = new Action(OPEN_OUTPUT_TEXT) {
         @Override
         public void run() {
            openResultsInBrowser();
         }
      };
      openOutputAction.setToolTipText(OPEN_OUTPUT_TOOLTIP);
      openOutputAction.setEnabled(rd != null);
      new ActionContributionItem(openOutputAction).fill(toolBar, -1);

      outputText = new XXTextWidget(XXTextWidget.ID, "", abstractBlam.getOutputMessage());
      outputText.setDisplayLabel(false);
      outputText.setFillHorizontally(true);
      outputText.setFillVertically(true);
      outputText.setSpellCheck(false);
      outputText.createWidgets(getManagedForm(), composite, 1);
      outputText.setEditable(false);
      GridData gd = new GridData(SWT.FILL, SWT.FILL, true, true);
      gd.heightHint = OUTPUT_MIN_HEIGHT;
      gd.widthHint = OUTPUT_WIDTH;
      outputText.getStyledText().setLayoutData(gd);

      getSection().setClient(composite);
      toolkit.paintBordersFor(composite);

      section.layout(true);
      form.getForm().getBody().layout(true);

   }

   public void appendText(final String text) {
      if (rd != null) {
         rd.log(text);
      } else {
         appendText(text, XResultData.Type.Info);
      }
   }

   private void appendText(final String text, final XResultData.Type type) {
      Displays.ensureInDisplayThread(new Runnable() {
         @Override
         public void run() {
            if (outputText != null && Widgets.isAccessible(outputText.getStyledText())) {
               appendStyledText(text, type);
               updateOutputHeight();
               getManagedForm().reflow(true);
            }
         }
      });
   }

   public void setText(final String text) {
      Displays.ensureInDisplayThread(new Runnable() {
         @Override
         public void run() {
            if (outputText != null && Widgets.isAccessible(outputText.getStyledText())) {
               outputText.getStyledText().setText("");
               if (rd != null) {
                  rd.log(text);
               } else {
                  appendText(text, XResultData.Type.Info);
               }
               getManagedForm().reflow(true);
            }
         }
      });
   }

   public OperationLogger getOutput() {
      return operationLogger;
   }

   @Override
   public void dispose() {
      if (rd != null && rd.listeners != null) {
         rd.listeners.remove(resultDataListener);
      }
      if (outputText != null) {
         outputText.dispose();
      }
      super.dispose();
   }

   @Override
   public void refresh() {
      if (outputText != null && Widgets.isAccessible(outputText.getStyledText())) {
         super.refresh();
         updateOutputHeight();
         getManagedForm().reflow(true);
      }
   }

   private final class InternalLogger extends OperationLogger {

      @Override
      public void log(String... row) {
         appendText(Collections.toString(", ", (Object[]) row) + "\n");
      }

      @Override
      public void log(Throwable th) {
         String message = String.format("\n\nException Running - %s", Lib.exceptionToString(th));
         if (rd != null) {
            rd.logStr(XResultData.Type.Severe, message);
         } else {
            appendText(message, XResultData.Type.Severe);
         }
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, th);
      }
   }

   public OperationLogger getOperationLogger() {
      return operationLogger;
   }

   public void setOperationLogger(OperationLogger operationLogger) {
      this.operationLogger = operationLogger;
   }

   public XResultData getResults() {
      return rd;
   }

   public void setRd(XResultData rd) {
      if (this.rd != null && this.rd.listeners != null) {
         this.rd.listeners.remove(resultDataListener);
      }
      this.rd = rd;
      if (rd != null) {
         rd.listeners = rd.listeners == null ? new ArrayList<>() : new ArrayList<>(rd.listeners);
         rd.listeners.add(resultDataListener);
         displayResultData();
      }
      if (openOutputAction != null) {
         openOutputAction.setEnabled(rd != null);
      }
   }

   private void openResultsInBrowser() {
      if (rd == null) {
         return;
      }
      try {
         String html = XResultDataUI.getReport(rd, abstractBlam.getName(), Manipulations.HTML_MANIPULATIONS,
            Manipulations.CONVERT_NEWLINES, Manipulations.ERROR_WARNING_HEADER).getManipulatedHtml();
         String fileName = abstractBlam.getName().replaceAll("[^a-zA-Z0-9.-]", "_") + OUTPUT_FILE_SUFFIX;
         File outputFile = OseeData.writeToFile(fileName, html);
         Program.launch(outputFile.getAbsolutePath());
      } catch (Exception ex) {
         OseeLog.log(Activator.class, OseeLevel.SEVERE_POPUP, ex);
      }
   }

   private void displayResultData() {
      Displays.ensureInDisplayThread(new Runnable() {
         @Override
         public void run() {
            if (outputText != null && Widgets.isAccessible(outputText.getStyledText())) {
               outputText.getStyledText().setText("");
               for (String result : rd.getResults()) {
                  appendStyledText(result, getResultType(result));
               }
               updateOutputHeight();
               getManagedForm().reflow(true);
            }
         }
      });
   }

   private void appendStyledText(String text, XResultData.Type type) {
      if (text == null) {
         return;
      }
      int start = outputText.getStyledText().getCharCount();
      outputText.getStyledText().append(text);
      outputText.getStyledText().setStyleRange(new StyleRange(start, text.length(), getColor(type), null));
   }

   private void updateOutputHeight() {
      GridData gridData = (GridData) outputText.getStyledText().getLayoutData();
      int contentHeight = outputText.getStyledText().getLineCount() * outputText.getStyledText().getLineHeight();
      int height = Math.max(OUTPUT_MIN_HEIGHT, Math.min(contentHeight, OUTPUT_MAX_HEIGHT));
      if (gridData.heightHint != height) {
         gridData.heightHint = height;
         outputText.getStyledText().setLayoutData(gridData);
      }
   }

   private XResultData.Type getResultType(String result) {
      if (result != null && result.startsWith("Error:")) {
         return XResultData.Type.Severe;
      } else if (result != null && result.startsWith("Warning:")) {
         return XResultData.Type.Warning;
      } else if (result != null && result.startsWith("Success:")) {
         return XResultData.Type.Success;
      }
      return XResultData.Type.Info;
   }

   private Color getColor(XResultData.Type type) {
      if (type == XResultData.Type.Severe || type == XResultData.Type.ConsoleErr) {
         return outputText.getStyledText().getDisplay().getSystemColor(SWT.COLOR_RED);
      } else if (type == XResultData.Type.Warning) {
         return outputText.getStyledText().getDisplay().getSystemColor(SWT.COLOR_BLUE);
      } else if (type == XResultData.Type.Info || type == XResultData.Type.ConsoleOut) {
         return outputText.getStyledText().getDisplay().getSystemColor(SWT.COLOR_DARK_GREEN);
      }
      return outputText.getStyledText().getDisplay().getSystemColor(SWT.COLOR_DARK_GREEN);
   }
}
