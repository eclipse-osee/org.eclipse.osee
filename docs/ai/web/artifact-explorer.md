---
summary: "Artifact explorer architecture: layout, hierarchy, tabs, auto-saving editors, relations, history, path expansion, refresh patterns"
tags: [artifact-explorer, attributes, gamma, history, persisted-editors, relations, hierarchy, tabs]
fileMatch: "**/ple/artifact-explorer/**,**/ArtifactWithRelations*,**/artifact-with-relations/**,**/ple/branch-access/**"
summary: "Artifact explorer architecture: layout, hierarchy, tabs, URL state (panel + open tabs), auto-saving editors, relations, history, path expansion, refresh patterns"
tags: [artifact-explorer, attributes, gamma, history, persisted-editors, relations, hierarchy, tabs, url-state]
fileMatch: "**/ple/artifact-explorer/**,**/ArtifactWithRelations*,**/artifact-with-relations/**"
---

# Artifact Explorer

## Layout

The artifact explorer uses a VS Code-inspired layout with a vertical activity bar, collapsible side panel, and tabbed editor:

```
┌──┬─────────────────┬──┬────────────────────────────────────┐
│🌳│ Hierarchy Panel │▌▌│ Tab Group (Editor Area)             │
│🔍│                 │▌▌│                                     │
│🔀│ ┌─────────────┐ │▌▌│ ┌────────────────────────────────┐ │
│  │ │ Branch Pick │ │▌▌│ │ Tab Bar (draggable, closable)  │ │
│  │ ├─────────────┤ │▌▌│ ├────────────────────────────────┤ │
│  │ │ Active:     │ │▌▌│ │ Section Toolbar: 📝 ↔️ 🕒 ℹ️    │ │
│  │ │ • Hierarchy │ │▌▌│ ├────────────────────────────────┤ │
│  │ │ • Search    │ │▌▌│ │ Active Section Content         │ │
│  │ │ • Branches  │ │▌▌│ └────────────────────────────────┘ │
│  │ └─────────────┘ │▌▌│                                     │
└──┴─────────────────┴──┴────────────────────────────────────┘
 ↑          ↑          ↑
activity  panel    resize handle
  bar
```

- **Activity bar** — thin vertical strip (48px) on the far left with icon buttons for Hierarchy, Search, Branch Management. Clicking the active section toggles the panel closed; clicking a different section switches and opens.
- **Hierarchy panel** — 25% default width, resizable (15–50%) via accessible drag divider with keyboard support. Fully collapsible.
- **Editor area** — fills remaining space; holds the tab group.
- Connected via `CdkDropListGroup` for drag-and-drop between hierarchy and relations editor.

### Component: `ArtifactExplorerComponent`

Root component. Manages:
- Activity bar with `toggleSection(section)` — VS Code-style collapse/switch
- `panelCollapsed` / `panelWidthPercent` / `activeSection` signals
- Accessible resizable divider (`role="separator"`, `aria-orientation="vertical"`, keyboard ArrowLeft/ArrowRight) using `fromEvent` pattern
- `window:beforeunload` guard via `EditorDirtyService` (`@osee/shared/conflict-resolution`)
- Branch/view routing from `@Input()` setters → `UiService`
- Provides `ArtifactExplorerUrlStateService` (component-scoped) to keep open tabs in sync with the URL — see "Open tabs live in query params" below

#### Panel state lives in the `:panel` route param

The open panel is reflected in the route (`.../artifact/explorer/:panel`) for
deep-linking and reload: the param is the section name (`hierarchy` / `search` /
`branch`) when open, and a `collapsed` sentinel when closed. `toggleSection`
sets the signals and navigates within the `:panel` route family; a
`syncPanelFromRoute` effect maps the param back to the signals.

> **Always navigate within the `:panel` route — never back to the base path to
> "close".** The base path (`''`) and `:panel` are separate `loadComponent`
> routes, so navigating between them **re-creates** this component and resets
> `activeSection`/`panelCollapsed` to their defaults. That caused the panel to
> take two clicks to close (and search/branch to "reset to hierarchy"). Using the
> `collapsed` sentinel keeps every button a clean single-click toggle. Covered by
> Playwright in `state-persistence.e2e-spec.ts` (open/close in one click per
> section + switch-then-close).

