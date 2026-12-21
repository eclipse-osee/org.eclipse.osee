/*********************************************************************
 * Copyright (c) 2019 Boeing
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
package org.eclipse.osee.orcs.core.internal.access;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import org.eclipse.osee.framework.core.OrcsTokenService;
import org.eclipse.osee.framework.core.access.AbstractAccessControlService;
import org.eclipse.osee.framework.core.access.AccessQueries;
import org.eclipse.osee.framework.core.access.AccessTopicEventPayload;
import org.eclipse.osee.framework.core.access.object.BranchAccessObject;
import org.eclipse.osee.framework.core.data.ArtifactId;
import org.eclipse.osee.framework.core.data.ArtifactReadable;
import org.eclipse.osee.framework.core.data.ArtifactToken;
import org.eclipse.osee.framework.core.data.ArtifactTypeToken;
import org.eclipse.osee.framework.core.data.Branch;
import org.eclipse.osee.framework.core.data.BranchId;
import org.eclipse.osee.framework.core.data.BranchToken;
import org.eclipse.osee.framework.core.data.TransactionId;
import org.eclipse.osee.framework.core.data.UserId;
import org.eclipse.osee.framework.core.enums.CoreBranches;
import org.eclipse.osee.framework.core.enums.CoreRelationTypes;
import org.eclipse.osee.framework.core.enums.CoreUserGroups;
import org.eclipse.osee.framework.core.enums.PermissionEnum;
import org.eclipse.osee.framework.jdk.core.type.OseeCoreException;
import org.eclipse.osee.framework.jdk.core.type.Pair;
import org.eclipse.osee.framework.jdk.core.type.ResultSet;
import org.eclipse.osee.framework.jdk.core.util.OseeProperties;
import org.eclipse.osee.jdbc.JdbcClient;
import org.eclipse.osee.jdbc.JdbcStatement;
import org.eclipse.osee.orcs.OrcsApi;

/**
 * This service in not implement (on the server) as an OSGi component so that OrcsApi can reference it even through
 * OrcsApi is also a dependency of this service.
 *
 * @author Donald G. Dunne
 */
public class AccessControlServiceImpl extends AbstractAccessControlService {

   protected JdbcClient jdbcClient;
   private final OrcsApi orcsApi;
   private final OrcsTokenService tokenService;
   private Map<BranchId, BranchToken> branchIdToToken = null;

   public AccessControlServiceImpl(OrcsApi orcsApi) {
      this.orcsApi = orcsApi;
      this.tokenService = orcsApi.tokenService();
      this.jdbcClient = orcsApi.getJdbcService().getClient();
      setStoreOperations(new AccessStoreOperations(orcsApi));
   }

   @Override
   public void removePermissions(BranchId branch) {
      jdbcClient.runPreparedUpdate(AccessQueries.DELETE_ARTIFACT_ACL_FROM_BRANCH, branch);
      jdbcClient.runPreparedUpdate(AccessQueries.DELETE_BRANCH_ACL_FROM_BRANCH, branch);
      // NOTE: No events are produced, so the IDE clients will not be notified.  Fix this when servers talk to clients.
   }

   @Override
   public boolean isReadOnly(ArtifactToken artifact) {
      try {
         if (artifact instanceof ArtifactReadable) {
            boolean deleted = ((ArtifactReadable) artifact).isDeleted();
            boolean historical = ((ArtifactReadable) artifact).isHistorical();
            boolean hasPermission = hasArtifactPermission(artifact, PermissionEnum.WRITE, null).isSuccess();
            return deleted || historical || !hasPermission;
         }
         return true;
      } catch (OseeCoreException ex) {
         return true;
      }
   }

   @Override
   public boolean isOseeAdmin() {
      // UserGroupImpl.isCurrentUserMember() is unsupported on the server; requireRole uses this same check.
      return orcsApi.userService().getMyUserGroups().contains(CoreUserGroups.OseeAdmin);
   }

