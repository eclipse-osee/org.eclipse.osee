/*********************************************************************
 * Copyright (c) 2025 Boeing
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

package org.eclipse.osee.framework.core.data;

import org.eclipse.osee.framework.core.enums.CoreArtifactTypes;
import org.eclipse.osee.framework.core.enums.CoreBranches;
import org.junit.Assert;
import org.junit.Test;

/**
 * @author Donald G. Dunne
 */
public class ArtifactTokenIsSameArtifactTest {

   private static ArtifactToken token(long id, BranchToken branch) {
      return ArtifactToken.valueOf(id, "art", branch, CoreArtifactTypes.Folder);
   }

   @Test
   public void testSameIdAndBranch() {
      Assert.assertTrue(token(5, CoreBranches.COMMON).isSameArtifact(token(5, CoreBranches.COMMON)));
   }

   @Test
   public void testSameIdDifferentRealBranches() {
      Assert.assertFalse(token(5, CoreBranches.COMMON).isSameArtifact(token(5, CoreBranches.SYSTEM_ROOT)));
   }

   @Test
   public void testSameIdEitherBranchSentinel() {
      ArtifactToken real = token(5, CoreBranches.COMMON);
      ArtifactToken sentinel = token(5, BranchToken.SENTINEL);
      Assert.assertTrue(real.isSameArtifact(sentinel));
      Assert.assertTrue(sentinel.isSameArtifact(real));
      Assert.assertTrue(sentinel.isSameArtifact(token(5, BranchToken.SENTINEL)));
   }

   @Test
   public void testDifferentIdSentinelBranch() {
      Assert.assertFalse(token(5, CoreBranches.COMMON).isSameArtifact(token(6, BranchToken.SENTINEL)));
   }

   @Test
   public void testNull() {
      Assert.assertFalse(token(5, CoreBranches.COMMON).isSameArtifact(null));
   }

   @Test
   public void testEqualsStaysStrictOnBranch() {
      Assert.assertNotEquals(token(5, CoreBranches.COMMON), token(5, BranchToken.SENTINEL));
   }
}