#### URL state and carryover scope

Per `web-coding-standards.md` → "URL state and cross-page carryover", every URL
param the explorer uses has a declared scope. The top nav merges query params
into the next page's URL, so **page-local** params are removed when the explorer
is left.

| Param | Scope | Owner | Written when | Cleared when |
|---|---|---|---|---|
| `:panel` path segment (`hierarchy`/`search`/`branch`/`collapsed`) | page-local (path, cannot leak) | `ArtifactExplorerComponent` | activity-bar toggle | n/a (part of the route) |
| `branchType`, `branchId`, `view` | **shared** | `BranchRoutedUIService`, `ViewsRoutedUiService` | branch/view picker | picker change (`view` is dropped when the branch changes) |
| `tab` (repeated), `activeTab` | page-local | `ArtifactExplorerUrlStateService` | tab opened, closed, reordered, or selected | explorer left (`removeTabParamsOutsideExplorer`) or all tabs closed |

#### Open tabs live in query params

`ArtifactExplorerUrlStateService` (provided by `ArtifactExplorerComponent`)
mirrors the open artifact tabs into the URL so a reload or shared link reopens
them:

```
?branchId=570&view=-1&tab=a:570:200052&tab=a:3:200061&activeTab=a:3:200061
```

- `tab` repeats once per tab, in tab order. Each value is a tab key,
  `<prefix>:<segment>[:<segment>...]`, defined in
  `artifact-explorer-tab-key.ts`. Artifact tabs are `a:<branchId>:<artifactId>`
  (an artifact is unique per branch). Unknown prefixes and malformed keys are
  ignored.
- To add a tab type: add a `tabRef` member, a codec with a new prefix, a case in
  `toTabRef`, and a loader case in the URL service's `loadTab`. The compiler
  flags each missing piece. Never change or reuse a prefix; a new format gets a
  new prefix so old links still parse.
- `activeTab` is written only when more than one tab is open.
- Writes use `navigateByUrl(parsedTree, { replaceUrl: true })`: the parsed tree
  keeps the toolbar outlet, and `replaceUrl` keeps tab churn out of history.
- On load, each tab's artifact and branch are fetched, at most
  `RESTORE_CONCURRENCY` (6) tabs at a time. Each branch is fetched once per
  restore (`getBranchOnce`, `shareReplay` with `refCount: true`, so a hung branch
  request is cancelled once every tab waiting on it times out). The branch gives the tab's branch name
  and editability. Like the hierarchy and search, baselines (`branchType ===
  '2'`) are read-only. Because the branch id comes from the URL, a restored tab is
  also read-only when its branch is archived or not in a live state (`branchState`
  CREATED `'0'` or MODIFIED `'1'`), e.g. committed or deleted. The server's
  artifact payload has no `editable` flag; the client sets it. A tab still loading after
  `RESTORE_TAB_TIMEOUT_MS` (30 s) counts as failed, and the whole restore ends at
  `RESTORE_TOTAL_TIMEOUT_MS` (60 s), keeping the tabs loaded by then. Because
  loads run a few at a time, per-tab timeouts alone could hold back URL sync for
  minutes. Tabs that fail to load are dropped with one error message.
- Tabs already open in memory (the tab service is a root singleton) are kept as
  they are; only the link's tabs that are not open are loaded, and they are
  placed around the open ones in link order. This resumes a restore cut off by
  leaving the explorer. Trade-off: Back to an older explorer URL reopens tabs it
  names that were closed since.
- URL input is validated: ids must be canonical (`0` or no leading zeros, so one
  artifact has one key) and at most 19 digits (ids are 64-bit), and a `view` that
  is not a view id falls back to `-1`.
  The same `fitTabKeys` limits used for writing (below) are applied to incoming
  keys, so a crafted link can trigger at most `MAX_URL_TABS` × 2 requests;
  dropped keys are counted in the error message.
- Restored tabs appear one by one as they load (`addRestoredTab`), each placed
  after the restored tabs that come before it in the link, so a slow tab does not
  hide the others. Tabs the user opens meanwhile are kept as they are, a tab they
  already opened is not added twice, and a restored tab they close is not brought
  back. The link's `activeTab` is selected only while every open tab is one the
  link names and the selection has not changed since the restore started. URL
  writes resume once the whole restore finishes.
