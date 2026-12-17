---
summary: "Branch access control (ACL) enforcement gap: server does not check branch permission on writes; unreachable baseline default; facts and constraints for the server-side enforcement feature"
tags: [orcs, access-control, acl, branch, security, transactions]
fileMatch: "**/access/operation/BranchAclOperations*,**/AbstractAccessControlService*,**/orcs/core/internal/access/**,**/TxCallableFactory*,**/TransactionEndpointImpl*,**/OrcsBranchImpl*,**/BranchEndpointImpl*"
---

# Branch Access Enforcement (Open Gap)

Branch ACL entries (`OSEE_BRANCH_ACL`) currently control what the **web UI** allows, not what the
server accepts. This doc records verified facts for the follow-up feature that adds server-side
enforcement. Update it when that feature lands.

## Verified Facts

- **No Write Check On Commits** - `POST /orcs/txs` (`TransactionEndpointImpl`) and the ORCS
  transaction code (`orcs.core/.../internal/transaction`) never call the access control service.
  Any authenticated client can write to any branch through the API regardless of its entries.
- **No Read Check** - nothing on the server rejects reads for a user whose branch permission is Deny. The web only turns off editing for them (`canWrite` is false), so a denied user can still load the branch's artifacts.
- **Few Server Callers** - the only server-side permission checks found are ATS `AtsStoreServiceImpl`
  (`hasArtifactPermission` WRITE for read-only display), `MimUserPreferenceEndpointImpl`
  (`hasBranchPermission`), and `AccessControlServiceImpl.isReadOnly`. None gate writes.
- **Unreachable Baseline Default** - `BranchAclOperations.getBranchPermission` intends "a baseline
  other than Common with no entries is READ", but tests `accessObject == null`.
  `BranchAccessObject.valueOf` never returns null, so that branch never runs and an entry-less
  branch of **any** type resolves to FULLACCESS via `AccessRankOperations.acquirePermissionRank`.
  This code is in `framework.core` and is shared by the server and the desktop (IDE) client.
- **Web Workaround** - `BranchEndpointImpl.getEffectiveBranchAccess` applies the baseline default
  itself (`isUnrestrictedBaseline`), so the web shows entry-less baselines as read-only while the
  IDE and other server checks still see FULLACCESS. This disagreement is intentional until
  enforcement lands; enforcement should move the rule into `BranchAclOperations` and delete the
  workaround.
- **Common Is Exempt** - `AccessStoreOperations.setPermission` refuses ACLs on Common. Common stays
  open to every user (ATS writes there); the web limits explorer edits on Common to Osee Admins in
  the UI only.
- **ACL Writes Are Cached** - the server's `AccessCache` is loaded once. All branch ACL writes go through `OrcsBranchImpl.setBranchPermission` / `removeBranchPermission` (and inherited copies on `createBranch`), which call `refreshBranchAccess(branch)`: the branch's rows are re-read and applied to the cache in place (adds and updates before removals), then the `access_changed` web event fires. The event is posted even if the refresh throws (the failure is logged), and a remove always refreshes and posts, even when it deleted no rows. The web set and remove endpoints write through `OrcsBranch.setBranchPermission` / `removeBranchPermission` instead of consulting the cache. If a refresh throws partway, `refreshBranchAccess` falls back to `reloadCache()` and rethrows, so a half-applied refresh never leaves a revoked subject with access. A refresh for a branch that no longer exists evicts its cached entries, and the refresh in createBranch is logged, not thrown. The IDE keeps the interface default (full reload). Readers of the cache maps are still unsynchronized, a pre-existing limitation. Branch purge (`AccessControlServiceImpl.removePermissions`) still deletes in SQL without a refresh; harmless because the branch is gone.
- **No System Creator Entry** - `createBaselineBranch` / `createProgramBranch` give the creator Full Access via `grantCreatorFullAccess`, except the system user (database setup). Setup used to leave OSEE System as a branch's only entry, which denies everyone else; it surfaced once the cache saw it (MIM working branches lost edit mode). Databases set up before this fix still have those rows and need a cleanup.
- **Web Roles** - in the web, listing, searching, and changing branch entries require **Osee Admin** (`BranchEndpointImpl.requireOseeAdmin`). The legacy `POST .../permission/...` endpoint used by the IDE keeps `isModifyAccessEnabled` (Osee Access Admin). Enforcement should settle on one rule for both.

## Constraints For The Enforcement Feature

- **Chokepoint** - enforce at the commit chokepoint every write path uses (see
  `TxCallableFactory` and `TransactionCommitTopic` in `docs/ai/web/sse-real-time.md`), not per
  endpoint, so REST, ATS, MIM, and internal writers are all covered.
- **Deny Blocks Reads** - Deny is the strongest setting, so it must block reading as well as writing: the server rejects branch reads (artifact, relation and search endpoints) with a 403 for a denied user, and the web hides the branch's content and shows an access-denied state instead of an empty or read-only view. Read, Write and Full Access still allow reading. The same system-user bypass, Common exemption and IDE decision below apply.
- **Required Bypasses** - the system user (`SystemUser.OseeSystem`) and server-internal jobs,
  database initialization (`OseeProperties.isInDbInit()`), and demo data population, which write
  to baselines before any entries exist.
- **Common** - writes to Common must keep working for all users.
- **IDE** - the IDE commits through the server too; decide whether its existing client-side checks
  and the server check must agree, and fix the shared baseline default in the same change.
- **Failure Mode** - reject with a 403 whose message names the branch and the missing permission,
  so web clients can surface it (the explorer already shows `uiService.ErrorText`).

## Tests To Add With Enforcement

- **Rejected Before Grant** - extend
  `web/apps/osee/playwright/specs/artifact-explorer/tests/branch-access-sse.e2e-spec.ts`: a write by
  the restricted user before the grant must fail. That spec currently proves UI gating only.
- **Deny Reads** - a denied user gets a 403 on artifact load, relation load and search for the branch, and the explorer shows the access-denied state; a user with Read can load but not edit.
- **Integration** - `BranchEndpointTest` / transaction endpoint tests for allowed, denied, Common,
  system-user, and db-init cases.

- **Multi-Server** - the access cache is per server. A peer receives the change as a server-to-server BRANCH_CHANGED event; ServerToServerEventListener calls efreshBranchAccess(branch) for ccess_changed and created events before rebroadcasting to its own SSE clients. A failed refresh is logged and leaves that peer stale until the next event. ACL changes made from the IDE emit no event and are not synced across servers.
- **Multi-Server Verified** - checked manually on two servers sharing one database and broker: an admin changing a user's access on server 1 updated that user's open explorer on server 2 live (editable or read-only) with no refresh. Not yet checked: IDE-originated ACL changes and a failed peer refresh.
