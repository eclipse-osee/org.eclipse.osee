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

package org.eclipse.osee.ats.ide.integration.tests;

import org.eclipse.osee.ats.ide.integration.tests.ats.actions.AtsTest_Action_Suite;
import org.eclipse.osee.ats.ide.integration.tests.ats.query.AtsTest_Query_Suite;
import org.eclipse.osee.ats.ide.integration.tests.ats.rest.AtsRestCoverageTest;
import org.eclipse.osee.ats.ide.integration.tests.ats.workflow.transition.TransitionManagerTest;
import org.junit.BeforeClass;
import org.junit.runner.RunWith;
import org.junit.runners.Suite;

/**
 * {@link AtsTest_AllAts_Suite} without {@code AtsTest_Ats_Suite}, for the quick development suite. Like the full
 * suite, it must run right after demo populate because the query tests rely on populate's search counts.
 *
 * @author David W. Miller
 */
@RunWith(Suite.class)
@Suite.SuiteClasses({
   AtsTest_Query_Suite.class,
   AtsApiServiceTest.class,
   TransitionManagerTest.class,
   AtsTest_Action_Suite.class,
   AtsRestCoverageTest.class})
public class AtsTest_QuickAts_Suite {

   @BeforeClass
   public static void setUp() throws Exception {
      AtsTest_AllAts_Suite.setUp();
   }

}