- URL writes ignore a rejected navigation: the URL stays as it was, and the next
  tab change retries the write.
- Limits: at most `MAX_URL_TABS` (50) tabs, and tab keys share a
  `MAX_TAB_PARAM_LENGTH` budget (4000 chars) to stay under common ~8 KB
  proxy/server URL limits. `fitTabKeys` keeps keys in tab order while they fit
  both limits; a key that doesn't fit
  stays open but is left out of the URL, and a snackbar says so once per change
  in the omitted set. Large multi-artifact tabs (e.g. a future table tab) get
  this for free; compression or a server-saved selection under a new prefix are
  the upgrade paths if real selections exceed it.
- Leaving the explorer drops `tab`/`activeTab` from the next page's URL (the top
  nav merges query params; branch params are meant to carry over, tab params are
  explorer-only). Tabs stay open in memory and are written back on return; Back
  returns to the explorer URL with its tabs. Exception: if the explorer is left
  while a link's tabs are still loading, the params are kept (the unloaded tabs
  exist only in the URL), so Back loads the ones still missing. The explorer re-creating itself
  (base path <-> `:panel`) is not treated as leaving.
- Covered end to end by `tab-url-state.e2e-spec.ts` (write/reload, cross-branch
  link, close-all, bad keys, leaving the explorer, branch-scoped hierarchy
  highlight).
- Plain readable params, not a hash: ids are short, the URL stays debuggable,
  and nothing needs a server-side store. One `view` param applies to all
  restored tabs.

## Visual Design

### Background colors

The artifact explorer uses a **two-tone system** — one base background for all surfaces, with borders and shadows providing separation:

| Surface | Class | Purpose |
|---------|-------|---------|
| Base (everything) | inherited (no explicit bg) | Activity bar, hierarchy panel, tab bar, toolbar, editor content — all the same color |
| Hover highlight | `hover:tw-bg-background-hover` | Unified hover fill for list items in hierarchy/relations (matches Material icon button hover) |

There are no competing grey shades between adjacent areas. Separation is achieved via:
- `tw-border-*-background-hover` borders between activity bar, panel, and editor
- `tw-shadow-[0_2px_4px_-1px_rgba(0,0,0,0.2)]` (light mode) / `dark:tw-shadow-[0_4px_6px_-1px_rgba(0,0,0,0.4)]` (dark mode) beneath the branch picker and editor toolbar

### Hover & interaction states

- **Hierarchy rows**: full opacity text, `hover:tw-bg-background-hover` background highlight. No dimming.
- **Relations rows**: same treatment — full opacity, background highlight on hover.
- **Expanded state**: indicated only by the rotated chevron and visible children. No background or border accent.
- **Activity bar icons**: `tw-opacity-60` inactive, blue accent when active section matches.
- **Tab close (×)**: hidden by default, appears on tab hover, neutral grey background on × hover.

### Spacing: expandable list rows

All expandable rows (hierarchy tree, relation types, relation sides) follow the same spacing:

| Element | Spacing | Class |
|---------|---------|-------|
| Row left padding | 16px | `tw-pl-4` |
| Chevron → Icon | 4px | `tw-pl-1` |
| Icon → Text | 6px | `tw-pl-1.5` |
| Row vertical padding | 4px top/bottom | `tw-py-1` |
| Child indent | 32px | `tw-pl-8` |

### Toolbars

Two toolbar variants, both using `mat-icon-button` with 24px icons:

| Toolbar | Orientation | Width/Height | Class | Icons |
|---------|-------------|--------------|-------|-------|
| Activity bar | Vertical | 48px wide (`tw-w-12`) | Fixed left strip, full height | Section switches (hierarchy, search, branch) |
| Section toolbar | Horizontal | 40px tall (Material `mat-icon-button` default) | Sticky top, full width | Panel actions (attributes, relations, history, info) |

Both toolbars:
- Use `tw-gap-1` between buttons
- Active icon: `tw-text-osee-blue-7 dark:tw-text-primary`
- Inactive icon: `tw-opacity-60`
- All buttons have `aria-label` and `matTooltip` for accessibility

## Hierarchy Panel

