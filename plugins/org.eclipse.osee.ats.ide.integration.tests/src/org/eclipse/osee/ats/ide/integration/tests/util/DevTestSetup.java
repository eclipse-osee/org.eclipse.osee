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

package org.eclipse.osee.ats.ide.integration.tests.util;

import org.eclipse.osee.ats.ide.integration.tests.AtsTest_AllAts_Suite;
import org.junit.Test;

/**
 * Runs in {@link DevTestSuiteRunner} between demo DB populate and the requested classes. Verifies init and populate
 * succeeded and applies the client settings {@code AtsTest_AllAts_Suite} uses, so a failed init stops here.
 *
 * @author David W. Miller
 */
public class DevTestSetup {

   @Test
   public void verifyDemoDbAndConfigureClient() throws Exception {
      AtsTest_AllAts_Suite.setUp();
   }

}
