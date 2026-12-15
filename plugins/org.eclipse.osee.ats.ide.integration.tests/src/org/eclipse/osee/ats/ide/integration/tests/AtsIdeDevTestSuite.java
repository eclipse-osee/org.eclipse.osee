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

import org.eclipse.osee.ats.ide.integration.tests.util.DevTestSuiteRunner;
import org.eclipse.osee.framework.jdk.core.util.OseeProperties;
import org.junit.BeforeClass;
import org.junit.runner.RunWith;

/**
 * Runs the test classes named by -Dosee.dev.test.classes (see {@link DevTestSuiteRunner}). Used for quick
 * single-class runs during development through the AtsIde_Integration_TestSuite launch configuration.
 *
 * @author David W. Miller
 */
@RunWith(DevTestSuiteRunner.class)
public class AtsIdeDevTestSuite {

   @BeforeClass
   public static void setup() {
      OseeProperties.setIsInTest(true);
   }

}