### Component: `ArtifactHierarchyPanelComponent`

Receives `activeSection` as an input from the parent (driven by the activity bar). Contains three sections shown/hidden via `[class.tw-hidden]`:
1. **Hierarchy** (🌳) — recursive tree via `ArtifactHierarchyComponent`
2. **Search** (🔍) — `ArtifactSearchComponent` with advanced filters
3. **Branch Management** (🔀) — `BranchManagementPanelComponent`

Always visible at top: `BranchPicker` + `CurrentViewSelector` (if PLE branch).

### Component: `ArtifactHierarchyComponent` (recursive)

Each instance renders one level of the tree. Key behavior:

- **Data loading**: `GET /orcs/branch/{id}/artifact/{id}/children` — lightweight payload (id, name, icon, typeId, gammaId, applicability, operationTypes). No attributes/relations.
- **Refresh**: `combineLatest([paths, branchId, viewId, uiService.update])` with `debounceTime(100)` prevents request spam.
- **Expand/collapse**: Managed by `ArtifactHierarchyArtifactsExpandedService` (signal-based; resets on branch/view change).
- **Path-driven expansion**: `ArtifactHierarchyPathService` calls `GET .../getPathToArtifact` and expands all parent→child pairs along returned paths. Used by "Show in Hierarchy" from search.
- **Context menu**: Right-click (or Shift+F10 / Menu key) opens `ArtifactOperationsContextMenuComponent` (create child, delete, publish). That component **owns its `<mat-menu>`** (exposed as `menu()`); the hierarchy sets it on its hidden trigger and opens it after the next render. Keep `mat-menu-item`s written directly inside that `<mat-menu>`: MatMenu finds items with a content query, so items in another component's view are invisible to arrow-key navigation. Because the trigger is hidden, the hierarchy restores focus itself (`restoreContextMenuFocus`, re-finding the row by `data-artifact-row`) and skips it when focus already moved, e.g. into a dialog. A keyboard-opened menu reports 0,0, so it is anchored to the row. Covered by `keyboard-access.e2e-spec.ts`.
- **Drag**: Each artifact row is `cdkDrag` for drop into relations editor.
- **Tab open**: Double-click (or single click) calls `tabService.addArtifactTab(artifact)`.
- **Open highlight**: a row is shown in the primary color when `tabService.isArtifactOpen(hierarchyBranchId, artifactId)` is true, i.e. the artifact is open **on the branch the hierarchy is showing**. The same artifact open on another branch does not highlight (ids repeat across branches).

### Expand State Service: `ArtifactHierarchyArtifactsExpandedService`

Signal-based tree expansion tracking:
- Stores `Array<{ artifactId, childArtifactIds[] }>` — maps parent → expanded children
- `expandArtifact(parentId, childId)` / `collapseArtifact(parentId, childId)` / `isExpanded(parentId, childId)`
- Auto-clears on branch or view change via `linkedSignal` + `effect`

### Path Service: `ArtifactHierarchyPathService`

- `navigateToArtifact(id)` — clears all expansion, fetches path, expands from root to target
- `updatePaths(id)` — fetches path without clearing existing expansion
- Path response is `string[][]` (multiple paths if artifact has multiple hierarchy parents; each path is target→root order)

## Tab System

### Service: `ArtifactExplorerTabService`

Manages open editor tabs:
- `tabs` — a `signal<tab[]>`. A `branchChanges$` subscription (`BranchChangeEventService`) closes tabs on branches that are `committed`/`deleted`/`purged` (`removeTabsByBranchId`) and re-points them on `rebaselined` (`repointTabsToBranch`) — all via the SSE branch-event path (GET-on-notify)
- `addArtifactTab(artifact)` — deduplicates by artifact ID + branch; focuses existing tab if already open
- **An artifact is identified by branch + artifact id.** Ids repeat across branches, so every
  artifact lookup takes both: `isArtifactOpen(branchId, artifactId)` (hierarchy highlight,
  search dedupe), `removeArtifactTab(branchId, artifactId)` (after a delete on that branch),
  `updateTabTitle(branchId, artifactId, newTitle)` (after a rename). Matching on id alone
  highlighted, closed, or renamed same-id tabs on other branches.
