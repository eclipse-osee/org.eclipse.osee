/*********************************************************************
 * Copyright (c) 2016 Boeing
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

package org.eclipse.osee.orcs.rest.internal.applicability;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.MapperFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import javax.ws.rs.PathParam;
import javax.ws.rs.core.Response;
import org.eclipse.osee.framework.core.applicability.ApplicabilityResult;
import org.eclipse.osee.framework.core.applicability.ApplicabilityUseResultToken;
import org.eclipse.osee.framework.core.applicability.BatConfigFile;
import org.eclipse.osee.framework.core.applicability.BatFile;
import org.eclipse.osee.framework.core.applicability.BatGroupFile;
import org.eclipse.osee.framework.core.applicability.FeatureDefinition;
import org.eclipse.osee.framework.core.applicability.ProductTypeDefinition;
import org.eclipse.osee.framework.core.data.ApplicabilityData;
import org.eclipse.osee.framework.core.data.ApplicabilityId;
import org.eclipse.osee.framework.core.data.ApplicabilityToken;
import org.eclipse.osee.framework.core.data.ApplicabilityTokenWithConstraints;
import org.eclipse.osee.framework.core.data.ArtifactId;
import org.eclipse.osee.framework.core.data.ArtifactReadable;
import org.eclipse.osee.framework.core.data.ArtifactToken;
import org.eclipse.osee.framework.core.data.ArtifactTypeToken;
import org.eclipse.osee.framework.core.data.AttributeTypeToken;
import org.eclipse.osee.framework.core.data.BlockApplicabilityStageRequest;
import org.eclipse.osee.framework.core.data.Branch;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.data.BranchViewToken;
import org.eclipse.osee.framework.core.data.ConfigurationGroupDefinition;
import org.eclipse.osee.framework.core.data.CreateViewDefinition;
import org.eclipse.osee.framework.core.data.OseeClient;
import org.eclipse.osee.framework.core.data.TransactionId;
import org.eclipse.osee.framework.core.data.TransactionToken;
import org.eclipse.osee.framework.core.enums.CoreArtifactTokens;
import org.eclipse.osee.framework.core.enums.CoreArtifactTypes;
import org.eclipse.osee.framework.core.enums.CoreAttributeTypes;
import org.eclipse.osee.framework.core.enums.CoreBranches;
import org.eclipse.osee.framework.core.enums.CoreRelationTypes;
import org.eclipse.osee.framework.core.enums.CoreUserGroups;
import org.eclipse.osee.framework.jdk.core.result.XResultData;
import org.eclipse.osee.framework.jdk.core.type.OseeCoreException;
import org.eclipse.osee.framework.jdk.core.type.Pair;
import org.eclipse.osee.framework.jdk.core.util.Collections;
import org.eclipse.osee.framework.jdk.core.util.OseeProperties;
import org.eclipse.osee.framework.jdk.core.util.Strings;
import org.eclipse.osee.orcs.OrcsApi;
import org.eclipse.osee.orcs.OrcsApplicability;
import org.eclipse.osee.orcs.rest.model.ApplicabilityEndpoint;
import org.eclipse.osee.orcs.search.ApplicabilityQuery;
import org.eclipse.osee.orcs.search.QueryBuilder;
import org.eclipse.osee.orcs.transaction.TransactionBuilder;

/**
 * @author Donald G. Dunne
 */
public class ApplicabilityEndpointImpl implements ApplicabilityEndpoint {

   private final OrcsApi orcsApi;
   private final BranchId branch;
   private final ApplicabilityQuery applicabilityQuery;
   private final OrcsApplicability ops;

   public ApplicabilityEndpointImpl(OrcsApi orcsApi, BranchId branch) {
      this.orcsApi = orcsApi;
      this.branch = branch;
      this.applicabilityQuery = orcsApi.getQueryFactory().applicabilityQuery();
      ops = orcsApi.getApplicabilityOps();
   }

   @Override
   public Collection<ApplicabilityToken> getApplicabilityTokens() {
      return applicabilityQuery.getApplicabilityTokens(branch).values();
   }

   @Override
   public Collection<ApplicabilityToken> getApplicabilityTokens(boolean orderByName, String filter, Long pageNum,
      Long pageSize) {
      return applicabilityQuery.getApplicabilityTokens(branch, orderByName, filter, pageNum, pageSize);
   }

   @Override
   public Long getApplicabilityTokenCount(String filter) {
      return applicabilityQuery.getApplicabilityTokenCount(branch, filter);
   }