   @Override
   public ArtifactToken getUserByArtId(ArtifactId subjectArtId) {
      return orcsApi.getQueryFactory().fromBranch(CoreBranches.COMMON).andId(subjectArtId).getArtifactOrNull();
   }

   @Override
   public void kickAccessTopicEvent(AccessTopicEventPayload event) {
      // do nothing
   }

   @Override
   public Collection<ArtifactToken> getArtifactListFromType(ArtifactTypeToken artType, BranchToken branch) {
      return orcsApi.getQueryFactory().fromBranch(branch).andIsOfType(artType).asArtifactTokens();
   }

   @Override
   public boolean isBaselineBranch(BranchToken branch) {
      ResultSet<Branch> branches = orcsApi.getQueryFactory().branchQuery().andId(branch).getResults();
      if (branches.size() == 1) {
         return branches.iterator().next().getBranchType().isBaselineBranch();
      }
      return false;
   }

   @Override
   protected boolean isInDbInit() {
      return OseeProperties.isInDbInit();
   }

   @Override
   public boolean isInDb(ArtifactToken artifact) {
      return ((ArtifactReadable) artifact).getTransaction().equals(TransactionId.SENTINEL);
   }

   @Override
   public ArtifactToken getUser() {
      return orcsApi.userService().getUser();
   }

   @Override
   public ArtifactToken getArtifactFromId(ArtifactId subjectId, BranchToken branch) {
      return orcsApi.getQueryFactory().fromBranch(branch).andId(subjectId).asArtifactTokenOrSentinel();
   }

   public void populateBranchCache() {
      if (branchIdToToken == null) {
         branchIdToToken = new HashMap<BranchId, BranchToken>();
         Consumer<JdbcStatement> consumer = stmt -> {
            String branchName = stmt.getString("branch_name");
            BranchId branchId = BranchId.valueOf(stmt.getLong("branch_id"));
            BranchToken branch = BranchToken.create(branchId, branchName);
            branchIdToToken.put(branchId, branch);
         };
         jdbcClient.runQuery(consumer, AccessQueries.GET_ACCESS_BRANCH_TOKENS);
      }
   }

   @Override
   public void populateBranchAccessControlList() {
      populateBranchCache();
      Consumer<JdbcStatement> consumer = stmt -> {
         ArtifactId subjectId = ArtifactId.valueOf(stmt.getLong("privilege_entity_id"));
         BranchId branchId = BranchId.valueOf(stmt.getLong("branch_id"));
         BranchToken branch = branchIdToToken.get(branchId);
         if (branch == null) {
            branch = orcsApi.getQueryFactory().branchQuery().andId(branchId).getOneOrSentinel();
            branchIdToToken.put(branchId, branch);
         }
         if (branch.isValid()) {
            PermissionEnum permission = PermissionEnum.getPermission(stmt.getInt("permission_id"));
            ArtifactTypeToken subjectArtifactType = tokenService.getArtifactType(stmt.getLong("art_type_id"));
            brchAclOps.populateBranchAccessControlListEntry(subjectId, subjectArtifactType, branch, permission);
         }
      };
      jdbcClient.runQuery(consumer, AccessQueries.GET_ALL_BRANCH_ACCESS_CONTROL_LIST);
   }

   /**
    * Applies the branch's current rows to the cache in place: entries are added or updated before stale
    * ones are removed, so a branch with entries never looks entry-less (FULLACCESS) mid-refresh. Cheaper
    * than {@link #reloadCache()}, which clears every map and re-reads both ACL tables.
    */
   @Override
   public synchronized void refreshBranchAccess(BranchId branchId) {
      ensurePopulated();
      try {
         applyBranchAccess(branchId);
      } catch (RuntimeException ex) {
         // A half-applied refresh could leave a revoked subject with access, so rebuild everything, then report.
         try {
            reloadCache();
         } catch (RuntimeException reloadEx) {
            ex.addSuppressed(reloadEx);
         }
         throw ex;
      }
   }

