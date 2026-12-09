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

package org.eclipse.osee.agent.bridge;

import org.eclipse.core.runtime.ILog;
import org.eclipse.core.runtime.Status;
import org.eclipse.ui.IStartup;

/**
 * Starts the bridge after the workbench is up. Set -Dosee.agent.bridge.disabled=true to turn it off.
 */
public final class BridgeStartup implements IStartup {

   @Override
   public void earlyStartup() {
      if (Boolean.getBoolean("osee.agent.bridge.disabled")) {
         return;
      }
      try {
         BridgeServer.startInstance();
      } catch (Exception ex) {
         ILog.of(BridgeStartup.class).log(
            Status.error("OSEE agent bridge failed to start: " + ex.getMessage(), ex));
      }
   }
}
