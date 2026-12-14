/*********************************************************************
 * Copyright (c) 2015 Boeing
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

package org.eclipse.osee.orcs.rest.internal;

import static org.eclipse.osee.framework.core.data.CoreActivityTypes.BRANCH_OPERATION;
import static org.eclipse.osee.framework.jdk.core.util.Compare.isDifferent;
import static org.eclipse.osee.orcs.rest.internal.OrcsRestUtil.asResponse;
import static org.eclipse.osee.orcs.rest.internal.OrcsRestUtil.asTransaction;
import static org.eclipse.osee.orcs.rest.internal.OrcsRestUtil.asTransactions;
import static org.eclipse.osee.orcs.rest.internal.OrcsRestUtil.executeCallable;
import com.google.common.collect.Lists;
import java.net.URI;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.stream.Collectors;
import javax.ws.rs.BadRequestException;
import javax.ws.rs.ForbiddenException;
import javax.ws.rs.NotFoundException;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.HttpHeaders;
import javax.ws.rs.core.Response;
import javax.ws.rs.core.Response.Status;
import javax.ws.rs.core.UriInfo;
import org.eclipse.osee.activity.api.ActivityLog;
import org.eclipse.osee.framework.core.access.AccessControlData;
import org.eclipse.osee.framework.core.access.IAccessControlService;
import org.eclipse.osee.framework.core.data.ArtifactId;
import org.eclipse.osee.framework.core.data.ArtifactReadable;
import org.eclipse.osee.framework.core.data.ArtifactToken;
import org.eclipse.osee.framework.core.data.ArtifactTypeToken;
import org.eclipse.osee.framework.core.data.AttributeReadable;
import org.eclipse.osee.framework.core.data.AttributeTypeToken;
import org.eclipse.osee.framework.core.data.Branch;
import org.eclipse.osee.framework.core.data.BranchCategoryToken;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.data.BranchQueryData;
import org.eclipse.osee.framework.core.data.BranchToken;
import org.eclipse.osee.framework.core.data.BranchUniqueArtifacts;
import org.eclipse.osee.framework.core.data.ConflictData;
import org.eclipse.osee.framework.core.data.ConflictUpdateData;
import org.eclipse.osee.framework.core.data.CoreActivityTypes;
import org.eclipse.osee.framework.core.data.JsonArtifact;
import org.eclipse.osee.framework.core.data.JsonAttribute;
import org.eclipse.osee.framework.core.data.JsonRelation;
import org.eclipse.osee.framework.core.data.JsonRelations;
import org.eclipse.osee.framework.core.data.MergeData;
import org.eclipse.osee.framework.core.data.RelationTypeToken;
import org.eclipse.osee.framework.core.data.TransactionId;
import org.eclipse.osee.framework.core.data.TransactionResult;
import org.eclipse.osee.framework.core.data.TransactionToken;
import org.eclipse.osee.framework.core.data.UpdateBranchData;
import org.eclipse.osee.framework.core.data.UpdateFromParentData;
import org.eclipse.osee.framework.core.data.ValidateCommitResult;
import org.eclipse.osee.framework.core.enums.BranchState;
import org.eclipse.osee.framework.core.enums.BranchType;
import org.eclipse.osee.framework.core.enums.CoreArtifactTypes;
import org.eclipse.osee.framework.core.enums.CoreAttributeTypes;
import org.eclipse.osee.framework.core.enums.CoreBranches;
import org.eclipse.osee.framework.core.enums.CoreUserGroups;
import org.eclipse.osee.framework.core.enums.PermissionEnum;
import org.eclipse.osee.framework.core.enums.QueryOption;
import org.eclipse.osee.framework.core.enums.TxCurrent;
import org.eclipse.osee.framework.core.event.OriginContext;
import org.eclipse.osee.framework.core.model.change.ChangeItem;
import org.eclipse.osee.framework.core.model.dto.ChangeReportRowDto;
import org.eclipse.osee.framework.core.sql.OseeSql;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.jdk.core.type.OseeArgumentException;
import org.eclipse.osee.framework.jdk.core.type.OseeCoreException;
import org.eclipse.osee.framework.jdk.core.type.Pair;
import org.eclipse.osee.framework.jdk.core.type.ResultSet;
import org.eclipse.osee.framework.jdk.core.util.Collections;
import org.eclipse.osee.framework.jdk.core.util.Compare;
import org.eclipse.osee.framework.jdk.core.util.Conditions;
import org.eclipse.osee.framework.jdk.core.util.Lib;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.framework.logging.OseeLevel;
import org.eclipse.osee.framework.logging.OseeLog;
import org.eclipse.osee.jaxrs.OseeWebApplicationException;
import org.eclipse.osee.jdbc.JdbcStatement;
import org.eclipse.osee.orcs.OrcsApi;
import org.eclipse.osee.orcs.OrcsBranch;
import org.eclipse.osee.orcs.data.CommitBranchUtil;
import org.eclipse.osee.orcs.data.CreateBranchData;
import org.eclipse.osee.orcs.data.TransactionReadable;
import org.eclipse.osee.orcs.rest.internal.branch.UpdateBranchOperation;
import org.eclipse.osee.orcs.rest.internal.ws.SseBroadcastService;
import org.eclipse.osee.orcs.rest.model.BranchAccessInfo;
import org.eclipse.osee.orcs.rest.model.BranchAclEntry;
import org.eclipse.osee.orcs.rest.model.BranchAclSubject;
import org.eclipse.osee.orcs.rest.model.BranchCommitOptions;
import org.eclipse.osee.orcs.rest.model.BranchEndpoint;
import org.eclipse.osee.orcs.rest.model.NewBranch;
import org.eclipse.osee.orcs.rest.model.NewTransaction;
import org.eclipse.osee.orcs.rest.model.Transaction;
import org.eclipse.osee.orcs.search.BranchQuery;
import org.eclipse.osee.orcs.search.QueryBuilder;
import org.eclipse.osee.orcs.search.QueryFactory;
import org.eclipse.osee.orcs.search.TransactionQuery;
import org.eclipse.osee.orcs.transaction.TransactionBuilder;
import org.eclipse.osee.orcs.transaction.TransactionFactory;

/**
 * @author Roberto E. Escobar
 */
public class BranchEndpointImpl implements BranchEndpoint {

   private final OrcsApi orcsApi;
   private final ActivityLog activityLog;
   private final OrcsBranch branchOps;
   private static final int ACL_SUBJECT_LIMIT = 50;
   private static final int ACL_USER_FILTER_MIN_LENGTH = 2;
   private static final String OTHER_EDIT_SQL =
      "select txs.mod_type, br.branch_id from osee_attribute att, osee_txs txs, osee_branch br where att.art_id = ? and att.gamma_id = txs.gamma_id and txs.branch_id = br.branch_id and txs.transaction_id <> br.baseline_transaction_id and txs.tx_current <> 0 and  br.branch_id <> ? and br.branch_type = ? and br.branch_state = ? AND NOT EXISTS (SELECT 1 FROM osee_txs txs1 WHERE txs1.branch_id = br.branch_id AND txs1.transaction_id = br.baseline_transaction_id AND txs1.gamma_id = txs.gamma_id AND txs1.mod_type = txs.mod_type)";

   @Context
   private UriInfo uriInfo;

   @Context
   private HttpHeaders httpHeaders;

   public BranchEndpointImpl(OrcsApi orcsApi, ActivityLog activityLog) {
      this.orcsApi = orcsApi;
      this.activityLog = activityLog;
      this.branchOps = orcsApi.getBranchOps();
   }

   /**
    * Returns the client-minted origin id bound for this request (from the {@code X-Origin-Id}
    * header via {@link OriginContext}), echoed on branch change broadcasts so the originating tab
    * recognizes and ignores its own event (client-side self-dedup). Null for non-web callers.
    */
   private String getOriginId() {
      return OriginContext.get();
   }

