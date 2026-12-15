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

import org.eclipse.osee.ats.ide.integration.tests.demo.dbinit.DemoDbInitTestSuite;
import org.eclipse.osee.ats.ide.integration.tests.demo.dbpopulate.DemoDbPopulateSuite;
import org.eclipse.osee.ats.ide.integration.tests.demo.postcheck.DemoDbInitPostTestSuite;
import org.eclipse.osee.ats.ide.integration.tests.demo.precheck.DemoDbInitPreTestSuite;
import org.eclipse.osee.ats.ide.integration.tests.framework.access.FrameworkAccess_Suite;
import org.eclipse.osee.ats.ide.integration.tests.framework.core.FrameworkCoreSuite;
import org.eclipse.osee.ats.ide.integration.tests.orcs.health.OrcsHealthTest;
import org.eclipse.osee.ats.ide.integration.tests.orcs.rest.OrcsRestTestSuite;
import org.eclipse.osee.ats.ide.integration.tests.orcs.services.OrcsServicesTests;
import org.eclipse.osee.ats.ide.integration.tests.server.DemoDbServerTestSuite;
import org.eclipse.osee.framework.jdk.core.util.OseeProperties;
import org.junit.BeforeClass;
import org.junit.runner.RunWith;
import org.junit.runners.Suite;

/**
 * Reduced development suite: demo DB init/populate, a reduced ATS suite, then framework and ORCS. Run
 * {@link AtsIdeIntegrationTestSuite} before merging.
 *
 * @author David W. Miller
 */
@RunWith(Suite.class)
@Suite.SuiteClasses({
   DemoDbInitPreTestSuite.class,
   DemoDbInitTestSuite.class,
   DemoDbPopulateSuite.class,
   DemoDbInitPostTestSuite.class,
   DemoDbServerTestSuite.class,
   // Must directly follow populate: the ATS query tests use search counts from populate.
   AtsTest_QuickAts_Suite.class,
   FrameworkAccess_Suite.class,
   FrameworkCoreSuite.class,
   OrcsRestTestSuite.class,
   OrcsServicesTests.class,
   OrcsHealthTest.class})
public class AtsIdeQuickTestSuite {

   @BeforeClass
   public static void setup() {
      OseeProperties.setIsInTest(true);
   }

}
