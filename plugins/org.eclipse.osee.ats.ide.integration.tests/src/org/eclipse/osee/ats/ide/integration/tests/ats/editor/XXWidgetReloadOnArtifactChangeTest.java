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

package org.eclipse.osee.ats.ide.integration.tests.ats.editor;

import org.eclipse.osee.ats.api.data.AtsAttributeTypes;
import org.eclipse.osee.ats.ide.integration.tests.AtsApiService;
import org.eclipse.osee.ats.ide.integration.tests.ats.workflow.AtsTestUtil;
import org.eclipse.osee.ats.ide.workflow.teamwf.TeamWorkFlowArtifact;
import org.eclipse.osee.framework.skynet.core.event.model.ArtifactEvent;
import org.eclipse.osee.framework.skynet.core.transaction.SkynetTransaction;
import org.eclipse.osee.framework.skynet.core.transaction.TransactionManager;
import org.eclipse.osee.framework.ui.skynet.widgets.util.ArtifactChangeScope;
import org.eclipse.osee.framework.ui.skynet.widgets.xx.XXStringsWidget;
import org.eclipse.swt.SWT;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Shell;
import org.eclipse.ui.PlatformUI;
import org.junit.After;
import org.junit.AfterClass;
import org.junit.Assert;
import org.junit.Before;
import org.junit.BeforeClass;
import org.junit.Test;

/**
 * Regression test: an XX widget bound to an artifact must show a value that changed outside the widget (REST, web,
 * another client) when the artifact event's {@link ArtifactChangeScope} includes its type, and must not reload when it
 * does not.
 */
public class XXWidgetReloadOnArtifactChangeTest {

   private static final String ORIGINAL = "Original description";
   private static final String CHANGED = "Changed outside the widget";

   private TeamWorkFlowArtifact teamWf;
   private Composite comp;

   @BeforeClass
   public static void cleanupBefore() {
      AtsTestUtil.cleanupAndReset(XXWidgetReloadOnArtifactChangeTest.class.getSimpleName());
   }

   @AfterClass
   public static void cleanupAfter() {
      AtsTestUtil.cleanup();
   }

   @Before
   public void setUp() {
      Assert.assertFalse("Test should not be run in production db",
         AtsApiService.get().getStoreService().isProductionDb());
      teamWf = AtsTestUtil.getTeamWf();
      changeDescription(ORIGINAL);
      Shell shell = PlatformUI.getWorkbench().getActiveWorkbenchWindow().getShell();
      comp = new Composite(shell, SWT.NONE);
   }

   @After
   public void tearDown() {
      if (comp != null && !comp.isDisposed()) {
         comp.dispose();
      }
   }

   @Test
   public void testChangedTypeWidgetReloads() {
      XXStringsWidget widget = new XXStringsWidget(XXStringsWidget.ID, "Description", AtsAttributeTypes.Description);
      widget.createWidgets(comp, SWT.NONE);
      widget.setArtifact(teamWf);
      Assert.assertEquals(ORIGINAL, widget.getDisplayValue());

      ArtifactChangeScope changed = changeDescription(CHANGED);
      Assert.assertTrue(changed.isAttributeChanged(AtsAttributeTypes.Description));
      Assert.assertFalse(changed.isAttributeChanged(AtsAttributeTypes.CurrentStateName));

      // refresh() only redraws the loaded value; it is not expected to see the change
      widget.refresh();
      Assert.assertEquals(ORIGINAL, widget.getDisplayValue());

      widget.refreshOnArtifactChange(changed);
      Assert.assertEquals(CHANGED, widget.getDisplayValue());
   }

   @Test
   public void testUnchangedTypeWidgetDoesNotReload() {
      XXStringsWidget widget =
         new XXStringsWidget(XXStringsWidget.ID, "Current State", AtsAttributeTypes.CurrentStateName);
      widget.createWidgets(comp, SWT.NONE);
      widget.setArtifact(teamWf);
      // Differs from the stored state, so a reload would be visible
      widget.setSelected("Not reloaded", false);

      widget.refreshOnArtifactChange(changeDescription(CHANGED));

      Assert.assertEquals("Not reloaded", widget.getDisplayValue());
   }

   @Test
   public void testNonStorageWidgetKeepsItsValue() {
      XXStringsWidget widget = new XXStringsWidget("Computed");
      widget.createWidgets(comp, SWT.NONE);
      widget.setArtifact(teamWf);
      widget.setSelected("Computed value", false);

      widget.refreshOnArtifactChange(ArtifactChangeScope.ALL);

      Assert.assertEquals("Computed value", widget.getDisplayValue());
   }

   /**
    * Builds the event the same way the sending client does, from the dirty attribute before persist, so the returned
    * scope is what WfeArtifactEventManager would pass to the editor.
    */
   private ArtifactChangeScope changeDescription(String description) {
      teamWf.setSoleAttributeValue(AtsAttributeTypes.Description, description);
      ArtifactEvent event = new ArtifactEvent(teamWf.getBranch());
      event.addArtifact(teamWf);
      SkynetTransaction tx = TransactionManager.createTransaction(teamWf.getBranch(), getClass().getSimpleName());
      tx.addArtifact(teamWf);
      tx.execute();
      return ArtifactChangeScope.of(event, teamWf);
   }
}