   public HttpHeaders getHeaders() {
      return httpHeaders;
   }

   public void setHeaders(HttpHeaders httpHeaders) {
      this.httpHeaders = httpHeaders;
   }

   public void setUriInfo(UriInfo uriInfo) {
      this.uriInfo = uriInfo;
   }

   public UriInfo getUriInfo() {
      return uriInfo;
   }

   private QueryFactory newQuery() {
      return orcsApi.getQueryFactory();
   }

   private BranchQuery newBranchQuery() {
      return newQuery().branchQuery();
   }

   private TransactionQuery newTxQuery() {
      return newQuery().transactionQuery();
   }

   private TransactionReadable getTxByBranchAndId(BranchId branch, TransactionId txId) {
      return newTxQuery().andBranch(branch).andTxId(txId).getResults().getExactlyOne();
   }

   private TransactionFactory newTxFactory() {
      return orcsApi.getTransactionFactory();
   }

   @Override
   public List<Branch> getBranches(BranchQueryData options) {
      ResultSet<Branch> results = searchBranches(options);
      return results.getList();
   }

   @Override
   public List<Branch> getBranches(String branchUuids, String branchTypes, String branchStates, boolean deleted,
      boolean archived, String nameEquals, String namePattern, Long childOf, Long ancestorOf,
      BranchCategoryToken category) {
      BranchQueryData options = new BranchQueryData();
      options.setBranchIds(Collections.fromString(branchUuids, ",", BranchId::valueOf));

      if (Strings.isValid(branchTypes)) {
         List<BranchType> branchTypeVals = new LinkedList<>();
         for (String branchType : branchTypes.split(",")) {
            branchTypeVals.add(BranchType.fromName(branchType.toUpperCase()));
         }
         options.setBranchTypes(branchTypeVals);
      }

      if (Strings.isValid(branchStates)) {
         List<BranchState> branchStateVals = new LinkedList<>();
         for (String branchState : branchStates.split(",")) {
            branchStateVals.add(BranchState.fromName(branchState.toUpperCase()));
         }
         options.setBranchStates(branchStateVals);
      }

      options.setIncludeDeleted(deleted);
      options.setIncludeArchived(archived);

      if (Strings.isValid(nameEquals)) {
         options.setNameEquals(nameEquals);
      }

      if (Strings.isValid(namePattern)) {
         options.setNamePattern(namePattern);
      }

      if (childOf != null) {
         options.setIsChildOf(childOf);
      }

      if (ancestorOf != null) {
         options.setIsAncestorOf(ancestorOf);
      }

      if (category != null) {
         options.setCategory(category);
      }
      return getBranches(options);
   }

   @Override
   public List<Branch> getBaselineBranches() {
      return newBranchQuery().includeArchived(false).includeDeleted(false).andIsOfType(
         BranchType.BASELINE).getResults().getList();
   }

   @Override
   public List<Branch> getWorkingBranches() {
      return newBranchQuery().includeArchived(false).includeDeleted(false).andIsOfType(
         BranchType.WORKING).getResults().getList();
   }

   @Override
   public List<Branch> getWorkingBranches(String value, List<String> artAttrPairs, BranchId mapBranchId) {
      BranchQuery query = newBranchQuery().includeArchived(false).includeDeleted(false).andIsOfType(BranchType.WORKING);
      if (!value.isEmpty() && !artAttrPairs.isEmpty() && mapBranchId.isValid()) {
         List<Pair<ArtifactTypeToken, AttributeTypeToken>> pairs =
            new ArrayList<Pair<ArtifactTypeToken, AttributeTypeToken>>();
         for (String artAttrType : artAttrPairs) {
            pairs.add(new Pair<ArtifactTypeToken, AttributeTypeToken>(
               ArtifactTypeToken.valueOf(artAttrType.substring(0, artAttrType.indexOf(","))),
               AttributeTypeToken.valueOf(artAttrType.substring(artAttrType.indexOf(",") + 1))));
         }
         query = query.mapAssocArtIdToRelatedAttributes(value, mapBranchId, pairs);
      }
      return query.getResults().getList();
   }

   @Override
   public Branch getBranchById(BranchId branch) {
      return newBranchQuery().andId(
         branch).includeArchived().includeDeleted().includeCategories().getResults().getExactlyOne();
   }

   @Override
   public List<Branch> getBranchesByCategory(BranchCategoryToken id) {
      if (newBranchQuery().andIsOfCategory(id) == null) {
         throw new OseeCoreException("Branch Query is of category returns null");
      }
      return newBranchQuery().andIsOfCategory(id).getResults().getList();
   }

   @Override
   public List<Branch> getBranchesByCategoryAndType(String type, BranchCategoryToken category) {
      return newBranchQuery().includeArchived(false).includeDeleted(false).andIsOfType(
         BranchType.fromName(type.toUpperCase())).andIsOfCategory(category).getResults().getList();
   }

   @Override
   public List<BranchCategoryToken> getBranchCategories(BranchId branch) {
      return newBranchQuery().getBranchCategories(branch);
   }

   @Override
   public XResultData setBranchCategory(BranchId branch, BranchCategoryToken category) {
      if (!getBranchCategories(branch).contains(category)) {
         return branchOps.setBranchCategory(branch, category);
      } else {
         XResultData result = new XResultData();
         result.setTitle("Setting branch category");
         result.error("Branch already has category: " + category.getName());
         return result;
      }
   }

