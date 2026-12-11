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

public class BranchAclSubject {

   private String id = "";
   private String name = "";
   private boolean group;

   public BranchAclSubject() {
      // for jax-rs
   }

   public BranchAclSubject(String id, String name, boolean group) {
      this.id = id;
      this.name = name;
      this.group = group;
   }

   public String getId() {
      return id;
   }

   public void setId(String id) {
      this.id = id;
   }

   public String getName() {
      return name;
   }

   public void setName(String name) {
      this.name = name;
   }

   public boolean isGroup() {
      return group;
   }

   public void setGroup(boolean group) {
      this.group = group;
   }
}