   private void applyBranchAccess(BranchId branchId) {
      BranchToken branch = orcsApi.getQueryFactory().branchQuery().andId(branchId).getOneOrSentinel();
      if (branch.isInvalid()) {
         // Branch no longer exists (for example deleted or purged): drop its cached entries.
         evictBranchAccess(BranchToken.create(branchId, ""));
         return;
      }
      Map<ArtifactId, Pair<PermissionEnum, ArtifactTypeToken>> rows = new HashMap<>();
      jdbcClient.runQuery(stmt -> rows.put(ArtifactId.valueOf(stmt.getLong("privilege_entity_id")),
         new Pair<>(PermissionEnum.getPermission(stmt.getInt("permission_id")),
            tokenService.getArtifactType(stmt.getLong("art_type_id")))),
         AccessQueries.GET_BRANCH_ACCESS_CONTROL_LIST, branchId);
      BranchAccessObject accessObject = BranchAccessObject.valueOf(branch);
      Collection<ArtifactId> cachedSubjects = cache.objectToSubjectCache.getValues(accessObject);
      Set<ArtifactId> cached = cachedSubjects == null ? new HashSet<>() : new HashSet<>(cachedSubjects);
      rows.forEach((subject, row) -> {
         if (cached.contains(subject)) {
            cache.accessControlListCache.put(subject.getId(), accessObject, row.getFirst());
         } else {
            brchAclOps.populateBranchAccessControlListEntry(subject, row.getSecond(), branch, row.getFirst());
         }
      });
      for (ArtifactId subject : cached) {
         if (!rows.containsKey(subject)) {
            cache.accessControlListCache.remove(subject.getId(), accessObject);
            cache.objectToSubjectCache.removeValue(accessObject, subject);
         }
      }
   }

   private void evictBranchAccess(BranchToken branch) {
      BranchAccessObject accessObject = BranchAccessObject.valueOf(branch);
      Collection<ArtifactId> cachedSubjects = cache.objectToSubjectCache.getValues(accessObject);
      if (cachedSubjects == null) {
         return;
      }
      for (ArtifactId subject : new HashSet<>(cachedSubjects)) {
         cache.accessControlListCache.remove(subject.getId(), accessObject);
         cache.objectToSubjectCache.removeValue(accessObject, subject);
      }
   }

   @Override
   public void populateArtifactAccessControlList() {
      Consumer<JdbcStatement> consumer = stmt -> {
         ArtifactId subjectId = UserId.valueOf(stmt.getLong("privilege_entity_id"));
         BranchId branchId = BranchId.valueOf(stmt.getLong("branch_id"));
         PermissionEnum permission = PermissionEnum.getPermission(stmt.getInt("permission_id"));
         ArtifactTypeToken subjectArtifactType = tokenService.getArtifactType(stmt.getLong("art_type_id"));
         ArtifactToken artifact = ArtifactToken.valueOf(stmt.getLong("art_id"), branchId);

         artAclOps.populateArtifactAccessControlListEntry(subjectId, artifact, permission, subjectArtifactType);
      };

      jdbcClient.runQuery(consumer, AccessQueries.GET_ALL_ARTIFACT_ACCESS_CONTROL_LIST);
   }

   @Override
   public void populateGroupMembers(ArtifactId groupId) {
      if (!cache.groupToSubjectsCache.containsKey(groupId.getId())) {
         jdbcClient.runQuery(stmt -> {
            ArtifactId groupMember = ArtifactId.valueOf(stmt.getLong("b_art_id"));
            userGrpOps.populateGroupMembersEntry(groupId, groupMember);
         }, AccessQueries.USER_GROUP_MEMBERS, groupId, CoreRelationTypes.Users_User);
      }
   }

}
