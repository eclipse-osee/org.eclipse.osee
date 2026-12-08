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

package org.eclipse.nebula.widgets.xviewer.util.internal;

import org.eclipse.jface.window.DefaultToolTip;
import org.eclipse.jface.window.ToolTip;
import org.eclipse.swt.SWT;
import org.eclipse.swt.graphics.Point;
import org.eclipse.swt.graphics.Rectangle;
import org.eclipse.swt.widgets.Display;
import org.eclipse.swt.widgets.Listener;
import org.eclipse.swt.widgets.Tree;
import org.eclipse.swt.widgets.TreeColumn;
import org.osgi.framework.Bundle;
import org.osgi.framework.FrameworkUtil;
import org.osgi.framework.Version;

/**
 * Shows TreeColumn header tooltips ourselves on Windows SWT 3.130, where native header tooltips are hidden (SWT issue
 * #3108, fixed upstream by PR #3112). The header is a native child window whose mouse messages never become SWT events,
 * so no hover listener fires there. Instead, a short poll of the cursor runs only after the mouse leaves an SWT control
 * onto this tree's header, and stops as soon as it leaves the header.
 * <p>
 * Geometry (SWT win32 Tree.setScrollWidth): the header sits directly above the row view and both shift together with
 * horizontal scroll, so in tree coordinates the header is y in [-headerHeight, 0) and columns start at x = 0.
 * <p>
 * Applies only to SWT 3.130 so it switches itself off after an upgrade to an SWT with the fix, where it would otherwise
 * duplicate the native tooltip.
 */
public final class XViewerHeaderToolTip {

   private static final int POLL_MS = 150;
   private static final int SHOW_DELAY_MS = 500;

   private final Tree tree;
   private final DefaultToolTip toolTip;
   private final Runnable poll = this::poll;
   private boolean polling = false;
   private TreeColumn hoverColumn;
   private long hoverStart;
   private boolean shown = false;

   private XViewerHeaderToolTip(Tree tree) {
      this.tree = tree;
      this.toolTip = new DefaultToolTip(tree, ToolTip.NO_RECREATE, true);
   }

   public static void install(Tree tree) {
      if (tree == null || tree.isDisposed() || !isAffectedSwt()) {
         return;
      }
      XViewerHeaderToolTip headerToolTip = new XViewerHeaderToolTip(tree);
      Display display = tree.getDisplay();
      // Leaving any SWT control onto the header (rows below, search bar above) sends MouseExit; start polling then
      Listener exitFilter = e -> headerToolTip.startIfOverHeader();
      display.addFilter(SWT.MouseExit, exitFilter);
      tree.addDisposeListener(e -> {
         display.removeFilter(SWT.MouseExit, exitFilter);
         headerToolTip.stop();
      });
   }

   private static boolean isAffectedSwt() {
      try {
         if (!"win32".equals(SWT.getPlatform())) {
            return false;
         }
         Bundle swt = FrameworkUtil.getBundle(Tree.class);
         if (swt == null) {
            return false;
         }
         Version version = swt.getVersion();
         return version.getMajor() == 3 && version.getMinor() == 130;
      } catch (Throwable th) {
         // Standalone (non-OSGi) XViewer has no bundle info; leave native behavior alone
         return false;
      }
   }

   private void startIfOverHeader() {
      if (!polling && getHeaderColumnUnderCursor() != null) {
         polling = true;
         hoverColumn = null;
         tree.getDisplay().timerExec(POLL_MS, poll);
      }
   }

   private void poll() {
      if (tree.isDisposed()) {
         return;
      }
      TreeColumn column = getHeaderColumnUnderCursor();
      if (column == null) {
         stop();
         return;
      }
      if (column != hoverColumn) {
         toolTip.hide();
         shown = false;
         hoverColumn = column;
         hoverStart = System.currentTimeMillis();
      } else if (!shown && System.currentTimeMillis() - hoverStart >= SHOW_DELAY_MS) {
         String text = column.getToolTipText();
         if (text != null && !text.isEmpty()) {
            toolTip.setText(text);
            Point cursor = tree.toControl(tree.getDisplay().getCursorLocation());
            toolTip.show(new Point(cursor.x + 10, cursor.y + 15));
         }
         shown = true;
      }
      tree.getDisplay().timerExec(POLL_MS, poll);
   }

   private void stop() {
      polling = false;
      shown = false;
      hoverColumn = null;
      if (!tree.isDisposed()) {
         tree.getDisplay().timerExec(-1, poll);
         toolTip.hide();
      }
   }

   private TreeColumn getHeaderColumnUnderCursor() {
      if (tree.isDisposed() || !tree.isVisible() || !tree.getHeaderVisible()) {
         return null;
      }
      Point cursor = tree.getDisplay().getCursorLocation();
      // Must be inside the tree's outer bounds (header + rows) so a header scrolled out of view does not count
      Rectangle bounds = tree.getBounds();
      Point origin = tree.getParent().toDisplay(bounds.x, bounds.y);
      if (!new Rectangle(origin.x, origin.y, bounds.width, bounds.height).contains(cursor)) {
         return null;
      }
      Point local = tree.toControl(cursor);
      if (local.y >= 0 || local.y < -tree.getHeaderHeight()) {
         return null;
      }
      int x = 0;
      for (int index : tree.getColumnOrder()) {
         TreeColumn column = tree.getColumn(index);
         int width = column.getWidth();
         if (local.x >= x && local.x < x + width) {
            return column;
         }
         x += width;
      }
      return null;
   }
}
