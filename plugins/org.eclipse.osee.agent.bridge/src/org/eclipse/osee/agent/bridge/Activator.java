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

import org.osgi.framework.BundleActivator;
import org.osgi.framework.BundleContext;

/**
 * Stops the bridge server when the bundle stops. The server itself is started from {@link BridgeStartup} once the
 * workbench is up.
 */
public final class Activator implements BundleActivator {

   @Override
   public void start(BundleContext context) {
      // Started by BridgeStartup.
   }

   @Override
   public void stop(BundleContext context) {
      BridgeServer.stopInstance();
   }
}