- `removeTabByTabId(tabId)` — closes exactly one tab (user close)
- `buildArtifactTab(artifact, branchId, branchName, viewId)` — builds a tab; `addArtifactTabOnBranch` uses the current branch name, URL restore passes each tab's own branch name
- `restoreTabs(tabs, selectedIndex)` — replaces all tabs at once (URL restore); the index is clamped into range
- `onTabDropped(event)` — reorder tabs via `CdkDragDrop`
- Tabs are draggable and closable (with dirty guard)
- Tab names truncate at 20 characters with `...` and show a tooltip with the full name on hover

### Type: `tab` (currently just `artifactTab`)

`TabType` also lists `'ChangeReport'` and `'MarkdownEditor'`, but no such tabs exist yet. A new tab type needs a URL key codec (see "Open tabs live in query params").

```typescript
type artifactTab = {
  tabId: string;
  tabType: 'Artifact';
  tabTitle: string;
  artifact: artifactWithRelations;
  branchId: string;
  branchName: string;
  viewId: string;
};
```

## Editor (per-tab content)

### Component: `ArtifactEditorComponent`

Renders one artifact tab. Has a sticky section toolbar with four sections (hidden/shown via `[class.tw-hidden]` to preserve state):

| Section | Icon | Component |
|---------|------|-----------|
| Attributes | `edit_note` | `AttributesEditorPanelComponent` |
| Relations | `swap_horiz` | `RelationsEditorPanelComponent` |
| History | `history` | `ArtifactHistoryPanelComponent` |
| Info | `info_outline` | `ArtifactInfoPanelComponent` |

Sections use `[class.tw-hidden]` instead of `@if` so state (scroll position, form values) is preserved when switching.

## Attributes Editor

### Two-stage loading

1. **Hierarchy** returns no attributes (lightweight children).
2. **Editor tab** uses `httpResource` to fetch full artifact via `/related/direct?includeRelations=false`.

### Component: `AttributesEditorPanelComponent`

- Fetches attributes via `httpResource` keyed on `(branchId, artifactId, viewId)`
- Shows applicability dropdown (if PLE branch) via `PersistedApplicabilityDropdownComponent`
- Renders per-attribute editors sorted and tracked by `typeId`

### Component: `PersistedArtifactAttributeEditorComponent`

Each attribute field auto-saves independently. Template switches on `attr().storeType`:

| storeType | Widget | Save trigger |
|-----------|--------|-------------|
| `Boolean` | `MatSlideToggle` | Immediate on toggle |
| `Enumeration` | `MatSelect` with `enumOptions` | On selection change |
| Default (String/Int/Long/Date) | `FocusLostInputComponent` | On blur |
| Name=`Markdown Content` | `MarkdownEditorComponent` | On `focusout` of wrapper |

Save mechanism:
```typescript
currentTxService.modifyArtifactAndMutate(comment, artifactId, applicability, {
  set: [updatedAttr]   // existing attribute (id/gammaId != '-1')
  // OR
  add: [newAttr]       // new attribute (id === '-1' && gammaId === '-1')
})
```

Guards against redundant saves via `previousValue` signal (skips if value unchanged).

### Dirty Tracking: `EditorDirtyService` (from `@osee/shared/conflict-resolution`)

- `markDirty(key)` / `markClean(key)` — tracks editors with unsaved input
- `hasDirtyEditors()` — used by `window:beforeunload` and tab close guard
- `hasDirtyEditorsForEntity(id)` — prefix match on `${id}-`; used to skip reload-while-dirty
- Key format: `${artifactId}-${attributeId}`
- Shared, root-provided. (The former artifact-explorer `ArtifactEditorDirtyService` facade was removed in favor of this shared service.)
- `PersistedArtifactAttributeEditorComponent` calls `markDirty` on focus-in/input and `markClean` after successful save or on `ngOnDestroy`

## Edit Access

`ArtifactExplorerEditAccessService` is the single rule for whether the explorer allows edits (attributes, relations, create/delete, publish). It never decides from branch type alone:

