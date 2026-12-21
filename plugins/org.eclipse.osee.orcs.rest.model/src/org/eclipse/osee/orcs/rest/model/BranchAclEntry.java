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

public class BranchAclEntry {

   private String subjectId = "";
   private String subjectName = "";
   private PermissionEnum permission = PermissionEnum.NONE;

   public BranchAclEntry() {
      // for jax-rs
   }

   public BranchAclEntry(String subjectId, String subjectName, PermissionEnum permission) {
      this.subjectId = subjectId;
      this.subjectName = subjectName;
      this.permission = permission;
   }

   public String getSubjectId() {
      return subjectId;
   }

   public void setSubjectId(String subjectId) {
      this.subjectId = subjectId;
   }

   public String getSubjectName() {
      return subjectName;
   }

   public void setSubjectName(String subjectName) {
      this.subjectName = subjectName;
   }

   public PermissionEnum getPermission() {
      return permission;
   }

   public void setPermission(PermissionEnum permission) {
      this.permission = permission;
   }
}
