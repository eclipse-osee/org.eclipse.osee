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
package org.eclipse.osee.orcs.rest.model;

import org.eclipse.osee.framework.core.enums.PermissionEnum;

/**
 * The server's enforced access decision for the current user on one branch, so clients do not re-derive it.
 */
public class BranchAccessInfo {

   private PermissionEnum permission = PermissionEnum.NONE;
   private boolean canWrite;
   private boolean canModifyAccess;

   public BranchAccessInfo() {
      // for jax-rs
   }

   public BranchAccessInfo(PermissionEnum permission, boolean canWrite, boolean canModifyAccess) {
      this.permission = permission;
      this.canWrite = canWrite;
      this.canModifyAccess = canModifyAccess;
   }

   public PermissionEnum getPermission() {
      return permission;
   }

   public void setPermission(PermissionEnum permission) {
      this.permission = permission;
   }

   public boolean isCanWrite() {
      return canWrite;
   }

   public void setCanWrite(boolean canWrite) {
      this.canWrite = canWrite;
   }

   public boolean isCanModifyAccess() {
      return canModifyAccess;
   }

   public void setCanModifyAccess(boolean canModifyAccess) {
      this.canModifyAccess = canModifyAccess;
   }
}