- **Server permission first** - it reads `GET /orcs/branches/{id}/access/effective` (`canWrite`, `canModifyAccess`). No `canWrite` means read-only, with the reason shown in tooltips. A failed or still-loading lookup is read-only. **This is UI gating only:** the server does not yet check branch permission on `POST /orcs/txs`, so entries do not stop API writes. See `docs/ai/orcs/branch-access-enforcement.md`.
- **Common branch** - the server leaves Common open to every user (ATS needs that) and rejects ACLs on it, so the explorer additionally requires the `OSEE_ADMIN` role there. This is UI policy only.
- **Baseline branches** - read-only unless a branch entry grants write, so granting access on the Branch Access page makes a baseline editable in the explorer. This default is applied by `getEffectiveBranchAccess` (web-only), **not** by the shared `BranchAclOperations` (whose baseline default is unreachable, so the IDE and other server checks still see an entry-less baseline as full access).

Editability is **live and per branch**. `editableFor(branchIdSignal)` backs every open editor tab (attributes, toolbar, relations), keyed on the tab's own branch; the context menu reads the selected branch. The tab's `artifact.editable` snapshot no longer gates anything. When a branch's ACL changes, the server emits an `access_changed` branch event, `BranchAccessService.watchEffectiveAccess` re-reads `/access/effective` (one shared fetch per branch), and open views flip read-only/editable with no reload. The same stream also re-reads after an SSE reconnect.

## Branch Access Page

`/ple/branch-access?branchId=&branchType=` (navigator and Branch Management) shows the user's own access to everyone. Listing entries, searching users/groups, and changing entries **require the Osee Admin role** (`requireOseeAdmin` in `BranchEndpointImpl`); `canModifyAccess` is `isOseeAdmin()` and is false on Common. Osee Access Admin does **not** grant this in the web. The header help button opens topic `branch-access` (`assets/help/branch-access/overview.md`); keep it in sync with these rules.

- **Permission choices** - Read, Write, Full Access, Deny. `AccessCache` skips USER_LOCK for branches, so Lock is not offered, and the PUT .../acl/{subject}/{permission} endpoint rejects Lock and None with a 400; an entry set elsewhere is still shown as is.
- **Confirmation** - remove always confirms; lowering a permission confirms when it is the user's own entry or the last Full Access entry (`BranchAccessConfirmDialogComponent`). Adding a user or group that already has an entry goes through the same change path, so it confirms the same way.
- **Errors** - short text via `setErrorTextAndDetails`, server details summarized by `summarizeServerError` (`@osee/shared/utils`).

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/orcs/branches/{id}/access/effective` | Current user's permission, `canWrite`, `canModifyAccess` (open to all) |
| GET | `/orcs/branches/{id}/acl` | ACL entries (Osee Admin) |
| PUT | `/orcs/branches/{id}/acl/{subject}/{permission}` | Add or change an entry (Osee Admin) |
| DELETE | `/orcs/branches/{id}/acl/{subject}` | Remove an entry; idempotent (Osee Admin) |
| GET | `/orcs/branches/acl-subjects?filter=` | Search groups and users, max 50 each (Osee Admin) |

The older `GET /orcs/branches/{id}/access` is unchanged. The older `POST .../permission/{permission}/{subject}` is used by the desktop client, so it keeps the IDE's rule (`isModifyAccessEnabled`: Osee Access Admin, or Full Access on a branch with entries) and now also validates the subject and rejects Common. Like every branch ACL write it goes through `OrcsBranchImpl`, which refreshes the branch's cache entries (`refreshBranchAccess`, in place) and fires `access_changed`.

## Relations Editor

### Component: `RelationsEditorPanelComponent`

- Fetches full artifact with relations via `getartifactWithRelations(branch, artifact, view, includeRelations=true)`
- Refresh via `repeat({ delay: () => uiService.updateArtifact.pipe(filter(id => id === artifact)) })`
- Expandable relation groups per relation type / side
- **Drop target** (one `cdkDropList` per relation side, tagged `oseeRelationDropList`): dragging an artifact from the hierarchy tree or a search result creates a relation. Sides register their list **instances** in `RelationDropListRegistryService`, and the drag sources bind `[cdkDropListConnectedTo]` to that list. Do not connect by string id: all sides share `id="relationList"` and CDK resolves a string id to only the first match, so every other side silently refuses drops. A drop on a read-only artifact shows the reason via `uiService.ErrorText`. The search list is a drag source only (it rejects drops), uses a fixed-size `*cdkDragPreview` (its row is `size-full`, which otherwise makes the clone viewport-sized), and is not connected to markdown editors because search results carry no type id for the image-embed decision.
- **Delete relation**: opens `RelationDeleteDialogComponent`, calls `currentTxService.deleteRelationAndMutate()`
- **Open related artifact**: click calls `tabService.addArtifactTabOnBranch()`

### Cross-tab refresh on delete

When an artifact is deleted from the hierarchy:
1. Tab for the deleted artifact is closed
2. Expand state for the deleted artifact is collapsed
3. All remaining open artifact tabs receive `uiService.updatedArtifact = tab.artifact.id` — this triggers their relations panels to refetch (removes stale references to the deleted artifact)
4. `uiService.updated = true` triggers hierarchy children refetch

## Artifact History

### Backend endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/orcs/branch/{id}/artifact/{id}/history?pageNum=N&count=M` | Paginated change history |
| GET | `/orcs/branch/{id}/artifact/{id}/latestTransaction` | Latest tx details |
| PUT | `/orcs/branch/{id}/artifact/{id}/revert` | Revert to state before latest tx |