   @Override
   public List<Pair<ArtifactId, ApplicabilityToken>> getApplicabilityTokens(List<? extends ArtifactId> artIds) {
      return applicabilityQuery.getApplicabilityTokens(artIds, branch);
   }

   @Override
   public ApplicabilityToken getApplicabilityToken(ArtifactId artId) {
      return applicabilityQuery.getApplicabilityToken(artId, branch);
   }

   @Override
   public List<ApplicabilityId> getApplicabilitiesReferenced(ArtifactId artifact) {
      return applicabilityQuery.getApplicabilitiesReferenced(artifact, branch);
   }

   public List<Pair<ArtifactId, ApplicabilityToken>> getApplicabilityTokensForArts(
      Collection<? extends ArtifactId> artIds) {
      List<Pair<ArtifactId, ApplicabilityToken>> artToApplicToken = new ArrayList<>();
      for (ArtifactId artId : artIds) {
         artToApplicToken.add(new Pair<>(artId, getApplicabilityToken(artId)));
      }
      return artToApplicToken;
   }

   @Override
   public List<ApplicabilityToken> getApplicabilityReferenceTokens(ArtifactId artifact) {
      return applicabilityQuery.getApplicabilityReferenceTokens(artifact, branch);
   }

   @Override
   public List<ApplicabilityToken> getViewApplicabilityTokens(ArtifactId view) {
      return applicabilityQuery.getViewApplicabilityTokens(view, branch);
   }

   @Override
   public List<ApplicabilityToken> getViewApplicabilityTokens(ArtifactId view, String productType) {
      return applicabilityQuery.getViewApplicabilityTokens(view, branch, productType);
   }

   @Override
   public List<ArtifactToken> getViews(AttributeTypeToken orderByAttributeType) {
      return orderByAttributeType == null ? applicabilityQuery.getViewsForBranch(branch).stream().map(
         a -> a.getToken()).collect(
            Collectors.toList()) : applicabilityQuery.getViewsForBranch(branch, orderByAttributeType).stream().map(
               a -> a.getToken()).collect(Collectors.toList());
   }

   @Override
   public List<ArtifactToken> getViews() {
      return this.getViews(CoreAttributeTypes.Name);
   }

   @Override
   public List<BranchViewToken> getBranchViewTokens() {
      List<BranchViewToken> tokens = new ArrayList<>();
      for (ArtifactToken branchViewArt : getViews()) {
         tokens.add(new BranchViewToken(branch, branchViewArt.getName(), ArtifactId.valueOf(branchViewArt.getId())));
      }
      return tokens;
   }

   @Override
   public BranchViewToken getBranchViewToken(Long id) {
      ArtifactReadable branchViewArt =
         orcsApi.getQueryFactory().fromBranch(branch).andId(ArtifactId.valueOf(id)).asArtifactOrSentinel();
      if (branchViewArt.isValid()) {
         return new BranchViewToken(branch, branchViewArt.getName(), ArtifactId.valueOf(branchViewArt.getId()));
      }
      return BranchViewToken.SENTINEL;
   }

   @Override
   public List<ArtifactToken> getCfgGroup() {
      return applicabilityQuery.getConfigurationGroupsForBranch(branch).stream().map(a -> a.getToken()).collect(
         Collectors.toList());
   }

   @Override
   public List<FeatureDefinition> getFeatureDefinitionData(String productType) {
      return applicabilityQuery.getFeatureDefinitionData(branch, productType);
   }

   @Override
   public List<FeatureDefinition> getFeatureDefinitionData() {
      return applicabilityQuery.getFeatureDefinitionData(branch);
   }

   @Override
   public List<BranchId> getAffectedBranches(Long injectDateMs, Long removalDateMs,
      List<ApplicabilityId> applicabilityIds) {
      return applicabilityQuery.getAffectedBranches(injectDateMs, removalDateMs, applicabilityIds, branch);
   }

   @Override
   public List<BranchId> getAffectedBranches(TransactionId injectionTx, TransactionId removalTx,
      List<ApplicabilityId> applicabilityIds) {
      return applicabilityQuery.getAffectedBranches(injectionTx, removalTx, applicabilityIds, branch);
   }