   @Override
   public XResultData deleteBranchCategory(BranchId branch, BranchCategoryToken category) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      return branchOps.deleteBranchCategory(branch, category);
   }

   @Override
   public List<Transaction> getAllBranchTxs(BranchId branch) {
      return asTransactions(newTxQuery().andBranch(branch).getResults());
   }

   @Override
   public Transaction getBranchTx(BranchId branchUuid, TransactionId txId) {
      return asTransaction(getTxByBranchAndId(branchUuid, txId));
   }

   @Override
   public Transaction getBranchLatestTx(BranchId branch) {
      return asTransaction(newTxQuery().andIsHead(branch).getResults().getExactlyOne());
   }

   @Override
   public List<JsonArtifact> getArtifactDetailsByType(BranchId branchId, String artifactTypes) {
      return getArtifactDetailsByType(branchId, ArtifactId.SENTINEL, artifactTypes);
   }

   @Override
   public List<JsonArtifact> getArtifactDetailsByType(BranchId branchId, ArtifactId viewId, String artifactTypes) {
      List<JsonArtifact> arts = new ArrayList<JsonArtifact>();
      List<Long> typesLong = Collections.fromString(artifactTypes, ",", Long::valueOf);
      List<ArtifactTypeToken> types = new ArrayList<ArtifactTypeToken>();

      for (Long typeId : typesLong) {
         types.add(orcsApi.tokenService().getArtifactType(typeId));
      }

      List<ArtifactReadable> artifacts = null;
      if (viewId.isValid()) {
         artifacts = orcsApi.getQueryFactory().fromBranch(branchId, viewId).andIsOfType(types).getResults().getList();
      } else {
         artifacts = orcsApi.getQueryFactory().fromBranch(branchId).andIsOfType(types).getResults().getList();
      }
      for (ArtifactReadable art : artifacts) {
         JsonArtifact jArt = new JsonArtifact();
         jArt.setType(art.getArtifactType());
         jArt.setTypeName(art.getArtifactType().getName());
         jArt.setId(ArtifactId.create(art));
         jArt.setName(art.getName());
         List<JsonAttribute> attrList = new ArrayList<JsonAttribute>();
         List<? extends AttributeReadable<Object>> list = art.getAttributes().getList();
         for (AttributeReadable<?> attr : list) {
            JsonAttribute attrRep = new JsonAttribute();
            attrRep.setTypeId(attr.getAttributeType());
            attrRep.setTypeName(attr.getAttributeType().getName());
            if (attr.getAttributeType().getMediaType().startsWith("application")) {
               attrRep.setValue("<large>");
            } else {
               attrRep.setValue(attr.getDisplayableString());
            }
            attrList.add(attrRep);
         }
         jArt.setAttrs(attrList);
         arts.add(jArt);
      }
      return arts;
   }

   @Override
   public List<ChangeItem> compareBranches(BranchId branch, BranchId branch2) {
      TransactionToken sourceTx = newTxQuery().andIsHead(branch).getResults().getExactlyOne();
      TransactionToken destinationTx = newTxQuery().andIsHead(branch2).getResults().getExactlyOne();
      List<ChangeItem> data = branchOps.compareBranch(sourceTx, destinationTx);

      try {
         activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
            String.format("Branch Operation Compare Branches {sourceTx: %s, destTx: %s}", sourceTx.toString(),
               destinationTx.toString()));
      } catch (OseeCoreException ex) {
         OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
      }
      return data;
   }

   @Override
   public List<ChangeReportRowDto> getFilteredPaginatedChangeReport(BranchId branch1, BranchId branch2, String filter,
      long pageNum, long pageSize, String attributeType) {
      List<ChangeReportRowDto> all = getFilteredChanges(branch1, branch2, filter, attributeType);
      if (pageSize <= 0 || pageNum < 0) {
         return all;
      }
      // Compute the page bounds in long to avoid int overflow (pageNum * pageSize
      // can exceed Integer.MAX_VALUE), then clamp to the list size before casting.
      long startLong = pageNum * pageSize;
      if (startLong >= all.size()) {
         return java.util.Collections.emptyList();
      }
      int start = (int) startLong;
      int end = (int) Math.min(startLong + pageSize, all.size());
      return all.subList(start, end);
   }

   @Override
   public int getFilteredPaginatedChangeReportCount(BranchId branch1, BranchId branch2, String filter,
      String attributeType) {
      return getFilteredChanges(branch1, branch2, filter, attributeType).size();
   }

   private List<ChangeReportRowDto> getFilteredChanges(BranchId branch1, BranchId branch2, String filter,
      String attributeType) {
      TransactionToken sourceTx = newTxQuery().andIsHead(branch1).getResults().getExactlyOne();
      TransactionToken destinationTx = newTxQuery().andIsHead(branch2).getResults().getExactlyOne();
      List<ChangeReportRowDto> all = orcsApi.getTransactionFactory().getTxChangeReport(branch1, branch2, sourceTx,
         destinationTx);
      List<ChangeReportRowDto> filtered = all;
      if (attributeType != null && !attributeType.isEmpty()) {
         filtered = filtered.stream().filter(
            row -> row.getItemKindType().isAttributeChange() && row.getItemType().equalsIgnoreCase(
               attributeType)).collect(Collectors.toList());
      }
      if (filter != null && !filter.isEmpty()) {
         String lowerFilter = filter.toLowerCase();
         filtered = filtered.stream().filter(row -> {
            String description = deriveChangeDescription(row);
            return row.getNames().toLowerCase().contains(lowerFilter) || row.getIds().toLowerCase().contains(
               lowerFilter) || row.getChangeType().toLowerCase().contains(
                  lowerFilter) || row.getItemType().toLowerCase().contains(
                     lowerFilter) || row.getItemKind().toLowerCase().contains(
                        lowerFilter) || description.toLowerCase().contains(lowerFilter);
         }).collect(Collectors.toList());
      }
      return filtered;
   }

   private String deriveChangeDescription(ChangeReportRowDto row) {
      String type = row.getChangeType().toLowerCase();
      String itemType = row.getItemType();
      if (type.contains("deleted")) {
         return "Artifact Deleted";
      }
      if (type.equals("new")) {
         return itemType + " Added";
      }
      if (type.equals("modified")) {
         return itemType + " Modified";
      }
      if (type.equals("applicability")) {
         return "Applicability Changed";
      }
      return row.getChangeType();
   }

   @Override
   public List<ChangeReportRowDto> getBranchTxChangeReport(BranchId branch1, TransactionId tx1, TransactionId tx2) {
      return orcsApi.getTransactionFactory().getTxChangeReport(branch1, BranchId.SENTINEL, tx1, tx2);
   }

   @Override
   public BranchId createBranch(NewBranch data) {
      return createBranch(new CreateBranchData(), data);
   }

   @Override
   public BranchId createBranchWithId(BranchId branch, NewBranch data) {
      if (branch.isInvalid()) {
         throw new OseeWebApplicationException(Status.BAD_REQUEST, "branchUuid [%d] uuid must be > 0", branch);
      }

      CreateBranchData createData = new CreateBranchData(branch);
      return createBranch(createData, data);
   }

   @Override
   public XResultData createBranchValidation(NewBranch data) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      CreateBranchData branchData = new CreateBranchData();
      createBranchData(branchData, data);
      return branchOps.createBranchValidation(branchData);
   }

   @Override
   public UpdateBranchData updateBranch(BranchId branch, UpdateBranchData branchData) {
      UpdateBranchOperation op = new UpdateBranchOperation(branchData, orcsApi);
      return op.run();
   }

   @Override
   public UpdateBranchData updateBranchFromParent(BranchId branchId) {
      UpdateFromParentData updateData = CommitBranchUtil.getUpdateFromParentData(orcsApi, branchId);
      BranchState branchState = updateData.getSourceBranchState();
      TransactionId branchTx = updateData.getSourceBranchHeadTxNoCategory();
      TransactionId sourceBranchParentTx = updateData.getParentBranchTxId();
      BranchId parentBranchId = updateData.getParentBranchId();
      TransactionId parentBranchTx = updateData.getParentBranchHeadTx();

      UpdateBranchData branchData = new UpdateBranchData();
      branchData.setToName(String.format("%s - for update - %s",
         Strings.truncate(updateData.getSourceBranchName(), 100), Lib.getDateTimeString()));
      branchData.setToBranch(branchId);
      branchData.setFromBranch(parentBranchId);

      if (branchTx.isInvalid()) {
         branchData.getResults().errorf("Branch Tx is invalid for branch id %s", branchId);
      }
      if (parentBranchTx.isInvalid()) {
         branchData.getResults().errorf("Branch Tx is invalid for branch id %s", parentBranchId);
      }
      if (branchData.getResults().isErrors()) {
         return branchData;
      }

      if (sourceBranchParentTx.getId().equals(parentBranchTx.getId())) {
         branchData.getResults().addRaw("Branch is up to date");
         return branchData;
      }

      if (branchState.equals(BranchState.COMMITTED)) {
         branchData.getResults().error("Can not update. Branch has already been committed.");
         return branchData;
      }

      List<Pair<BranchId, BranchId>> mergeBranches = CommitBranchUtil.getMergeBranchesForSource(orcsApi, branchId);

      // If a merge branch exists for this branch and the branch is not currently being updated, the other
      // merge must be completed or abandoned before updating.
      if ((!branchState.equals(BranchState.REBASELINE_IN_PROGRESS) && mergeBranches.size() > 0) || (branchState.equals(
         BranchState.REBASELINE_IN_PROGRESS) && mergeBranches.size() > 1)) {
         branchData.getResults().error(
            "A merge is already in progress for this branch. That merge must be completed or abandoned before updating this branch.");
         return branchData;
      }

      // Check if update has already been started
      if (branchState.equals(BranchState.REBASELINE_IN_PROGRESS)) {
         // If a merge branch exists, get the branch being merged into. Since we already checked the number of merge branches
         // above, we can assume there is only one merge branch in the list.
         if (!mergeBranches.isEmpty()) {
            branchData.setMergeBranchId(mergeBranches.get(0).getFirst());
            branchData.setNewBranchId(mergeBranches.get(0).getSecond());

            // If there are still merge conflicts, return with the merge id and new branch id
            ValidateCommitResult validateResults = validateCommitBranch(branchId, branchData.getNewBranchId());
            if (validateResults.getConflictCount() > validateResults.getConflictsResolved()) {
               branchData.setNeedsMerge(true);
               return branchData;
            }

            // If all conflicts have been resolved, continue on to the commit.
         } else {
            // If the branch is being rebaselined and there is no merge branch, create a new working branch and continue
            branchData = updateBranch(parentBranchId, branchData);
         }
      } else {
         // Mark current working branch as REBASELINE_IN_PROGRESS
         try (Response res = setBranchState(branchId, BranchState.REBASELINE_IN_PROGRESS);) {
            // Empty block to close resource
         }

         // Create the new working branch
         branchData = updateBranch(parentBranchId, branchData);
      }

      // Check if the source branch has any changes. If not, set the new branch as the current working branch and delete the source branch.
      if (updateData.getSourceBranchBaselineTx().equals(branchTx)) {
         String originalBranchName = updateData.getSourceBranchName();
         try (
            Response res =
               associateBranchToArtifact(branchData.getNewBranchId(), updateData.getSourceBranchAssociatedArtifact());
            Response res2 = setBranchName(branchId, branchData.getToName());
            Response res3 = setBranchName(branchData.getNewBranchId(), originalBranchName);
            Response res4 = setBranchState(branchId, BranchState.DELETE_IN_PROGRESS);
            Response res5 = archiveBranch(branchId);
            Response res6 = setBranchState(branchId, BranchState.DELETED);

         ) {
            // Empty block to close resource
         }

         branchData.getResults().clear();
         branchData.getResults().addRaw(
            "Updated branch from " + BranchToken.getShortName(updateData.getParentBranchName()));

         broadcastRebaselined(branchId, branchData.getNewBranchId());
         return branchData;
      }

      // If there are conflicts, create a merge branch and return that to the client to perform the merge
      ValidateCommitResult validateResults = validateCommitBranch(branchId, branchData.getNewBranchId());
      if (validateResults.getConflictCount() > validateResults.getConflictsResolved()) {
         NewBranch mergeBranchData = new NewBranch();
         mergeBranchData.setBranchName(
            "Merge " + updateData.getSourceBranchName() + " <=> " + updateData.getParentBranchName());
         mergeBranchData.setParentBranchId(branchId);
         mergeBranchData.setAssociatedArtifact(updateData.getSourceBranchAssociatedArtifact());
         mergeBranchData.setBranchType(BranchType.MERGE);
         mergeBranchData.setSourceTransactionId(TransactionToken.SENTINEL);
         mergeBranchData.setMergeBaselineTransaction(
            TransactionToken.valueOf(updateData.getSourceBranchBaselineTx(), branchId));
         mergeBranchData.setMergeDestinationBranchId(branchData.getNewBranchId());
         mergeBranchData.setCreationComment("Creating merge branch");
         mergeBranchData.setMergeAddressingQueryId(0L);
         mergeBranchData.setTxCopyBranchType(false);
         BranchId mergeBranchId = createBranch(mergeBranchData);

         branchData.setNeedsMerge(true);
         branchData.setMergeBranchId(mergeBranchId);
         getConflicts(branchId, branchData.getNewBranchId(), true); // Load conflicts
         return branchData;
      }

      // If there are no conflicts, continue with the commit
      BranchCommitOptions options = new BranchCommitOptions();
      orcsApi.userService().getUser();
      options.setCommitter(orcsApi.userService().getUser());
      options.setArchive(true);
      commitBranch(branchId, branchData.getNewBranchId(), options);

      String originalBranchName = updateData.getSourceBranchName();
      try (Response res = setBranchName(branchId, branchData.getToName());
         Response res2 = setBranchName(branchData.getNewBranchId(), originalBranchName);
         Response res3 =
            associateBranchToArtifact(branchData.getNewBranchId(), updateData.getSourceBranchAssociatedArtifact());
         Response res4 = setBranchState(branchId, BranchState.REBASELINED);) {
         //Empty block to close resources
      }

      branchData.getResults().clear();
      branchData.getResults().addRaw(
         "Updated branch from " + BranchToken.getShortName(updateData.getParentBranchName()));

      broadcastRebaselined(branchId, branchData.getNewBranchId());
      return branchData;
   }

   /**
    * Broadcasts a {@code rebaselined} SSE event for an update-from-parent swap: the working branch
    * moved from {@code oldBranchId} (now deleted/rebaselined) to {@code newBranchId}. No-op if the
    * new branch id is missing/invalid.
    */
   private void broadcastRebaselined(BranchId oldBranchId, BranchId newBranchId) {
      if (newBranchId == null || newBranchId.isInvalid()) {
         return;
      }
      String userId = orcsApi.userService().getUser().getIdString();
      SseBroadcastService.broadcastBranchRebaselined(oldBranchId.getIdString(), newBranchId.getIdString(), userId,
         getOriginId());
   }

   private BranchId createBranch(CreateBranchData createData, NewBranch data) {
      createBranchData(createData, data);

      Branch result = branchOps.createBranch(createData);

      try {
         activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
            String.format("Branch Operation Create Branch {branchId: %s, branchName: %s}", createData.getBranch(),
               data.getBranchName()));
      } catch (OseeCoreException ex) {
         OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
      }

      // SSE 'created' is broadcast by the ORCS branch layer (OrcsBranchImpl.createBranch) via
      // BranchChangeTopic, so every create path (REST, ATS, internal) notifies uniformly -- no
      // per-endpoint broadcast here.

      return result;
   }

   private void createBranchData(CreateBranchData createData, NewBranch data) {
      createData.setName(data.getBranchName());
      createData.setBranchType(data.getBranchType());
      createData.setCreationComment(data.getCreationComment());

      createData.setAssociatedArtifact(data.getAssociatedArtifact());

      createData.setFromTransaction(data.getSourceTransaction());
      createData.setParentBranch(data.getParentBranch());
      createData.setCategories(orcsApi.getQueryFactory().branchQuery().getBranchCategories(data.getParentBranch()));
      createData.setMergeDestinationBranchId(data.getMergeDestinationBranchId());
      createData.setMergeBaselineTransaction(data.getMergeBaselineTransaction());
      createData.setMergeAddressingQueryId(data.getMergeAddressingQueryId());

      createData.setTxCopyBranchType(data.isTxCopyBranchType());
      createData.setAsUser(data.getAsUser());
   }

   @Override
   public TransactionResult commitBranch(BranchId branch, BranchId destinationBranch, BranchCommitOptions options) {
      Branch srcBranch = getBranchById(branch);
      Branch destBranch = getBranchById(destinationBranch);
      TransactionResult tr = new TransactionResult();
      tr.getResults().logf("Commiting Branch\n");
      tr.getResults().logf("Source Branch [%s]\n", branch);
      tr.getResults().logf("Destination Branch [%s]\n", destBranch);
      tr.getResults().logf("Options [%s]\n\n", options);

      Callable<TransactionToken> op = branchOps.commitBranch(options.getCommitter(), srcBranch, destBranch);
      try {
         TransactionToken tx = executeCallable(op);
         tr.setTx(tx);
      } catch (Exception ex) {
         tr.getResults().errorf("Exception commiting branch [%s]", Lib.exceptionToString(ex));
         return tr;
      }

      if (options.isArchive()) {
         branchOps.archiveBranch(srcBranch);
      }

      try {
         activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
            String.format("Branch Operation Commit Branch {branchId: %s srcBranch: %s destBranch: %s}", branch,
               srcBranch, destBranch));
      } catch (OseeCoreException ex) {
         tr.getResults().errorf("Exception logging activity [%s]", Lib.exceptionToString(ex));
         return tr;
      }

      // SSE 'committed' (source + destination) and 'archived' (on archive-on-commit) are broadcast
      // by the ORCS branch layer via BranchChangeTopic, so ATS-initiated commits (which bypass this
      // endpoint) notify too -- no per-endpoint broadcast here.

      return tr;
   }

   @Override
   public ValidateCommitResult validateCommitBranch(BranchId branch, BranchId destinationBranch) {
      return CommitBranchUtil.validateCommitBranch(orcsApi, branch, destinationBranch);
   }

   @Override
   public Response archiveBranch(BranchId branchId) {
      Branch branch = getBranchById(branchId);
      boolean modified = false;
      if (!branch.isArchived()) {
         try {
            branchOps.archiveBranch(branch);
         } catch (Exception ex) {
            orcsApi.getActivityLog().createThrowableEntry(CoreActivityTypes.BRANCH_OPERATION, ex,
               "Archive of branch " + branchId.getIdString());
            return asResponse(modified);
         }
         modified = true;
         try {
            activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
               String.format("Branch Operation Archive Branch {branchId: %s}", branchId));
         } catch (OseeCoreException ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
         // SSE 'archived' broadcast by OrcsBranchImpl.archiveBranch via BranchChangeTopic.
      }
      return asResponse(modified);
   }

   @Override
   public BranchId getMergeBranchId(BranchId branch, BranchId destinationBranch) {
      return CommitBranchUtil.getMergeBranchId(orcsApi, branch, destinationBranch);
   }

   @Override
   public List<MergeData> getMergeData(BranchId mergeBranch) {
      return CommitBranchUtil.getMergeData(mergeBranch, orcsApi.getJdbcService().getClient(), orcsApi.tokenService());
   }

   @Override
   public List<ConflictData> getConflicts(BranchId branch, BranchId destinationBranch, boolean load) {
      Branch sourceBranch =
         orcsApi.getQueryFactory().branchQuery().andId(branch).getResults().getAtMostOneOrDefault(Branch.SENTINEL);
      Branch destBranch =
         orcsApi.getQueryFactory().branchQuery().andId(destinationBranch).getResults().getAtMostOneOrDefault(
            Branch.SENTINEL);
      List<ConflictData> conflicts = new ArrayList<>();
      if (sourceBranch.isValid() && destBranch.isValid()) {
         conflicts = CommitBranchUtil.populateMergeConflictData(branch, destinationBranch, sourceBranch.getBaselineTx(),
            orcsApi.getJdbcService().getClient(), orcsApi.tokenService());
      }
      if (load) {
         CommitBranchUtil.loadConflicts(branch, destinationBranch, conflicts, orcsApi.getJdbcService().getClient());
      }
      return conflicts;
   };

   @Override
   public int updateConflictStatus(BranchId branch, BranchId destinationBranch, List<ConflictUpdateData> updates) {
      return CommitBranchUtil.updateConflictStatus(updates, orcsApi.getJdbcService().getClient());
   };

   @Override
   public Response unarchiveBranch(BranchId branchId) {

      Branch branch = getBranchById(branchId);

      boolean modified = false;
      if (branch.isArchived()) {
         try {
            branchOps.unarchiveBranch(branch);
         } catch (Exception ex) {
            orcsApi.getActivityLog().createThrowableEntry(CoreActivityTypes.BRANCH_OPERATION, ex,
               "Unarchive of branch " + branchId.getIdString());
            return asResponse(modified);
         }
         modified = true;
         try {
            activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
               String.format("Branch Operation Unarchive Branch {branchId: %s}", branchId));
         } catch (OseeCoreException ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
         // SSE 'unarchived' broadcast by OrcsBranchImpl.unarchiveBranch via BranchChangeTopic.
      }
      return asResponse(modified);
   }

   @Override
   public Response writeTx(BranchId branch, NewTransaction data) {
      String comment = data.getComment();

      TransactionFactory txFactory = newTxFactory();
      TransactionBuilder txBuilder = txFactory.createTransaction(branch, null, comment);

      //TODO: Integrate data with TxBuilder

      TransactionToken txId = txBuilder.commit();
      TransactionReadable tx = orcsApi.getQueryFactory().transactionQuery().andTxId(txId).getResults().getExactlyOne();

      if (tx.isValid()) {
         URI location = uriInfo.getRequestUriBuilder().path("{tx-id}").build(tx);
         return Response.created(location).entity(asTransaction(tx)).build();
      } else {
         throw new OseeArgumentException("No Data Modified");
      }
   }

   @Override
   public Response setBranchName(BranchId branchId, String newName) {
      Branch branch = getBranchById(branchId);
      boolean modified = false;
      if (isDifferent(branch.getName(), newName)) {
         branchOps.changeBranchName(branch, newName);
         modified = true;
         try {
            activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
               String.format("Branch Operation Set Branch Name {branchId: %s prevName: %s newName: %s}", branchId,
                  branch.getName(), newName));
         } catch (OseeCoreException ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
         // SSE 'renamed' broadcast by OrcsBranchImpl.changeBranchName via BranchChangeTopic.
      }
      return asResponse(modified);
   }

   @Override
   public Response setBranchType(BranchId branchId, BranchType newType) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      Branch branch = getBranchById(branchId);
      boolean modified = false;
      if (isDifferent(branch.getBranchType(), newType)) {
         try {
            activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
               String.format("Branch Operation Set Branch Type {branchUUID: %s prevType: %s newType: %s}", branchId,
                  branch.getBranchType(), newType));
         } catch (OseeCoreException ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
         branchOps.changeBranchType(branch, newType);
         modified = true;
         // SSE 'type_changed' broadcast by OrcsBranchImpl.changeBranchType via BranchChangeTopic.
      }
      return asResponse(modified);
   }

   @Override
   public Response setBranchState(BranchId branchId, BranchState newState) {
      // SSE 'deleted'/'state_changed' broadcast by OrcsBranchImpl.setBranchState via BranchChangeTopic.
      boolean modified = branchOps.setBranchState(branchId, newState);
      return asResponse(modified);
   }

   @Override
   public PermissionEnum getBranchPermission(BranchId branch) {
      // check to see if the user is valid
      ArtifactToken user = orcsApi.getAccessControlService().getUser();
      if (user.isInvalid()) {
         return PermissionEnum.DENY;
      }
      return branchOps.getBranchPermission(user, branch);
   }

   @Override
   public void setBranchPermission(ArtifactId subject, BranchId branch, PermissionEnum permission) {
      // Legacy IDE path: keeps the IDE's rule (Osee Access Admin, or full access on a branch with entries).
      Branch branchToken = requireNotCommon(branch);
      IAccessControlService accessService = orcsApi.getAccessControlService();
      XResultData rd = accessService.isModifyAccessEnabled(accessService.getUser(), branchToken, new XResultData());
      if (rd.isErrors()) {
         throw new ForbiddenException(rd.toString());
      }
      branchOps.setBranchPermission(getAclSubject(subject), branchToken, permission);
   }

   @Override
   public BranchAccessInfo getEffectiveBranchAccess(BranchId branch) {
      IAccessControlService accessService = orcsApi.getAccessControlService();
      Branch branchToken = getBranchById(branch);
      boolean canModifyAccess = accessService.isOseeAdmin() && CoreBranches.COMMON.notEqual(branchToken);
      // Web-only baseline default; see docs/ai/orcs/branch-access-enforcement.md.
      if (isUnrestrictedBaseline(branchToken, accessService)) {
         return new BranchAccessInfo(PermissionEnum.READ, false, canModifyAccess);
      }
      PermissionEnum permission = accessService.getPermission(branchToken);
      boolean canWrite =
         accessService.hasBranchPermission(branchToken, PermissionEnum.WRITE, new XResultData()).isSuccess();
      return new BranchAccessInfo(permission, canWrite, canModifyAccess);
   }

   private static boolean isUnrestrictedBaseline(Branch branch, IAccessControlService accessService) {
      return branch.getBranchType().isBaselineBranch() && CoreBranches.COMMON.notEqual(branch)
         && accessService.getAccessControlList(branch).isEmpty();
   }

   @Override
   public List<BranchAclEntry> getBranchAcl(BranchId branch) {
      requireOseeAdmin();
      List<BranchAclEntry> entries = new ArrayList<>();
      for (AccessControlData data : orcsApi.getAccessControlService().getAccessControlList(getBranchById(branch))) {
         entries.add(
            new BranchAclEntry(data.getSubject().getIdString(), data.getSubject().getName(), data.getPermission()));
      }
      return entries;
   }

   @Override
   public void setBranchAcl(BranchId branch, ArtifactId subjectId, PermissionEnum permission) {
      Branch branchToken = requireModifyAccess(branch);
      orcsApi.getAccessControlService().setPermission(getAclSubject(subjectId), branchToken, permission);
   }

   /** Idempotent: removing an entry that is already gone succeeds. */
   @Override
   public void removeBranchAcl(BranchId branch, ArtifactId subjectId) {
      Branch branchToken = requireModifyAccess(branch);
      IAccessControlService accessService = orcsApi.getAccessControlService();
      for (AccessControlData data : accessService.getAccessControlList(branchToken)) {
         if (data.getSubject().getId().equals(subjectId.getId())) {
            accessService.removeAccessControlDataIf(true, data);
            return;
         }
      }
   }

   @Override
   public List<BranchAclSubject> searchBranchAclSubjects(String filter) {
      requireOseeAdmin();
      List<BranchAclSubject> subjects = new ArrayList<>(findAclSubjects(CoreArtifactTypes.UserGroup, filter));
      // Users are numerous, so they are only searched once the filter is specific enough.
      if (Strings.isValid(filter) && filter.trim().length() >= ACL_USER_FILTER_MIN_LENGTH) {
         subjects.addAll(findAclSubjects(CoreArtifactTypes.User, filter));
      }
      return subjects;
   }

   private List<BranchAclSubject> findAclSubjects(ArtifactTypeToken subjectType, String filter) {
      QueryBuilder query = orcsApi.getQueryFactory().fromBranch(CoreBranches.COMMON).andIsOfType(subjectType);
      if (Strings.isValid(filter)) {
         query = query.and(CoreAttributeTypes.Name, filter.trim(), QueryOption.CONTAINS_MATCH_OPTIONS);
      }
      boolean group = CoreArtifactTypes.UserGroup.equals(subjectType);
      return query.isOnPage(1, ACL_SUBJECT_LIMIT).asArtifactTokens().stream().map(
         subject -> new BranchAclSubject(subject.getIdString(), subject.getName(), group)).collect(
            Collectors.toList());
   }

   private Branch requireModifyAccess(BranchId branchId) {
      Branch branch = requireNotCommon(branchId);
      requireOseeAdmin();
      return branch;
   }

   private Branch requireNotCommon(BranchId branchId) {
      Branch branch = getBranchById(branchId);
      if (CoreBranches.COMMON.equals(branch)) {
         throw new BadRequestException("Access can not be set on the Common branch.");
      }
      return branch;
   }

   private void requireOseeAdmin() {
      if (!orcsApi.getAccessControlService().isOseeAdmin()) {
         throw new ForbiddenException("Viewing or changing branch access requires the Osee Admin role.");
      }
   }

   private ArtifactToken getAclSubject(ArtifactId subjectId) {
      ArtifactToken subject =
         orcsApi.getQueryFactory().fromBranch(CoreBranches.COMMON).andId(subjectId).asArtifactTokenOrSentinel();
      if (subject.isInvalid()) {
         throw new NotFoundException(String.format("Subject %s not found", subjectId.getIdString()));
      }
      ArtifactTypeToken type = subject.getArtifactType();
      if (!type.inheritsFrom(CoreArtifactTypes.User) && !type.inheritsFrom(CoreArtifactTypes.UserGroup)) {
         throw new BadRequestException(String.format("Subject %s must be a user or user group", subject.getName()));
      }
      return subject;
   }

   @Override
   public Response associateBranchToArtifact(BranchId branchId, ArtifactId artifact) {
      Branch branch = getBranchById(branchId);
      boolean modified = false;
      if (isDifferent(branch.getAssociatedArtifact(), artifact)) {
         try {
            activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
               String.format("Branch Operation Associate Branch to Artifact {branchId: %s prevArt: %s newArt: %s}",
                  branchId, branch.getAssociatedArtifact(), artifact));
         } catch (OseeCoreException ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
         branchOps.associateBranchToArtifact(branch, artifact);
         modified = true;
      }
      return asResponse(modified);
   }

   @Override
   public Response setTxComment(BranchId branch, TransactionId txId, String comment) {
      TransactionReadable tx = getTxByBranchAndId(branch, txId);
      boolean modified = false;
      if (Compare.isDifferent(tx.getComment(), comment)) {
         try {
            activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
               String.format("Branch Operation Set Tx Comment {branchId: %s prevComment: %s newComment: %s}", branch,
                  tx.getComment(), comment));
         } catch (OseeCoreException ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
         TransactionFactory txFactory = newTxFactory();
         txFactory.setTransactionComment(tx, comment);
         modified = true;
      }
      return asResponse(modified);
   }

   @Override
   public Response purgeBranch(BranchId branchId, boolean recurse, boolean coldStorage) {
      orcsApi.userService().requireRole(CoreUserGroups.AccountAdmin);
      boolean modified = false;

      String SELECT_IMPACTED_GAMMAS_ON_BRANCH_AFTER_BASELINE_TX =
         "select gamma_id from osee_txs where branch_id = ? and transaction_id > ? union select gamma_id from osee_txs_archived where branch_id = ? and transaction_id > ?";

      List<Long> impactedGammaIds = new ArrayList<>();
      List<Long> unusedGammas = new ArrayList<>();

      Branch branch = getBranchById(branchId);
      if (branch != null) {
         // Export to cold storage before purging if requested
         if (coldStorage) {
            TxsColdStorage cold = new TxsColdStorage(orcsApi.getJdbcService().getClient(), orcsApi);
            XResultData archiveResult = cold.archiveSingleBranch(branchId);
            if (archiveResult.isErrors()) {
               return Response.serverError().entity(archiveResult).build();
            }
         }

         orcsApi.getJdbcService().getClient().runQuery(stmt -> impactedGammaIds.add(stmt.getLong("gamma_id")),
            SELECT_IMPACTED_GAMMAS_ON_BRANCH_AFTER_BASELINE_TX, branchId, branch.getBaselineTx(), branchId,
            branch.getBaselineTx());

         Callable<?> op = branchOps.purgeBranch(branch, recurse);
         executeCallable(op);
         modified = true;
      }
      if (modified) {
         try {
            for (Long gamma : impactedGammaIds) {
               orcsApi.getJdbcService().getClient().runQuery(stmt -> unusedGammas.add(stmt.getLong("gamma_id")),
                  OseeSql.UNUSED_IMPACTED_GAMMAS_AFTER_PURGE.getSql(), gamma, gamma, gamma, 0);
            }
            orcsApi.getTransactionFactory().purgeUnusedBackingDataAndTransactions(unusedGammas);
         } catch (Exception ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
         activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
            String.format("Branch Operation Purge Branch {branchId: %s}", branchId));
         // SSE 'purged' broadcast by OrcsBranchImpl.purgeBranch via BranchChangeTopic.
      }
      return asResponse(modified);
   }

   @Override
   public Response purgeDeletedBranches(int expireTimeInDays, int branchCount) {
      List<BranchId> branchesPurged = new ArrayList<>();
      String DELETED_BRANCHES_OLDER_THAN = "select branch_id from " + //
         "(select row_number() over (order by max_time) rn, branch_id from " + //
         "  (select b.branch_name, tx.branch_id, max(tx.time) max_time from osee_branch b, osee_tx_details tx " + //
         "   where branch_state = " + BranchState.DELETED.getIdIntValue() + //
         " and b.branch_id = tx.branch_id and tx.time < %s and archived = 1 and " + //
         " branch_type = " + BranchType.WORKING.getIdIntValue() + //
         " and not exists (select null from osee_branch b2 where b2.parent_transaction_id in " + //
         " (select transaction_id from osee_tx_details txd2 where txd2.branch_id = b.branch_id)" + //
         "  union select null from osee_branch b2 where b2.parent_branch_id = b.branch_id) " + //
         "   group by b.branch_name, tx.branch_id" + "  ) t1 " + ") t2 " + "where rn < " + branchCount;

      Set<BranchId> setOfBranchIds = new HashSet<>();
      String query = String.format(DELETED_BRANCHES_OLDER_THAN,
         orcsApi.getJdbcService().getClient().getDbType().getExpireDateDays(expireTimeInDays));
      orcsApi.getJdbcService().getClient().runQuery(chStmt -> setOfBranchIds.add(getBranchId(chStmt)), query);

      for (BranchId branchId : setOfBranchIds.stream().collect(Collectors.toList())) {
         try (Response purgeResponse = purgeBranch(branchId, false, false);) {
            if (!(purgeResponse.getStatusInfo().getStatusCode() == Status.OK.getStatusCode())) {
               throw new OseeCoreException("Error purging deleted branch id: " + branchId);
            } else {
               branchesPurged.add(branchId);
            }
         }
      }
      return Response.status(Status.OK.getStatusCode(), "Purged: " + branchesPurged.toString()).build();
   }

   @Override
   public Response purgeWorkingBranchesOfClosedPrograms(int branchCount, int archived) {
      List<BranchId> branchesPurged = new ArrayList<>();
      String query = "with closedTDRs as ( " + //
         "select attrTDR.value art_id \n" + // team def ref art id
         "from osee_txs txs, osee_artifact art, osee_txs attrTxs, osee_attribute attr, osee_txs tdrTxs, osee_attribute attrTDR  \n" + //
         "where txs.branch_id = " + CoreBranches.COMMON.getIdString() + " and txs.tx_current = " + TxCurrent.CURRENT + " and txs.gamma_id = art.gamma_id and \n" + //
         "art.art_type_id in ( 52374361342017540, 204509162766378, 69569007414349727, 204509162766340, 402565)  \n" + // program types
         "and attrTxs.branch_id = " + CoreBranches.COMMON.getIdString() + " and attrTxs. tx_current = " + TxCurrent.CURRENT + " and attrTxs.gamma_id = attr.gamma_id and attr.art_id = art.art_id and attr.attr_type_id = 1152921504606847452  \n" + // ats closure state
         "and attr.value = 'Closed' " + //
         "and tdrTxs.branch_id = " + CoreBranches.COMMON.getIdString() + " and tdrTxs. tx_current = " + TxCurrent.CURRENT + " and tdrTxs.gamma_id = attrTDR. gamma_id and attrTDR.art_id = art. art_id and attrTDR.attr_type_id = 4730961339090285773),  \n" + // ats team def reference
         "closedTeams as (select art.art_id  \n" + //
         "from osee_txs txs, osee_artifact art, closedTDRs tdr  \n" + //
         "where txs.branch_id = " + CoreBranches.COMMON.getIdString() + " and txs.gamma_id = art.gamma_id  \n" + //
         "and art.art_id = " + orcsApi.getJdbcService().getClient().getDbType().getPostgresCastStart() + " tdr.art_id " + orcsApi.getJdbcService().getClient().getDbType().getPostgresCastBigIntEnd() + "),  \n" + //
         "closed_parent_branches as (  \n" + //
         "select distinct attr.value closed_branch_id \n" + //
         "from osee_txs relTxs, osee_relation_link rel , osee_txs vTxs, osee_attribute attr, closedTeams ct \n" + //
         "where relTxs.branch_id = " + CoreBranches.COMMON.getIdString() + " and relTxs.tx_current = " + TxCurrent.CURRENT + " and relTxs.gamma_id = rel.gamma_id and rel_link_type_id = 2305843009213694320 and a_art_id = ct.art_id \n" + // ats team to version
         "and vTxs.branch_id = " + CoreBranches.COMMON.getIdString() + " and vTxs.tx_current = " + TxCurrent.CURRENT + " and vTxs.gamma_id = attr.gamma_id and attr.art_id = b_art_id and attr.attr_type_id = 1152932018686787753) \n" + // ats baseline branch id for version
         "select branch_id from (select wb.branch_id, row_number() over (order by wb.branch_id) rn \n" + //working branches of closed bl branches
         "from osee_branch wb, osee_branch b, closed_parent_branches cpb \n" + //
         "where b.branch_id = " + orcsApi.getJdbcService().getClient().getDbType().getPostgresCastStart() + " cpb.closed_branch_id " + orcsApi.getJdbcService().getClient().getDbType().getPostgresCastBigIntEnd() + " and wb.parent_branch_id = b.branch_id and wb.archived = " + archived + " \n" + //
         "and wb.branch_type = " + BranchType.WORKING.getIdString() + " and not exists \n" + //
         "(select null from osee_branch b2 where b2.parent_transaction_id in (select transaction_id from osee_tx_details txd2 where txd2.branch_id = wb.branch_id) \n" + //
         "union select null from osee_branch b2 where b2.parent_branch_id = wb.branch_id)) t2 \n" + //working branch isn't a parent
         " where rn < " + branchCount;
      Set<BranchId> setOfBranchIds = new HashSet<>();
      orcsApi.getJdbcService().getClient().runQuery(chStmt -> setOfBranchIds.add(getBranchId(chStmt)), query);

      for (BranchId branchId : setOfBranchIds.stream().collect(Collectors.toList())) {
         try (Response purgeResponse = purgeBranch(branchId, false, false);) {
            if (!(purgeResponse.getStatusInfo().getStatusCode() == Status.OK.getStatusCode())) {
               throw new OseeCoreException("Error purging deleted branch id: " + branchId);
            } else {
               branchesPurged.add(branchId);
            }
         }
      }
      return Response.status(Status.OK.getStatusCode(), "Purged: " + branchesPurged.toString()).build();
   }

   @Override
   public Response unCommitBranch(BranchId branch, BranchId destinationBranch) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      throw new UnsupportedOperationException("Not yet implemented");
   }

   @Override
   public Response unassociateBranch(BranchId branchId) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      Branch branch = getBranchById(branchId);
      boolean modified = false;
      if (branch.getAssociatedArtifact().isValid()) {
         branchOps.unassociateBranch(branch);
         modified = true;
         try {
            activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
               String.format("Branch Operation Unassociate Branch {branchId: %s}", branchId));
         } catch (OseeCoreException ex) {
            OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
         }
      }
      return asResponse(modified);
   }

   @Override
   public Response purgeTxs(BranchId branch, String txIds) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);

      boolean modified = false;
      List<TransactionId> txsToDelete = Collections.fromString(txIds, TransactionId::valueOf);
      if (!txsToDelete.isEmpty()) {
         ResultSet<? extends TransactionId> results = newTxQuery().andBranch(branch).andTxIds(txsToDelete).getResults();
         if (!results.isEmpty()) {
            checkAllTxFoundAreOnBranch("Purge Transaction", branch, txsToDelete, results);
            List<TransactionId> list = Lists.newArrayList(results);
            Callable<?> op = newTxFactory().purgeTransaction(list);
            executeCallable(op);
            modified = true;

            try {
               activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS,
                  String.format("Branch Operation Purge Txs {branchId: %s, txsToDelete: %s}", branch, txIds));
            } catch (OseeCoreException ex) {
               OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
            }
         }
      }
      return asResponse(modified);
   }

   private void checkAllTxFoundAreOnBranch(String opName, BranchId branch, List<TransactionId> txIds,
      ResultSet<? extends TransactionId> result) {
      if (txIds.size() != result.size()) {
         List<TransactionId> difference = Collections.setComplement(txIds, result.getList());
         if (!difference.isEmpty()) {
            throw new OseeWebApplicationException(Status.BAD_REQUEST,
               "%s Error - The following transactions from %s were not found on branch [%s] - txs %s - Please remove them from the request and try again.",
               opName, txIds, branch, difference);
         }
      }
   }

   private ResultSet<Branch> searchBranches(BranchQueryData options) {
      BranchQuery query = orcsApi.getQueryFactory().branchQuery();

      if (options != null) {
         Collection<BranchId> branchIds = options.getBranchIds();
         if (Conditions.hasValues(branchIds)) {
            query.andIds(branchIds);
         }

         Collection<BranchState> branchStates = options.getBranchStates();
         if (Conditions.hasValues(branchStates)) {
            query.andStateIs(branchStates.toArray(new BranchState[branchStates.size()]));
         }

         Collection<BranchType> branchTypes = options.getBranchTypes();
         if (Conditions.hasValues(branchTypes)) {
            query.andIsOfType(branchTypes.toArray(new BranchType[branchTypes.size()]));
         }

         if (options.isIncludeArchived()) {
            query.includeArchived();
         } else {
            query.excludeArchived();
         }

         if (options.isIncludeDeleted()) {
            query.includeDeleted();
         } else {
            query.excludeDeleted();
         }

         if (options.isIncludeCategories()) {
            query.includeCategories();
         }

         String nameEquals = options.getNameEquals();
         if (Strings.isValid(nameEquals)) {
            query.andNameEquals(nameEquals);
         }

         String namePattern = options.getNamePattern();
         if (Strings.isValid(namePattern)) {
            query.andNamePattern(namePattern);
         }

         String namePatternIgnoreCase = options.getNamePatternIgnoreCase();
         if (Strings.isValid(namePatternIgnoreCase)) {
            query.andNamePatternIgnoreCase(namePatternIgnoreCase);
         }

         Long ancestorOf = options.getIsAncestorOf();
         if (ancestorOf > 0) {
            BranchId ancestorOfToken = BranchId.valueOf(ancestorOf);
            query.andIsAncestorOf(ancestorOfToken);
         }

         Long childOf = options.getIsChildOf();
         if (childOf > 0) {
            BranchId childOfToken = BranchId.valueOf(childOf);
            query.andIsChildOf(childOfToken);
         }
         BranchCategoryToken category = options.getCategory();
         if (category.isValid()) {
            query.andIsOfCategory(category);
         }
      }

      return query.getResults();
   }

   @Override
   public Response logBranchActivity(String comment) {
      try {
         activityLog.createEntry(BRANCH_OPERATION, ActivityLog.INITIAL_STATUS, comment);
      } catch (OseeCoreException ex) {
         OseeLog.log(ActivityLog.class, OseeLevel.SEVERE_POPUP, ex);
      }

      return Response.ok().build();
   }

   @Override
   public BranchToken createProgramBranch(BranchId branch, String branchName) {
      BranchToken branchToken =
         branch.isValid() ? BranchToken.create(branch, branchName) : BranchToken.create(branchName);
      return branchOps.createProgramBranch(branchToken);
   }

   @Override
   public JsonRelations getRelationsByType(BranchId branch, String relationTypes) {

      String query = "select * from osee_relation_link rel, osee_txs txs " //
         + "where txs.branch_id = ? " //
         + "and rel.gamma_id = txs.gamma_id " //
         + "and rel_link_type_id = ? " //
         + "and txs.mod_type in (1,2,6) " //
         + "and tx_current = 1";

      JsonRelations relations = new JsonRelations();
      Set<ArtifactId> artIds = new HashSet<>();
      for (String relTypeId : relationTypes.split(",")) {
         relTypeId = relTypeId.replaceAll(" ", "");
         if (Strings.isNumeric(relTypeId)) {
            orcsApi.getJdbcService().getClient().runQuery(chStmt -> relations.add(getJaxRelation(chStmt, artIds)),
               query, branch.getId(), Long.valueOf(relTypeId));
         }
      }

      Map<ArtifactId, ArtifactReadable> artifactMap = new HashMap<ArtifactId, ArtifactReadable>();
      for (ArtifactReadable art : orcsApi.getQueryFactory().fromBranch(branch).andIds(artIds).getResults().getList()) {
         artifactMap.put(art, art);
      }
      for (JsonRelation rel : relations.getRelations()) {
         RelationTypeToken relationType = orcsApi.tokenService().getRelationType(Long.valueOf(rel.getTypeId()));
         rel.setTypeName(relationType.getName());
         ArtifactReadable art = artifactMap.get(ArtifactId.valueOf(rel.getArtA()));
         rel.setArtAName(art.getName());
         ArtifactReadable art2 = artifactMap.get(ArtifactId.valueOf(rel.getArtB()));
         rel.setArtBName(art2.getName());
      }
      return relations;
   }

   private JsonRelation getJaxRelation(JdbcStatement chStmt, Set<ArtifactId> artIds) {
      JsonRelation rel = new JsonRelation();
      String artA = chStmt.getString("a_art_id");
      artIds.add(ArtifactId.valueOf(artA));
      rel.setArtA(artA);
      String artB = chStmt.getString("b_art_id");
      artIds.add(ArtifactId.valueOf(artB));
      rel.setArtB(artB);
      rel.setTypeId(chStmt.getString("rel_link_type_id"));
      return rel;
   }

   @Override
   public Collection<BranchId> getOtherBranchesWithModifiedArtifacts(BranchId branchId, ArtifactId artifactId) {

      Set<BranchId> setOfBranchIds = new HashSet<>();

      orcsApi.getJdbcService().getClient().runQuery(chStmt -> setOfBranchIds.add(getBranchId(chStmt)), OTHER_EDIT_SQL,
         artifactId, branchId, BranchType.WORKING, BranchState.MODIFIED);

      return setOfBranchIds;
   }

   private BranchId getBranchId(JdbcStatement chStmt) {

      long modifiedOnBranchId = chStmt.getLong("branch_id");

      return BranchId.valueOf(modifiedOnBranchId);

   }

   @Override
   public List<BranchUniqueArtifacts> compareArtifactIds(BranchId branch1, BranchId branch2) {
      // Map from branch id -> list of unique art_ids on that branch
      Map<Long, List<ArtifactId>> resultMap = new HashMap<>();
      resultMap.put(branch1.getId(), new ArrayList<>());
      resultMap.put(branch2.getId(), new ArrayList<>());

      String complementSql = orcsApi.getJdbcService().getClient().getDbType().getComplementSql();
      String sql = String.format(OseeSql.BRANCH_ARTIFACT_DIFF.getSql(), complementSql, complementSql);

      orcsApi.getJdbcService().getClient().runQuery(chStmt -> {
         long branchId = chStmt.getLong("branch_id");
         ArtifactId artId = ArtifactId.valueOf(chStmt.getLong("art_id"));
         resultMap.get(branchId).add(artId);
      }, sql, branch1.getId(), branch1.getId(), branch2.getId(), branch2.getId(), branch2.getId(), branch1.getId());

      List<BranchUniqueArtifacts> result = new ArrayList<>();
      result.add(new BranchUniqueArtifacts(branch1, resultMap.get(branch1.getId())));
      result.add(new BranchUniqueArtifacts(branch2, resultMap.get(branch2.getId())));
      return result;
   }

   @Override
   public boolean undoLatest(BranchId branch) {
      return orcsApi.getTransactionFactory().undoTx(branch,
         newTxQuery().andIsHead(branch).getResultsAsIds().getOneOrDefault(TransactionId.SENTINEL));
   }

   @Override
   public boolean purge(BranchId branch, TransactionId transaction) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      return purge(transaction);
   }

   private boolean purge(TransactionId tx) {
      return orcsApi.getTransactionFactory().purgeTxs(tx.getIdString());
   }

}
