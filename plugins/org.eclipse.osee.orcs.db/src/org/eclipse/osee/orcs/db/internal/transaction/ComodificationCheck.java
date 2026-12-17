/*********************************************************************
 * Copyright (c) 2012 Boeing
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

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import org.eclipse.osee.framework.core.data.ArtifactId;
import org.eclipse.osee.framework.core.data.AttributeId;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.data.GammaId;
import org.eclipse.osee.framework.core.data.RelationId;
import org.eclipse.osee.framework.core.data.TransactionId;
import org.eclipse.osee.framework.core.executor.HasCancellation;
import org.eclipse.osee.framework.jdk.core.type.Id;
import org.eclipse.osee.framework.jdk.core.type.OseeStateException;
import org.eclipse.osee.jdbc.JdbcClient;
import org.eclipse.osee.jdbc.SqlTable;
import org.eclipse.osee.orcs.OrcsSession;
import org.eclipse.osee.orcs.core.ds.BranchCategoryData;
import org.eclipse.osee.orcs.core.ds.DataLoader;
import org.eclipse.osee.orcs.core.ds.DataLoaderFactory;
import org.eclipse.osee.orcs.core.ds.LoadDataHandlerAdapter;
import org.eclipse.osee.orcs.core.ds.OrcsVisitor;
import org.eclipse.osee.orcs.core.ds.TransactionData;
import org.eclipse.osee.orcs.core.ds.TupleData;
import org.eclipse.osee.orcs.search.ds.ArtifactData;
import org.eclipse.osee.orcs.search.ds.AttributeData;
import org.eclipse.osee.orcs.search.ds.OrcsData;
import org.eclipse.osee.orcs.search.ds.RelationData;

/**
 * @author Roberto E. Escobar
 */
public class ComodificationCheck implements TransactionProcessor {

   private static final String SELECT_TX_COMMENT = "select osee_comment from osee_tx_details where transaction_id = ?";

   private final DataLoaderFactory dataLoader;
   private final JdbcClient jdbcClient;

   public ComodificationCheck(DataLoaderFactory dataLoader, JdbcClient jdbcClient) {
      this.dataLoader = dataLoader;
      this.jdbcClient = jdbcClient;
   }

   @Override
   public void process(HasCancellation cancellation, OrcsSession session, TransactionData txData) {
      OnLoadChecker checker = new OnLoadChecker();

      cancellation.checkForCancelled();
      txData.getChangeSet().accept(checker);

      if (!checker.getArtifactIds().isEmpty()) {
         DataLoader loader = dataLoader.newDataLoaderFromIds(session, txData.getBranch(), checker.getArtifactIds());
         loader.withAttributeIds(checker.getAttributeIds());
         loader.withRelationIds(checker.getRelationIds());

         loader.load(cancellation, checker);
      }
   }

   private final class OnLoadChecker extends LoadDataHandlerAdapter implements OrcsVisitor {

      private final Map<ArtifactId, ArtifactData> artifacts = new HashMap<>();
      private final Map<AttributeId, AttributeData<?>> attributes = new HashMap<>();
      private final Map<RelationId, RelationData> relations = new HashMap<>();
      private final Map<Id, TupleData> tuples = new HashMap<>();
      private final Map<Id, BranchCategoryData> categories = new HashMap<>();

      public Collection<ArtifactId> getArtifactIds() {
         return artifacts.keySet();
      }

      public Collection<AttributeId> getAttributeIds() {
         return attributes.keySet();
      }

      public Collection<RelationId> getRelationIds() {
         return relations.keySet();
      }

      private void checkCoModified(OrcsData<?> was, OrcsData<?> is) {
         if (was != null && is != null) {
            if (was.getVersion().getTransactionId().notEqual(is.getVersion().getTransactionId())) {
               // TX_TODO can collect and then error with all data that was co-modified but for now just exception on first error
               throw new OseeStateException(
                  "Comodification error: %s was modified by another transaction after being loaded.%n  In database: %s%n  Built from: %s",
                  describe(was), describeVersion(was), describeVersion(is));
            }
         }
      }

      private String describeVersion(OrcsData<?> data) {
         TransactionId txId = data.getVersion().getTransactionId();
         return String.format("transaction [%s] gamma [%s] comment [%s]", txId.getIdString(),
            data.getVersion().getGammaId().getIdString(), getTxComment(txId));
      }

      /**
       * Debug only; must never mask the comodification error, so any failure is reported in the text.
       */
      private String getTxComment(TransactionId txId) {
         try {
            return jdbcClient.fetch("not found", SELECT_TX_COMMENT, txId.getId());
         } catch (Exception ex) {
            return "unable to read comment: " + ex.getMessage();
         }
      }

      private String describe(OrcsData<?> data) {
         if (data instanceof AttributeData) {
            AttributeData<?> attr = (AttributeData<?>) data;
            return String.format("attribute [%s] type [%s] on artifact [%s]", attr.getIdString(), attr.getType(),
               attr.getArtifactId());
         }
         if (data instanceof RelationData) {
            RelationData rel = (RelationData) data;
            return String.format("relation [%s] type [%s] artifactA [%s] artifactB [%s]", rel.getIdString(),
               rel.getType(), rel.getArtifactIdA(), rel.getArtifactIdB());
         }
         if (data instanceof ArtifactData) {
            return String.format("artifact [%s]", ((ArtifactData) data).toStringWithId());
         }
         return String.valueOf(data);
      }

      @Override
      public void visit(ArtifactData data) {
         if (data.getVersion().isInStorage()) {
            artifacts.put(ArtifactId.valueOf(data.getId()), data);
         }
      }

      @Override
      public <T> void visit(AttributeData<T> data) {
         if (data.getVersion().isInStorage()) {
            attributes.put(AttributeId.valueOf(data.getId()), data);
         }
      }

      @Override
      public void visit(RelationData data) {
         if (data.getVersion().isInStorage()) {
            relations.put(RelationId.valueOf(data.getId()), data);
         }
      }

      @Override
      public void visit(TupleData data) {
         tuples.put(data.getLocalId(), data);
      }

      @Override
      public void onData(ArtifactData data) {
         ArtifactData modified = artifacts.get(ArtifactId.valueOf(data.getId()));
         checkCoModified(data, modified);
      }

      @Override
      public void onData(RelationData data) {
         RelationData modified = relations.get(RelationId.valueOf(data.getId()));
         checkCoModified(data, modified);
      }

      @Override
      public <T> void onData(AttributeData<T> data) {
         AttributeData<?> modified = attributes.get(AttributeId.valueOf(data.getId()));
         checkCoModified(data, modified);
      }

      @Override
      public void deleteTuple(BranchId branch, SqlTable tupleTable, GammaId gammaId) {
         // tuples do not support modification (only create and delete)
      }

      @Override
      public void visit(BranchCategoryData data) {
         categories.put(data.getBranchId(), data);
      }

      @Override
      public void deleteBranchCategory(BranchId branch, GammaId gammaId) {
         //
      }
   }
}