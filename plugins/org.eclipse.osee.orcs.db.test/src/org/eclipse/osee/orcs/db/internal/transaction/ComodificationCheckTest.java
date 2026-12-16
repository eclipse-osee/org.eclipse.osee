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

package org.eclipse.osee.orcs.db.internal.transaction;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import org.eclipse.osee.framework.core.data.GammaId;
import org.eclipse.osee.framework.core.data.TransactionId;
import org.eclipse.osee.framework.core.executor.HasCancellation;
import org.eclipse.osee.framework.jdk.core.type.OseeStateException;
import org.eclipse.osee.jdbc.JdbcClient;
import org.eclipse.osee.orcs.OrcsSession;
import org.eclipse.osee.orcs.core.ds.DataLoader;
import org.eclipse.osee.orcs.core.ds.DataLoaderFactory;
import org.eclipse.osee.orcs.core.ds.OrcsChangeSet;
import org.eclipse.osee.orcs.core.ds.OrcsVisitor;
import org.eclipse.osee.orcs.core.ds.TransactionData;
import org.eclipse.osee.orcs.search.ds.ArtifactData;
import org.eclipse.osee.orcs.search.ds.LoadDataHandler;
import org.eclipse.osee.orcs.search.ds.VersionData;
import org.junit.Assert;
import org.junit.Before;
import org.junit.Test;

/**
 * Test Case for {@link ComodificationCheck}
 *
 * @author Donald G. Dunne
 */
public class ComodificationCheckTest {

   private DataLoaderFactory dataLoaderFactory;
   private JdbcClient jdbcClient;
   private TransactionData txData;
   private ComodificationCheck check;
   private ArtifactData built;
   private ArtifactData loaded;

   @Before
   public void setUp() {
      dataLoaderFactory = mock(DataLoaderFactory.class);
      jdbcClient = mock(JdbcClient.class);
      txData = mock(TransactionData.class);
      check = new ComodificationCheck(dataLoaderFactory, jdbcClient);

      built = artifact(1000L, 11L, 21L);
      loaded = artifact(1000L, 12L, 22L);

      OrcsChangeSet changeSet = mock(OrcsChangeSet.class);
      when(txData.getChangeSet()).thenReturn(changeSet);
      doAnswer(invocation -> {
         ((OrcsVisitor) invocation.getArgument(0)).visit(built);
         return null;
      }).when(changeSet).accept(any(OrcsVisitor.class));

      DataLoader loader = mock(DataLoader.class);
      when(dataLoaderFactory.newDataLoaderFromIds(any(), any(), anyCollection())).thenReturn(loader);
      when(loader.withAttributeIds(any())).thenReturn(loader);
      when(loader.withRelationIds(any())).thenReturn(loader);
      doAnswer(invocation -> {
         ((LoadDataHandler) invocation.getArgument(1)).onData(loaded);
         return null;
      }).when(loader).load(any(HasCancellation.class), any(LoadDataHandler.class));
   }

   @Test
   public void testSameTransactionPasses() {
      loaded = artifact(1000L, 11L, 21L);
      check.process(mock(HasCancellation.class), mock(OrcsSession.class), txData);
   }

   @Test
   public void testComodificationMessageIncludesTransactionComments() {
      when(jdbcClient.fetch(anyString(), anyString(), any())).thenReturn("some tx comment");
      try {
         check.process(mock(HasCancellation.class), mock(OrcsSession.class), txData);
         Assert.fail("Expected comodification error");
      } catch (OseeStateException ex) {
         String msg = ex.getMessage();
         Assert.assertTrue(msg, msg.contains("Comodification error"));
         Assert.assertTrue(msg, msg.contains("In database: transaction [12] gamma [22] comment [some tx comment]"));
         Assert.assertTrue(msg, msg.contains("Built from: transaction [11] gamma [21] comment [some tx comment]"));
      }
   }

   @Test
   public void testCommentLookupFailureDoesNotMaskComodificationError() {
      when(jdbcClient.fetch(anyString(), anyString(), any())).thenThrow(new IllegalStateException("pool exhausted"));
      try {
         check.process(mock(HasCancellation.class), mock(OrcsSession.class), txData);
         Assert.fail("Expected comodification error");
      } catch (OseeStateException ex) {
         String msg = ex.getMessage();
         Assert.assertTrue(msg, msg.contains("Comodification error"));
         Assert.assertTrue(msg, msg.contains("unable to read comment: pool exhausted"));
      }
   }

   private static ArtifactData artifact(long id, long txId, long gammaId) {
      VersionData version = mock(VersionData.class);
      when(version.isInStorage()).thenReturn(true);
      when(version.getTransactionId()).thenReturn(TransactionId.valueOf(txId));
      when(version.getGammaId()).thenReturn(GammaId.valueOf(gammaId));
      ArtifactData data = mock(ArtifactData.class);
      when(data.getId()).thenReturn(id);
      when(data.getVersion()).thenReturn(version);
      return data;
   }
}