   @Override
   public TransactionToken setApplicability(ApplicabilityId applicId, List<? extends ArtifactId> artifacts) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return TransactionToken.SENTINEL;
      }
      TransactionBuilder tx =
         orcsApi.getTransactionFactory().createTransaction(branch, "Set Applicability Ids for Artifacts");
      tx.setApplicability(applicId, artifacts);
      return tx.commit();
   }

   @Override
   public TransactionToken setApplicabilityByString(String applicTag, List<? extends ArtifactId> artifacts) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return TransactionToken.SENTINEL;
      }
      TransactionBuilder tx =
         orcsApi.getTransactionFactory().createTransaction(branch, "Set Applicability Ids for Artifacts");
      Long putIfAbsent = orcsApi.keyValueSvc().putIfAbsent(applicTag);
      ApplicabilityToken applicId = new ApplicabilityToken(putIfAbsent, applicTag);
      tx.setApplicability(applicId, artifacts);
      return tx.commit();
   }

   @Override
   public TransactionToken setApplicabilityReference(List<ApplicabilityData> appDatas) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return TransactionToken.SENTINEL;
      }
      TransactionBuilder tx =
         orcsApi.getTransactionFactory().createTransaction(branch, "Set Reference Applicability Ids for Artifacts");
      HashMap<ArtifactId, List<ApplicabilityId>> artToApplMap = new HashMap<ArtifactId, List<ApplicabilityId>>();
      for (ApplicabilityData data : appDatas) {
         artToApplMap.put(data.getArtifact(), Collections.castAll(data.getApplIds()));
      }
      tx.setApplicabilityReference(artToApplMap);
      return tx.commit();
   }

   @Override
   public XResultData createApplicabilityForView(ArtifactId viewId, String applicability) {
      XResultData results = isAccess();
      if (results.isErrors()) {
         return results;
      }
      return ops.createApplicabilityForView(viewId, applicability, branch);
   }

   @Override
   public XResultData copyFeatureApplicValues(ArtifactId viewId, BranchId fromBranchId, ArtifactId fromViewId,
      boolean overwrite) {
      XResultData results = isAccess();
      List<FeatureDefinition> featureDefinitionData = getFeatureDefinitionData();
      List<ApplicabilityToken> currentAppViews = getViewApplicabilityTokens(viewId);
      for (ApplicabilityToken applicabilityToken : orcsApi.getQueryFactory().applicabilityQuery().getViewApplicabilityTokens(
         fromViewId, fromBranchId)) {
         if (!(applicabilityToken.getName().equals("Base") || applicabilityToken.getName().startsWith(
            "Config =") || applicabilityToken.getName().startsWith("ConfigurationGroup ="))) {
            String featureName =
               applicabilityToken.getName().substring(0, applicabilityToken.getName().indexOf("=") - 1);
            if (featureDefinitionData.stream().anyMatch(
               a -> a.getName().equals(featureName)) && (!currentAppViews.stream().anyMatch(
                  a -> a.getName().startsWith(featureName + " =") || overwrite))) {
               System.out.println("added: " + applicabilityToken + " Results: " + createApplicabilityForView(viewId,
                  applicabilityToken.getName()).toString());
            }
         }
      }
      return results;
   }

   @Override
   public XResultData createCompoundApplicabilityForBranch(String applicability) {
      XResultData results = isAccess();
      if (results.isErrors()) {
         return results;
      }
      return ops.createCompoundApplicabilityForBranch(applicability, branch);
   }

   @Override
   public XResultData deleteCompoundApplicabilityFromBranch(ApplicabilityId compApplicId) {
      XResultData results = isAccess();
      if (results.isErrors()) {
         return results;
      }
      return ops.deleteCompoundApplicabilityFromBranch(compApplicId, branch);
   }

   @Override
   public XResultData validate(String update) {
      XResultData results = isAccess();
      boolean makeUpdates = false;
      if (Strings.isValid(update) && update.equals("true")) {
         makeUpdates = true;
      }
      if (makeUpdates) {
         orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      }
      results = ops.validate(branch, makeUpdates, results);
      ops.validateCompoundApplicabilities(branch, makeUpdates, results);
      return results;
   }

   @Override
   public XResultData removeApplicabilityFromView(ArtifactId viewId, String applicability) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);
      XResultData results = isAccess();
      if (results.isErrors()) {
         return results;
      }
      results = ops.removeApplicabilityFromView(branch, viewId, applicability);
      for (ArtifactReadable grp : orcsApi.getQueryFactory().applicabilityQuery().getConfigurationGroupsForBranch(
         branch).stream().filter(
            a -> a.getRelated(CoreRelationTypes.PlConfigurationGroup_BranchView).getList().stream().anyMatch(
               b -> b.getId() == viewId.getId())).collect(Collectors.toList())) {
         ops.syncConfigGroup(branch, grp.getIdString(), results);
      }
      return results;
   }

   @Override
   public void addMissingApplicabilityFromParentBranch() {
      orcsApi.getBranchOps().addMissingApplicabilityFromParentBranch(branch);
   }

   @Override
   public String getViewTable(String filter, ArtifactId view) {
      String pleAccess = orcsApi.getSystemProperties().getValue("ple.access");
      boolean isSingleAccess = pleAccess.isEmpty() ? false : pleAccess.equals("SINGLE") ? true : false;
      if (view.isInvalid() && !pleAccess.isEmpty() && isSingleAccess) {
         return null;
      }
      return applicabilityQuery.getViewTable(branch, filter, view);
   }

   @Override
   public String getConfigMatrix(String matrixType, String filter, ArtifactId view) {
      String mType = "all";
      String pleAccess = orcsApi.getSystemProperties().getValue("ple.access");
      boolean isSingleAccess = pleAccess.isEmpty() ? false : pleAccess.equals("SINGLE") ? true : false;
      if (view.isInvalid() && !pleAccess.isEmpty() && isSingleAccess) {
         return null;
      }
      if (matrixType != null) {
         mType = matrixType;
      }
      return applicabilityQuery.getConfigMatrix(branch, mType, filter, view);
   }

   @Override
   public FeatureDefinition getFeature(String featureNameOrId) {
      return ops.getFeature(featureNameOrId, branch);
   }

   @Override
   public XResultData updateFeature(FeatureDefinition feature) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.updateFeature(feature, branch);
   }

   @Override
   public XResultData createFeature(FeatureDefinition feature) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.createFeature(feature, branch);
   }

   @Override
   public XResultData deleteFeature(ArtifactId feature) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);

      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.deleteFeature(feature, branch);
   }

   @Override
   public XResultData updateView(CreateViewDefinition view) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.updateView(view, branch);
   }

   @Override
   public XResultData createView(CreateViewDefinition view) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.createView(view, branch);
   }

   @Override
   public XResultData deleteView(@PathParam("id") String id) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);

      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.deleteView(id, branch);
   }

   @Override
   public CreateViewDefinition getView(String id) {
      return ops.getView(id, branch);
   }

   @Override
   public XResultData isAccess() {
      XResultData rd = new XResultData();
      if (OseeProperties.isInTest()) {
         rd.logf("Access granted to branch cause isInTest");
      }
      Branch brch = orcsApi.getQueryFactory().branchQuery().andId(branch).getResults().getAtMostOneOrNull();
      if (brch.getBranchType().isWorkingBranch() || brch.equals(CoreBranches.COMMON)) {
         rd.log("Access granted to working branch");
      } else {
         rd.error("Access denied to non-working branch");
      }
      return rd;
   }

   @Override
   public XResultData createCfgGroup(ConfigurationGroupDefinition group) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.createCfgGroup(group, branch);
   }

   @Override
   public XResultData updateCfgGroup(ConfigurationGroupDefinition group) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.updateCfgGroup(group, branch);
   }

   @Override
   public XResultData relateCfgGroupToView(String groupId, String viewId) {
      orcsApi.userService().requireRole(CoreUserGroups.OseeAccessAdmin);

      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.relateCfgGroupToView(groupId, viewId, branch);
   }

   @Override
   public XResultData unrelateCfgGroupToView(String groupId, String viewId) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.unrelateCfgGroupToView(groupId, viewId, branch);
   }

   @Override
   public XResultData deleteCfgGroup(String id) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.deleteCfgGroup(id, branch);
   }

   @Override
   public XResultData syncCfgGroup(String id) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.syncConfigGroup(branch, id, null);

   }

   @Override
   public XResultData syncCfgGroup() {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.syncConfigGroup(branch);
   }

   @Override
   public XResultData applyBlockVisibility(BlockApplicabilityStageRequest data) {
      return ops.applyApplicabilityToFiles(data, branch);
   }

   @Override
   public XResultData refreshStagedFiles(BlockApplicabilityStageRequest data) {
      return ops.refreshStagedFiles(data, branch);
   }

   @Override
   public XResultData startBlockVisibilityWatcher(BlockApplicabilityStageRequest data) {
      return ops.startWatcher(data, branch);
   }

   @Override
   public XResultData stopBlockVisibilityWatcher() {
      return ops.stopWatcher();
   }

   @Override
   public ConfigurationGroupDefinition getConfigurationGroup(String id) {
      return ops.getConfigurationGroup(id, branch);
   }

   @Override
   public ApplicabilityToken getApplicabilityTokenFromId(String id) {
      Optional<ApplicabilityToken> findAny =
         getApplicabilityTokens().stream().filter(a -> a.getIdString().equals(id)).findAny();
      if (findAny.isPresent()) {
         return findAny.get();
      }
      return ApplicabilityToken.SENTINEL;
   }

   @Override
   public List<ApplicabilityUseResultToken> getApplicabilityUsage(String applic, List<ArtifactTypeToken> artTypes,
      List<AttributeTypeToken> attrTypes) {

      return applicabilityQuery.getApplicabilityUsage(branch, applic, artTypes, attrTypes);

   }

   @Override
   public XResultData createProductType(ProductTypeDefinition productType) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.createProductType(productType, branch);
   }

   @Override
   public ProductTypeDefinition getProductType(String id) {
      return ops.getProductType(id, branch);
   }

   @Override
   public Collection<ProductTypeDefinition> getProductTypes(long pageNum, long pageSize,
      AttributeTypeToken orderByAttributeType) {
      return ops.getProductTypeDefinitions(branch, pageNum, pageSize, orderByAttributeType);
   }

   @Override
   public XResultData updateProductType(ProductTypeDefinition productType) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.updateProductType(productType, branch);
   }

   @Override
   public XResultData deleteProductType(ArtifactId id) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.deleteProductType(id, branch);
   }

   @Override
   public String uploadBlockApplicability(InputStream zip) {
      return ops.uploadBlockApplicability(zip);
   }

   @Override
   public XResultData applyBlockVisibilityOnServer(String blockApplicId, BlockApplicabilityStageRequest data) {
      return ops.applyBlockVisibilityOnServer(blockApplicId, data, branch);
   }

   @Override
   public Response downloadBlockApplicability(String blockApplicId) {
      String serverDataPath = System.getProperty(OseeClient.OSEE_APPLICATION_SERVER_DATA);
      if (serverDataPath == null) {
         serverDataPath = System.getProperty("user.home");
      }
      File serverApplicDir = new File(serverDataPath + File.separator + "blockApplicability");
      if (!serverApplicDir.isDirectory()) {
         return Response.noContent().build();
      }

      File stagingZip = new File(String.format("%s%s%s%sstaging.zip", serverApplicDir.getPath(), File.separator,
         blockApplicId, File.separator));

      if (stagingZip.exists()) {
         try {
            return Response.ok(Files.readAllBytes(stagingZip.toPath())).type("application/zip").header(
               "Content-Disposition", "attachment; filename=\"staging.zip\"").build();
         } catch (IOException ex) {
            return Response.serverError().build();
         }
      }
      return Response.noContent().build();
   }

   @Override
   public XResultData deleteBlockApplicability(String blockApplicId) {
      return ops.deleteBlockApplicability(blockApplicId);
   }

   @Override
   public Response uploadRunBlockApplicability(Long view, InputStream zip) {
      String id = ops.uploadRunBlockApplicability(view, zip, branch);

      return downloadBlockApplicability(id);
   }

   @Override
   public XResultData addApplicabilityConstraint(ApplicabilityId applicability1, ApplicabilityId applicability2) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.addApplicabilityConstraint(applicability1, applicability2, branch);
   }

   @Override
   public XResultData removeApplicabilityConstraint(ApplicabilityId applicability1, ApplicabilityId applicability2) {
      XResultData access = isAccess();
      if (access.isErrors()) {
         return access;
      }
      return ops.removeApplicabilityConstraint(applicability1, applicability2, branch);
   }

   @Override
   public List<ApplicabilityTokenWithConstraints> getApplicabilityWithConstraints() {
      return ops.getApplicabilityWithConstraints(branch);
   }

   @Override
   public List<String> getApplicabilityConstraintConflicts(ApplicabilityId childApplic, ApplicabilityId parentApplic) {
      return ops.getApplicabilityConstraintConflicts(childApplic, parentApplic, branch);
   }

   @Override
   public String getBazelFeatures() {
      return ops.getFeatureBazelFile(branch,
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.Feature).asArtifacts());
   }

   @Override
   public String getBazelPlatformConfigurations() {
      return ops.getConfigurationPlatformBazelFile(branch,
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.BranchView).follow(
            CoreRelationTypes.PlConfigurationGroup_Group).asArtifacts(),
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.GroupArtifact).andRelatedTo(
            CoreRelationTypes.DefaultHierarchical_Parent, CoreArtifactTokens.PlCfgGroupsFolder).follow(
               CoreRelationTypes.PlConfigurationGroup_BranchView).asArtifacts(),
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.Feature).asArtifacts());
   }

   @Override
   public String getBazelPlatformConfigurationGroups() {
      return ops.getConfigurationGroupBazelFile(branch,
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.GroupArtifact).andRelatedTo(
            CoreRelationTypes.DefaultHierarchical_Parent, CoreArtifactTokens.PlCfgGroupsFolder).follow(
               CoreRelationTypes.PlConfigurationGroup_BranchView).asArtifacts(),
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.Feature).asArtifacts());
   }

   @Override
   public String getBazelConfigurations() {
      return ops.getConfigurationBazelFile(branch,
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.GroupArtifact).andRelatedTo(
            CoreRelationTypes.DefaultHierarchical_Parent, CoreArtifactTokens.PlCfgGroupsFolder).follow(
               CoreRelationTypes.PlConfigurationGroup_BranchView).asArtifacts(),
         orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.BranchView).follow(
            CoreRelationTypes.PlConfigurationGroup_Group).asArtifacts());
   }

   private static final Comparator<ArtifactToken> ARTIFACT_NAME_ID_ORDER =
      Comparator.comparing(ArtifactToken::getName).thenComparing(ArtifactId::getId);
   private static final LocalDateTime DETERMINISTIC_ZIP_TIME = LocalDateTime.of(1980, 1, 1, 0, 0);
   private static final ObjectMapper BAZEL_JSON_MAPPER = createBazelJsonMapper();

   @SuppressWarnings("deprecation")
   private static ObjectMapper createBazelJsonMapper() {
      ObjectMapper mapper = new ObjectMapper();
      mapper.configure(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY, true);
      return mapper;
   }

   private static ZipEntry createDeterministicZipEntry(String name) {
      ZipEntry entry = new ZipEntry(name);
      entry.setTimeLocal(DETERMINISTIC_ZIP_TIME);
      return entry;
   }

   @Override
   public Response getBazelZip(String productType) {
      ByteArrayOutputStream byteArrayOutputStream = new ByteArrayOutputStream();
      ZipOutputStream zipOutputStream = new ZipOutputStream(byteArrayOutputStream);
      try {
         QueryBuilder featureQuery =
            orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.Feature);
         if (!productType.isEmpty()) {
            featureQuery = featureQuery.andAttributeIs(CoreAttributeTypes.ProductApplicability, productType);
         }
         List<ArtifactReadable> features = new ArrayList<>(featureQuery.asArtifacts());
         features.sort(ARTIFACT_NAME_ID_ORDER);
         QueryBuilder configurationQuery =
            orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.BranchView);
         if (!productType.isEmpty()) {
            configurationQuery =
               configurationQuery.andAttributeIs(CoreAttributeTypes.ProductApplicability, productType);
         }
         List<ArtifactReadable> configurations = new ArrayList<>(
            configurationQuery.follow(CoreRelationTypes.PlConfigurationGroup_Group).asArtifacts());
         configurations.sort(ARTIFACT_NAME_ID_ORDER);
         QueryBuilder configurationGroupQuery =
            orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.GroupArtifact).andRelatedTo(
               CoreRelationTypes.DefaultHierarchical_Parent, CoreArtifactTokens.PlCfgGroupsFolder);
         if (!productType.isEmpty()) {
            configurationGroupQuery =
               configurationGroupQuery.andAttributeIs(CoreAttributeTypes.ProductApplicability, productType);
         }
         List<ArtifactReadable> configurationGroups = new ArrayList<>(
            configurationGroupQuery.follow(CoreRelationTypes.PlConfigurationGroup_BranchView).asArtifacts());
         configurationGroups.sort(ARTIFACT_NAME_ID_ORDER);
         ZipEntry configurationFile = createDeterministicZipEntry("config/BUILD.bazel");
         zipOutputStream.putNextEntry(configurationFile);
         zipOutputStream.write(
            ops.getConfigurationBazelFile(branch, configurationGroups, configurations).getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();
         ZipEntry configurationPlatformFile = createDeterministicZipEntry("platforms/configurations/BUILD.bazel");
         zipOutputStream.putNextEntry(configurationPlatformFile);
         zipOutputStream.write(ops.getConfigurationPlatformBazelFile(branch, configurations, configurationGroups,
            features).getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();
         ZipEntry configurationGroupPlatformFile =
            createDeterministicZipEntry("platforms/configuration-groups/BUILD.bazel");
         zipOutputStream.putNextEntry(configurationGroupPlatformFile);
         zipOutputStream.write(
            ops.getConfigurationGroupBazelFile(branch, configurationGroups, features).getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();
         ZipEntry buildFile = createDeterministicZipEntry("BUILD.bazel");
         zipOutputStream.putNextEntry(buildFile);
         zipOutputStream.write(ops.getBazelBuildFile().getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();
         ZipEntry workspaceFile = createDeterministicZipEntry("WORKSPACE");
         zipOutputStream.putNextEntry(workspaceFile);
         zipOutputStream.write(ops.getBazelWorkspaceFile().getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();
         ZipEntry moduleFile = createDeterministicZipEntry("MODULE.bazel");
         zipOutputStream.putNextEntry(moduleFile);
         zipOutputStream.write(ops.getBazelModuleFile().getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();
         ZipEntry featureFile = createDeterministicZipEntry("feature/BUILD.bazel");
         zipOutputStream.putNextEntry(featureFile);
         zipOutputStream.write(ops.getFeatureBazelFile(branch, features).getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();

         for (ArtifactReadable configuration : configurations) {
            ZipEntry batFile =
               createDeterministicZipEntry("config_files/" + configuration.getName().replace(" ", "_") + ".json");
            zipOutputStream.putNextEntry(batFile);
            Collection<BatConfigFile> batConfigFile = ops.getBatConfigurationFile(branch, configuration, features);
            byte[] valueToWrite = BAZEL_JSON_MAPPER.writeValueAsBytes(batConfigFile);
            zipOutputStream.write(valueToWrite);
            zipOutputStream.closeEntry();
         }
         for (ArtifactReadable configurationGroup : configurationGroups) {
            ZipEntry batFile =
               createDeterministicZipEntry("config_files/" + configurationGroup.getName().replace(" ", "_") + ".json");
            zipOutputStream.putNextEntry(batFile);
            Collection<BatGroupFile> batConfigFile =
               ops.getBatConfigurationGroupFile(branch, configurationGroup, features);
            byte[] valueToWrite = BAZEL_JSON_MAPPER.writeValueAsBytes(batConfigFile);
            zipOutputStream.write(valueToWrite);
            zipOutputStream.closeEntry();
         }
         List<ArtifactReadable> allConfigs = new ArrayList<>(configurations);
         allConfigs.addAll(configurationGroups);
         ZipEntry batBuildFile = createDeterministicZipEntry("config_files/BUILD.bazel");
         zipOutputStream.putNextEntry(batBuildFile);
         zipOutputStream.write(ops.getBazelConfigFileBuildFile(allConfigs).getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();
         ZipEntry batDefsFile = createDeterministicZipEntry("config_files/defs.bzl");
         zipOutputStream.putNextEntry(batDefsFile);
         zipOutputStream.write(ops.getBazelConfigFileDefsFile(allConfigs).getBytes(StandardCharsets.UTF_8));
         zipOutputStream.closeEntry();

      } catch (IOException e) {
         e.printStackTrace();
      } finally {
         try {
            zipOutputStream.close();
         } catch (IOException e) {
            // do nothing
         }
      }
      return Response.ok(byteArrayOutputStream.toByteArray()).type("application/zip").header("Content-Disposition",
         "attachment; filename=\"bazel.zip\"").build();
   }

   @Override
   public Response getRepositoryZip(String productType) {
      ByteArrayOutputStream byteArrayOutputStream = new ByteArrayOutputStream();
      ZipOutputStream zipOutputStream = new ZipOutputStream(byteArrayOutputStream);
      try {
         QueryBuilder featureQuery =
            orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.Feature);
         if (!productType.isEmpty()) {
            featureQuery = featureQuery.andAttributeIs(CoreAttributeTypes.ProductApplicability, productType);
         }
         List<ArtifactReadable> features = featureQuery.asArtifacts();
         QueryBuilder configurationQuery =
            orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.BranchView);
         if (!productType.isEmpty()) {
            configurationQuery =
               configurationQuery.andAttributeIs(CoreAttributeTypes.ProductApplicability, productType);
         }
         List<ArtifactReadable> configurations =
            configurationQuery.follow(CoreRelationTypes.PlConfigurationGroup_Group).asArtifacts();
         QueryBuilder configurationGroupQuery =
            orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(CoreArtifactTypes.GroupArtifact).andRelatedTo(
               CoreRelationTypes.DefaultHierarchical_Parent, CoreArtifactTokens.PlCfgGroupsFolder);
         if (!productType.isEmpty()) {
            configurationGroupQuery =
               configurationGroupQuery.andAttributeIs(CoreAttributeTypes.ProductApplicability, productType);
         }
         List<ArtifactReadable> configurationGroups =
            configurationGroupQuery.follow(CoreRelationTypes.PlConfigurationGroup_BranchView).asArtifacts();

         //write out files needed for bat to run
         for (ArtifactReadable configuration : configurations) {
            ZipEntry batFile = new ZipEntry("bat/" + configuration.getName().replace(" ", "_") + ".json");
            batFile.setTime(0);
            zipOutputStream.putNextEntry(batFile);
            Collection<BatConfigFile> batConfigFile = ops.getBatConfigurationFile(branch, configuration, features);
            ObjectMapper mapper = new ObjectMapper();
            byte[] valueToWrite = mapper.writeValueAsBytes(batConfigFile);
            zipOutputStream.write(valueToWrite);
            zipOutputStream.closeEntry();
         }
         for (ArtifactReadable configurationGroup : configurationGroups) {
            ZipEntry batFile = new ZipEntry("bat/" + configurationGroup.getName().replace(" ", "_") + ".json");
            batFile.setTime(0);
            zipOutputStream.putNextEntry(batFile);
            Collection<BatGroupFile> batConfigFile =
               ops.getBatConfigurationGroupFile(branch, configurationGroup, features);
            ObjectMapper mapper = new ObjectMapper();
            byte[] valueToWrite = mapper.writeValueAsBytes(batConfigFile);
            zipOutputStream.write(valueToWrite);
            zipOutputStream.closeEntry();
         }

         //write out files needed for pat to run
         for (ArtifactReadable configuration : configurations) {
            ZipEntry batFile = new ZipEntry(configuration.getName().replace(" ", "_") + ".json");
            batFile.setTime(0);
            zipOutputStream.putNextEntry(batFile);
            BatConfigFile batConfigFile = ops.getPatConfigurationFile(branch, configuration, features);
            ObjectMapper mapper = new ObjectMapper();
            byte[] valueToWrite = mapper.writeValueAsBytes(batConfigFile);
            zipOutputStream.write(valueToWrite);
            zipOutputStream.closeEntry();
         }
         for (ArtifactReadable configurationGroup : configurationGroups) {
            ZipEntry batFile = new ZipEntry(configurationGroup.getName().replace(" ", "_") + ".json");
            batFile.setTime(0);
            zipOutputStream.putNextEntry(batFile);
            BatGroupFile batConfigFile = ops.getPatConfigurationGroupFile(branch, configurationGroup, features);
            ObjectMapper mapper = new ObjectMapper();
            byte[] valueToWrite = mapper.writeValueAsBytes(batConfigFile);
            zipOutputStream.write(valueToWrite);
            zipOutputStream.closeEntry();
         }

      } catch (IOException e) {
         e.printStackTrace();
      } finally {
         try {
            zipOutputStream.close();
         } catch (IOException e) {
            // do nothing
         }
      }
      return Response.ok(byteArrayOutputStream.toByteArray()).type("application/zip").header("Content-Disposition",
         "attachment; filename=\"repository.zip\"").build();
   }

   @Override
   public Collection<BatFile> getBlockApplicabilityToolConfiguration(String productType) {
      return ops.getBlockApplicabilityToolConfiguration(branch, productType);
   }

   @Override
   public ApplicabilityResult processApplicability(String input, String fileName, String fileExtension,
      JsonNode batFileJson) {

      /**
       * BatFile deserialization
       */
      BatFile batFile = null;
      try {
         ObjectMapper objectMapper = new ObjectMapper();
         if (batFileJson.has("group")) {
            batFile = objectMapper.treeToValue(batFileJson, BatConfigFile.class);
         } else if (batFileJson.has("configs")) {
            batFile = objectMapper.treeToValue(batFileJson, BatGroupFile.class);
         } else {
            throw new OseeCoreException("Error: Could not determine BatFile subtype.");
         }
      } catch (JsonProcessingException e) {
         throw new OseeCoreException("Error deserializing BatFile: " + e.getMessage());
      }
      ApplicabilityResult processedString = ops.processApplicability(input, fileName, fileExtension, batFile);

      return processedString;
   }

}