### Component: `ArtifactHistoryPanelComponent`

- Uses `httpResource` with pagination signals (`currentPage`, `pageSize`)
- Groups changes by transaction ID into `historyGroup[]` (txId, comment, date, changes)
- Sorted most-recent-first
- Click row → opens `ArtifactHistoryDiffDialogComponent` showing before/after values
- "Revert" in dialog calls the revert endpoint, triggers `uiService.updated = true` on success

### Types

```typescript
type artifactHistoryResult = {
  changes: artifactHistoryEntry[];
  transactions: Record<string, transactionInfo>;
};

type artifactHistoryEntry = {
  changeType: string;
  itemId: string;
  itemTypeId: string;
  artId: string;
  baselineVersion: changeVersion;
  currentVersion: changeVersion;
  destinationVersion?: changeVersion;
  netChange?: changeVersion;
  synthetic: boolean;
};

type transactionInfo = { id: string; comment: string; timestamp: number };
```

## Refresh / Update Patterns

| Signal | Source | Consumers |
|--------|--------|-----------|
| `uiService.updated` (boolean) | Mutations, creates, deletes | Hierarchy `children$` (via `uiService.update` startWith+combineLatest) |
| `uiService.updatedArtifact` (string ID) | Relation add/delete, attribute save, cross-tab delete | Relations panel `artWithRelation$` (via `repeat` + `filter(id === artifact)`) |
| `httpResource` reload | Signal dependency changes (branchId, artifactId, viewId) | Attributes panel, history panel |

## Attribute Type

The entire web uses ONE attribute type from `@osee/attributes/types`:

```typescript
attribute<T, U extends ATTRIBUTETYPEID>
```

Optional metadata fields (`name?`, `storeType?`, `multiplicity?`, `gammaId?`, `enumOptions?`) are populated by the artifact explorer API but absent in MIM responses. Do NOT use `Required<attribute<T,U>>` — it conflicts with optional metadata.

## Java Serialization

`ArtifactWithRelations` uses `AttributePojo<String>` for all attributes. The `toStringPojo` method coerces non-string values (enums, booleans) to strings via reflection (`getName()` fallback). `AttributePojo` exposes `getName()`, `getStoreType()`, and `getMultiplicity()` getters from `AttributeTypeToken`.

## Key Files

| Purpose | Path |
|---------|------|
| Root component | `web/.../artifact-explorer/artifact-explorer.component.ts` |
| Hierarchy panel | `web/.../hierarchy/artifact-hierarchy-panel/` |
| Recursive tree | `web/.../hierarchy/artifact-hierarchy/artifact-hierarchy.component.ts` |
| Context menu (create/delete/publish) | `web/.../hierarchy/artifact-operations-context-menu/` |
| Expand state service | `web/.../services/artifact-hierarchy-artifacts-expanded.service.ts` |
| Path service | `web/.../services/artifact-hierarchy-path.service.ts` |
| Tab service | `web/.../services/artifact-explorer-tab.service.ts` |
| URL state service (open tabs ↔ URL) | `web/.../services/artifact-explorer-url-state.service.ts` |
| Tab key format (per-type codecs) | `web/.../services/artifact-explorer-tab-key.ts` |
| URL state e2e | `web/apps/osee/playwright/specs/artifact-explorer/tests/tab-url-state.e2e-spec.ts` |
| HTTP service | `web/.../services/artifact-explorer-http.service.ts` |
| Dirty tracking service | `web/.../services/artifact-editor-dirty.service.ts` |
| Editor component | `web/.../editor/artifact-editor/artifact-editor.component.ts` |
| Attributes panel | `web/.../editor/attributes-editor-panel/attributes-editor-panel.component.ts` |
| Per-field editor | `web/.../editor/attributes-editor-panel/persisted-artifact-attribute-editor/` |
| Relations panel | `web/.../editor/relations-editor-panel/relations-editor-panel.component.ts` |
| History panel | `web/.../editor/artifact-history-panel/artifact-history-panel.component.ts` |
| History diff dialog | `web/.../editor/artifact-history-panel/artifact-history-diff-dialog/` |
| Info panel | `web/.../editor/artifact-info-panel/artifact-info-panel.component.ts` |
| Tab type | `web/.../types/artifact-explorer.ts` |
| History types | `web/.../types/artifact-history.ts` |
| Attribute type definition | `web/apps/osee/src/app/attributes/types/attribute.ts` |
| Artifact with relations type | `web/apps/osee/src/app/artifact-with-relations/types/artifact-with-relations.ts` |
| Java ArtifactWithRelations | `plugins/org.eclipse.osee.framework.core/.../ArtifactWithRelations.java` |
| Java AttributePojo | `plugins/org.eclipse.osee.framework.core/.../AttributePojo.java` |
| Java ArtifactEndpointImpl | `plugins/org.eclipse.osee.orcs.rest/.../ArtifactEndpointImpl.java` |
| Java ArtifactHistoryResult | `plugins/org.eclipse.osee.orcs.rest.model/.../ArtifactHistoryResult.java` |
| Playwright tests | `web/apps/osee/playwright/specs/artifact-explorer/` |

## Playwright Test Architecture

Tests run **in parallel file-by-file** (each file is a worker). To prevent suites from interfering with each other, every test file creates its own isolated working branch via the REST API and purges it on teardown.

### Pattern (mandatory for all new test files)

```typescript
const BRANCH = 'AE <Suite Name> Tests';
let branchId: string;

test.describe('<Suite Name>', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ browser, request }) => {
    branchId = await createBranchViaApi(request, BRANCH);
    const page = await browser.newPage();
    await openBranch(page, BRANCH);
    await createArtifact(page, '<parent>', '<child>', '<type>');
    await page.close();
  });

  test.afterAll(async ({ request }) => {
    await purgeBranchViaApi(request, branchId);
  });

  test('should do something', async ({ page }) => {
    await openBranch(page, BRANCH);  // each test re-navigates (fresh page)
    // ...assertions
  });
});
```

### Rules

1. **One branch per file.** The branch name must be unique across all test files (prefix with `AE <Suite> Tests`).
2. **Serial mode required.** All files use `test.describe.configure({ mode: 'serial' })` because tests within a suite may depend on ordering.
3. **API-based branch creation in `test.beforeAll`.** Use `createBranchViaApi(request, BRANCH)` to create the working branch via the REST API. Then use `browser.newPage()` to open the branch and create test artifacts via the UI. Close the page when done.
4. **API-based branch cleanup in `test.afterAll`.** Always add `test.afterAll(async ({ request }) => { await purgeBranchViaApi(request, branchId); })` to permanently delete the test branch after the suite finishes. This prevents branch accumulation across test runs.
5. **Setup only what the suite needs.** Don't create artifacts that other suites need — each file is self-contained.
6. **Re-navigate in each test.** Each test gets a fresh page, so call `openBranch(page, BRANCH)` at the start of every test.
7. **No shared setup project.** The `playwright.config.ng.ts` "Artifact Explorer Tests" project depends only on the global "Setup" (database init). There is no intermediate setup project.
8. **Use helpers from `utils/helpers.ts`.** `createBranchViaApi`, `purgeBranchViaApi`, `openBranch`, `createArtifact`, `expandArtifact`, `searchAndOpenArtifact`, etc.
