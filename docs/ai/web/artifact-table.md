---
summary: "Reusable Artifact Table component: loads artifacts by id list, sortable/filterable/resizable columns, live refresh, ctrl-click editing of every instance of an attribute with add/delete; first consumer is the Artifact Explorer multi-select 'Open in Table' tab"
tags: [artifact-table, artifact-explorer, attributes, reusable-component, tabs, transactions, column-preferences]
fileMatch: "**/shared/components/artifact-table/**,**/ple/artifact-explorer/**"
---

# Artifact Table

Status: implemented. Multi-select + "Open in Table" in the Artifact Explorer, default columns,
sort / reorder / resize, filter, live refresh, row windowing and ctrl-click editing are built.
Column customization (show/hide, saved layouts) is deferred to a later commit.

## Purpose

`ArtifactTableComponent` (`osee-artifact-table`) renders a set of artifacts (given a list of
artifact ids) as rows, with fields and attributes as columns. It is read-only unless opened in
an editable context (a working branch). It is not named "editor" because editing is an optional
mode, not its identity. Its first consumer is the Artifact Explorer, which opens it as a tab via
a context-menu action labeled **"Open in Table"**.

Location: `web/apps/osee/src/app/shared/components/artifact-table/`
Exported from: `@osee/shared/components` (`shared/components/public-api.ts`).

## Component API

```ts
artifactIds = input.required<string[]>();  // row set
editable = input<boolean>(false);           // false = read-only; true = ctrl-click editing allowed
branchId = input<string>();                 // optional override; defaults to UiService.id
viewId = input<string>();                   // optional override; defaults to UiService.viewId
```

`effectiveBranchId` = `branchId()` override if present, else `UiService.id`. A table with an
override keeps its own branch context regardless of the app's current branch. There are no
outputs: edits persist themselves through the transaction service.

Files:

- `artifact-table.component.ts/.html/.scss`: the component (one `styleUrl`, no `::ng-deep`, no `:host`).
- `artifact-table-column.ts`: `artifactTableColumn` type and `buildDefaultColumns`.
- `artifact-table-cells.ts`: pure cell helpers (`buildCell`, `cellMatchesFilter`, `cellTooltip`, instance ordering, `enrichAttributeInstance`, `createSeededAttribute`, `getSeededDefaultValue`). Not in a barrel.
- `artifact-table-rows.ts`: pure helpers `mergeRefetchedRows`, `computeRowWindow`, constants
  `ROW_HEIGHT` (32) and `OVERSCAN_ROWS`. Not in a barrel; import relatively.
- `attribute-edit-dialog/attribute-edit-dialog.component.ts`: the edit dialog.

## Data loading

- Rows are `artifactWithRelations` (`@osee/artifact-with-relations/types`) loaded with one
  `ArtifactLoaderService.getArtifact(branchId, artifactId, viewId)` call per id
  (`artifact-loader.service.ts` in `@osee/artifact-with-relations/services`; it lives in that
  feature, not the explorer lib, so `shared/` does not depend on a feature). There is no batch
  by-id endpoint; a batch endpoint is the recommended follow-up.
- The initial load is a `forkJoin` with a per-row `catchError`, so one failed artifact does not
  blank the table. A spinner shows while loading; `No artifacts to display.` shows for an empty id set.
- Valid attribute types per artifact type come from
  `ArtifactUiService.getArtifactTypeAttributes(typeId)` (`@osee/shared/services`), once per distinct
  artifact type. A failed type is omitted from the map (see "Metadata gating").

### Live refresh (SSE)

- Changes from `ArtifactChangeNotificationService.forBranch(branchId)` for the table's ids are
  buffered 100 ms (`bufferTime`), de-duplicated, and only those ids are refetched
  (`concatMap`) and merged into the current rows in `artifactIds` order (`mergeRefetchedRows`).
  A row whose refetch fails keeps its old value.
- `resync$` (SSE reconnect) reloads every row.
- Local saves feed the same stream through `emitLocalChange`, so the acting tab refreshes too.
- Sort, filter, column order and widths survive a refetch: `artifactTypeIds` has an `equal`
  function so a row refetch does not refetch type metadata, and the `columns` linkedSignal
  keeps the previous order for keys still present and appends new keys. An open edit dialog stays
  open (it reads the live row).
- Three sources reach the same `forBranch` filter, with no table-specific handling:
  - **This tab's own save**: `TransactionService.performMutation` -> `emitLocalChange`
    (`isLocal: true`). Only emitted once this tab receives the `/orcs/txs` response, so a save
    request must not be cancelled (see "Save requests outlive the dialog" below). The server's
    echo of it carries this tab's `originId` and is dropped by `OriginAwareEventStream`.
  - **Another tab of this browser**: the server broadcast reaches the SSE leader tab, which relays
    it over `BroadcastChannel`; its `originId` is the other tab's, so it passes.
  - **Another user / server session**: the server broadcast (`ArtifactChangeMessage`: `branchId`,
    `artifactIds`, `transactionId`, `changeTypes`, `changedAttributeTypeIds`, `originId`, all
    strings) is delivered the same way. The table only compares `branchId` and artifact id (both
    strings on both sides) and does not filter by view, change type or attribute type, so any
    attribute change on a shown row refetches it.
- **Verified by unit tests** (`artifact-table-live-refresh.spec.ts`, real
  `ArtifactChangeNotificationService`, faked SSE transport and loader): local, other-tab and
  other-user events (exact server shape, and the older shape without optional fields) update the
  visible cell; the own echo is ignored; other artifacts/branches are ignored; only the changed row
  is refetched; reconnect reloads all rows. `artifact-table-edit-refresh.spec.ts` drives a real
  dialog edit through `TransactionService` to `POST /orcs/txs` (HTTP faked) and asserts the cell.
- **Manually verified in a local run** (not automated): editing and saving attribute values from the
  table's edit dialog updates the cell, and a change made by another user in a different
  browser/server session updates the table cell. This is the end-to-end path the unit tests fake
  (server broadcast to another session's SSE connection, and the leader/follower `BroadcastChannel`
  relay).
- **Not executed by automation**: `playwright/specs/artifact-table/tests/artifact-table-real-time.e2e-spec.ts`,
  the two-user spec for the same path. It lists cleanly but has never been run.

## Default column model

Used for the `columns` signal. Content-first ordering adapted from the IDE mass editor, without
its audit or relation columns (candidates for the future column chooser).

1. **Name**, **Artifact Type**, **Artifact Id**: fixed, always shown, in that order.
2. **Populated attribute columns**: attribute types with a non-empty value on at least one
   row, ordered by population count (descending), then label. The count is per artifact: a type
   with three instances on one artifact counts once.
3. **Valid-but-empty attribute columns**: types valid for at least one row's artifact type but
   populated on none, ordered by label. Headers are dimmed.

Rules:

- A type appears in exactly one group. Empty string, null and empty array are not populated.
- `FIELD_ATTRIBUTE_TYPE_IDS` (in `artifact-table-column.ts`) excludes attribute types already shown
  as a fixed column; today that is the Name attribute (`ATTRIBUTETYPEIDENUM.NAME`).
- Columns are keyed by attribute type id; the label is the attribute name.
- In a mixed-type table a cell for an attribute that is not valid for the row's artifact type
  shows a muted dash and is not editable. A valid-but-empty cell is blank and editable. Before type
  metadata resolves, such cells render blank.

## Column interactions

All client-side, in-memory state (not persisted).

- **Sort**: `MatTableDataSource` + `MatSort`; each header is a `mat-sort-header` (asc, desc, none).
  `sortingDataAccessor`: `name` -> name, `type` -> typeName, `id` -> `Number(id)`, attribute
  columns -> the joined cell text. The sorted column header is tinted, primary-colored and bold, and its
  body cells get a lighter tint (`activeSort()` signal from `matSortChange`).
- **Reorder**: native HTML5 drag and drop on the header cells; the drop applies `moveItemInArray`
  to `columns`. CDK `cdkDropList` is not used because it did not register drops reliably on
  native `<table>` header cells. The dragged header dims and the target shows an insertion edge.
- **Resize**: a visible divider at each header's right edge with a 9px grab strip. Dragging
  captures the pointer and writes a pixel width (default 180, floored at the label-driven minimum)
  into the `widths` signal, one write per animation frame. Double-click a divider to auto-fit
  (drops the manual width). The handle stops propagation so it never sorts or starts a column drag.
- **Filter**: see Toolbar.

## Row density and windowing

- Rows are single-line and exactly 32px (`ROW_HEIGHT`), default text size, `table-layout: fixed`,
  cells clipped with an ellipsis and a `title` tooltip. The header is sticky (`position: sticky;
  top: 0` per header cell).
- **Windowing**: with hundreds of ids only the rows near the viewport are rendered. The table
  keeps one native `<table>` inside the existing `.artifact-table__scroll` container. `dataSource`
  (sort/filter) output is read with `toSignal(dataSource.connect())`; `windowedRows` is
  `[topSpacer?, ...slice, bottomSpacer?]` from `computeRowWindow` using `scrollTop` (coalesced to
  one update per animation frame) and `viewportHeight` (`ResizeObserver`, fallback 600). Spacer
  rows use a second `matRowDef` with `when: isSpacerRow` and a full-width `spacer` column.
  `cdk-virtual-scroll-viewport` is not used: its transformed wrapper breaks the sticky per-cell
  header and header/body column alignment. The window math assumes 32px rows.
- Sort and filter cover every row, not just the rendered window.

## Toolbar

A single row above the scroll container (the component owns its padding: `tw-p-4` sides, top and bottom).

- **Filter** (left): an outlined input (`Filter artifacts`) bound to `filterText`; the trimmed,
  lowercased value goes to `dataSource.filter`. The predicate is a case-insensitive substring
  match against name, type, id and every attribute cell's values (any instance matches). A clear (X) button resets it.
  If the filter is non-empty and matches no rows, the `<table>` stays mounted (so sort state is
  kept) and a message (`tw-p-4 tw-text-sm tw-opacity-50`) below it says to change or clear the filter.
- **Branch info** (right): an info icon button whose tooltip shows `Branch: {name} ({id})`; the name
  comes from `BranchInfoService.getBranch(effectiveBranchId)`.
- **Help button** (right): see Help.

Header cells are bold and use the page background (`--mat-sidenav-content-background-color`). The
background stays opaque because the header is sticky; a transparent one would show scrolled rows.

## Multi-instance attributes

Columns stay keyed by attribute type id (one column per type, never one per instance).
`attributeCellsByArtifact` is built once per data/metadata change (no per-cell scans in change
detection): `artifactId -> typeId -> artifactTableCell | null`, where
`artifactTableCell = { text, values, count }`. `null` is not-applicable; `EMPTY_CELL` is
valid-but-empty.
- **Cell display**: the non-blank instance values, in attribute-id order (compared numerically as
  strings, since ids can exceed `Number.MAX_SAFE_INTEGER`), joined with `"; "` in the single-line
  ellipsis cell. With more than one value a count badge (`tw-rounded-full tw-bg-background-hover`,
  default text size, `aria-label="N values"`) sits after the text and never clips. The tooltip
  (`title`) lists each value on its own line. A single value renders as before.
- **Separator edge cases**: `text` is display-only and is not escaped. Badge count, tooltip and
  filter use `values`, so a value containing `"; "` stays one value and the filter never matches
  across a boundary. Blank/whitespace-only instances are dropped.
- **Sort** uses `text`; **filter** matches if ANY value contains the filter.

## Editing (ctrl-click a cell)

`canEdit() = editable() && branchType() !== 'baseline'` (`branchType` from `UiService.type`).
The explorer sets `editable` from the branch type (`working` -> true) when opening the tab.

- **Gesture**: ctrl/cmd-click an editable cell. A plain click does nothing, so sorting and column
  interactions are unaffected. Editable cells are every attribute column except not-applicable
  cells, plus the fixed Name column (`editableTypeIdFor` maps it to `ATTRIBUTETYPEIDENUM.NAME`).
  Artifact Type and Artifact Id are not editable. Editable cells get a `context-menu` cursor and a
  hover tint (`isCellEditable`).
- **Metadata gating**: `metadataReady` is true once `getArtifactTypeAttributes` has resolved for
  every artifact type in the rows. Until then `isCellEditable` is false and `onCellClick` returns
  before opening anything, so no wrong widget is offered. A type whose metadata call failed stays
  unresolved, so editing stays unavailable (no error toast).
- **Dialog**: `AttributeEditDialogComponent` (a `MatDialog`, not a `MatMenu`, because menu panels
  did not carry themed surface/text tokens and were too small for the rich editors). It follows the
  mandatory dialog standards (title with icon, `tw-pt-4` content, stroked Done button) and provides
  `PendingAttributeValuesService` (editor-scoped). Title: edit icon, attribute type name, artifact
  name (the group header already shows the count).
- **Dialog data**: `{ artifactId, artifactName, applicability, typeId, template, row, branchId, viewId }`.
  `row` is a `Signal` over the table's live `data()` (`rowById`), the same signal SSE refetches and
  local saves write. The dialog derives its instances from it (filtered by type, ordered by id,
  enriched with the type template), so an add or delete updates the dialog and the table cell
  together with no extra subscription or request. `branchId` is also a `Signal` (the table's
  `effectiveBranchId`), read at each add, delete and save, so a tab repointed on rebaseline while
  the dialog is open moves the dialog's writes to the new branch instead of the retired one.
- **Dialog lifetime**: the dialog sits on the root overlay, so the table closes it in its
  `DestroyRef.onDestroy`. The explorer closes a table tab when its branch is committed, deleted or
  purged; without this the dialog would outlive the tab and keep writing to that branch (a purged
  branch fails with `ItemDoesNotExist: "BranchId ... does not exist"` from `/orcs/txs`). Closing
  still runs the flush below. A branch removed with no branch event (e.g. a database
  re-initialization) is not detected; the failed write shows the usual error text.
- **Single vs grouped**: grouped (shared `AttributeFieldGroupComponent`, header "Name (N)", editors
  with `showLabel=false`) when the type's multiplicity is ANY/AT_LEAST_ONE or more than one instance
  exists; otherwise one labelled editor. Rows track `attr.id` so editors keep focus across refetches.
- **Add**: an "Add Value" button shows only when `canAddAttributeInstance(template, count)` (shared,
  `attributes/constants/multiplicity-rules.ts`): EXACTLY_ONE/ZERO_OR_ONE only with 0 instances,
  ANY/AT_LEAST_ONE always. The new instance is seeded with the type default (token `value`, else
  `false`/`0`/`''` by store type, same as the explorer) and persisted with
  `modifyArtifactAndMutate(..., { add: [newAttr] }, branchId)`.
- **Delete**: every instance has the shared `AttributeDeleteButtonComponent`, always visible, no
  confirmation. Deletable per `isAttributeInstanceDeletable` (Name never; required types keep one);
  otherwise disabled with a reason tooltip. Persists with `{ delete: [attr] }` and the branch override.
- **Empty state**: zero instances shows "No values." and Add (when allowed). The dialog never opens
  a blank `id:'-1'` editor.
- **Busy guard**: add/delete disable from the click until the row's instance count changes (3 s
  fallback, cleared on error and destroy), so a second click cannot act on a stale count.
- **Editor**: the shared `PersistedArtifactAttributeEditorComponent` (the explorer's per-field
  auto-save editor), one per instance, switching widget by `storeType`. It persists through
  `CurrentTransactionService` (existing instance -> `set`, new `id:'-1'` instance -> `add`). It has an optional `branchId` input,
  bound to the dialog's live `branchId()` so edits target the table's current branch. The explorer's
  behavior is unchanged.
- **Flush on close**: text and markdown commit on a debounced blur, which a closing dialog would
  lose. The editor's public `saveNow()` flushes immediately, and the dialog calls it once on EVERY
  instance editor (`viewChildren`) from `beforeClosed()`, which fires for Done, backdrop click and
  Escape (Done only calls `close()`; flushing there too sent a duplicate save with the same gamma).
  Dirty and pending tracking is per instance id, so add/delete never touch other editors' unsaved
  edits; deleting an instance discards its own pending edit.
- **Save requests outlive the dialog**: the editor's save subscription is not tied to the editor's
  `DestroyRef`. Closing the dialog right after the flush used to cancel the `/orcs/txs` request; the
  server could still commit it, but this tab never saw the response, so no local change event was
  emitted and the server echo was dropped as this tab's own, leaving the cell stale.
- **Enumeration saves**: the editor's `mat-select` calls `onEnumChange` (atomic: mark dirty and save,
  like the boolean toggle). It used to call `onValueChange`, whose stale-commit guard drops commits
  from fields that are not already dirty; a select never marks itself dirty first, so every enum
  pick was dropped. This affected the explorer's attribute editor too.
- **Concurrent edit by another user**: the dialog uses the shared `ConflictController`
  (`@osee/shared/conflict-resolution`) on `forArtifact(branchId, artifactId)` filtered to its
  attribute type (or events without `changedAttributeTypeIds`). A remote (`!isLocal`) change while an
  instance editor is dirty sets `conflicted`: the dialog freezes the instances it shows at the
  pre-change row (`conflictBaseRow`) so the user's input stays visible, passes `conflicted` to each
  editor (saves and the blur commit are suppressed), shows `osee-conflict-resolution-banner`, and
  blocks Done, backdrop/Escape (`disableClose`), add and delete. The table cell updates to the
  other user's value as usual. Resolve opens the shared resolution dialog (fetches the row through
  `ArtifactLoaderService` on the live branch/view and commits with the branch override); Discard
  clears the edits and shows the latest row. A remote change with no unsaved input simply updates
  the dialog. Unit-tested in `artifact-table-edit-refresh.spec.ts`; the full resolve dialog flow is
  covered by the shared module's own specs, not re-tested here.
- **Attribute resolution**: `validAttributeType` carries the type's full attribute `template`;
  `resolveEditableTemplate` passes it (or the first existing instance's metadata) to the dialog.
- **Relocation**: the editor moved to `shared/components/persisted-artifact-attribute-editor/`
  (exported from `@osee/shared/components`) so `shared/` can reuse it without depending on the
  explorer. It imports its sibling widgets (`FocusLostInputComponent`, `MarkdownEditorComponent`) by
  relative path to avoid a self-referential barrel cycle.

## Help

The component registers topic `artifact-table` with `HelpTopicRegistryService` (content:
`web/apps/osee/src/assets/help/artifact-table/overview.md`) and renders `<osee-help-button>`. The
table carries `oseeHelpAnchor="artifact-table-header"`, and every registered section is anchored to it.
Registered sections mirror the markdown `##` headings: Branch context, Filtering, Columns, Sorting,
Reordering columns, Resizing columns, Editing a value, Attributes with multiple values, Large selections, Row density. Keep the
markdown, the `sections` list in `artifact-table.component.ts` and this doc in sync.

## Artifact Explorer integration

- **Selection service**: `ArtifactHierarchySelectionService` (root-provided) holds the selection
  shared by the recursive hierarchy: `toggle`, `selectRange`, `selectSingle`, `clear`, `isSelected`,
  `selectedIds`. It also owns the flattened visible order: each `ArtifactHierarchyComponent` level
  calls `registerLevel(levelKey, parentId, childIds)` and `unregisterLevel(levelKey)` on destroy, and
  `visibleOrder` walks depth-first from `/197818` (`HIERARCHY_ROOT_ID`) using `${levelKey}/${childId}`,
  descending only into expanded parents (`isExpanded(parentId, childId)`).
- **Path-keyed levels**: `levelKey` is a computed on the hierarchy component: the parent hierarchy
  component's `levelKey()` (found with `inject(ArtifactHierarchyComponent, { skipSelf: true, optional: true })`)
  plus `'/' + artifactId()`. Two live instances for the same parent id register under different
  keys and do not overwrite each other.
- **Click handling** (`onArtifactClick`): shift = range across the whole tree's visible order, ctrl/cmd
  = toggle, plain click = open the single artifact tab as before. Selected rows are highlighted. Esc
  clears the selection (`(keydown.escape)` in `artifact-explorer-sidebar.component.html`).
- **Context menu**: `ArtifactOperationsContextMenuComponent` has a client-only **Open in Table**
  item (not gated on branch editability). It opens the current selection, or the right-clicked
  artifact alone if that artifact is not selected; the label shows the count when more than one.
- **Tab type**: `artifactTableTab` (`tabType: 'ArtifactTable'`, `artifactIds`, `editable`) in
  `lib/types/artifact-explorer.ts`, part of the `tab` union and `TabType`.
  `ArtifactExplorerTabService.addArtifactTableTab(ids)` opens or focuses a table tab on the current
  branch/view, de-duplicates the id set order-insensitively per branch, titles it `Table (N artifacts)`,
  sets `editable` from the branch type, and uses the `table_chart` icon.
- **Tab rendering**: `artifact-tab-group.component.html` has `@case ('ArtifactTable')` rendering
  `<osee-artifact-table [artifactIds]="tab.artifactIds" [editable]="tab.editable" [branchId]="tab.branchId" [viewId]="tab.viewId" />`.
  The tab must bind its branch/view: without it the table follows the app's current branch, so dialog add/edit/delete
  would target whichever branch is current instead of the one the tab was opened on (and a tab repointed on rebaseline would not follow).

### Known limitations

- Selection is keyed by artifact id. An artifact shown in two places at once highlights in both,
  and a shift-range uses its first occurrence in `visibleOrder`.
- A top-level `osee-artifact-hierarchy` rendered by `artifact-hierarchy-relation-side` (not nested
  in another hierarchy component) gets key `/<id>`, is not reached from `/197818`, and does not
  contribute to `visibleOrder`.
- N requests load N artifacts (no batch-by-id endpoint).
- `FocusLostInputComponent` commits on blur through a `debounceTime`/`sample` chain. If Angular event
  coalescing were enabled in `main.ts`, `blur` and `focusout` could be handled in one change-detection
  pass and the commit dropped. The app does not enable it today. The `blurField` helper in
  `artifact-table-edit-refresh.spec.ts` runs change detection between the two events, so it would not
  catch this. Out of scope (shared component).
- The two-user Playwright spec (`artifact-table-real-time.e2e-spec.ts`) has not been executed by
  automation. The cross-user path was verified manually in a local run, not by this spec.

## Deferred work

- **Column customization**: show/hide columns, and persisted per-user and global layouts (order,
  widths, visibility, sort), modeled on `MimPreferencesService` + `ColumnPreferencesDialogComponent`
  and `ArtifactExplorerPreferencesService` (its `updateArtifactExplorerPrefs` currently sends empty
  `setAttributes` and must be extended to carry column config). A saved layout will override the
  default column model; absent one, the default model applies unchanged. An explicit `columns` input
  and an `artifactsSaved` output are possible additions with that work; neither exists today.
- **Batch editing**: edits are per cell and auto-saved. Batching many cells into one atomic
  transaction (`createTx` + `modifyArtifact` per artifact + `performMutation`) would give one commit
  and one undo point.
- **Batch load endpoint**: e.g. `POST /orcs/branch/{branch}/artifacts/byIds`.

## Tests

- Unit (Vitest): `artifact-table-cells.spec.ts`, `artifact-table-column.spec.ts`, `artifact-table-rows.spec.ts`,
  `artifact-table.component.spec.ts`, `artifact-table-live-refresh.spec.ts`,
  `artifact-table-edit-refresh.spec.ts`, `attribute-edit-dialog/attribute-edit-dialog.component.spec.ts`,
  and `lib/services/artifact-hierarchy-selection.service.spec.ts` in the explorer.
  `artifact-table-edit-refresh.spec.ts` uses real timers: under fake timers the focus-lost input's
  `toObservable`/`debounceTime`/`sample` chain never commits. Its `blurField` lets change detection
  run between `blur` and `focusout` (as Zone does per event in the app); if both are flushed in one
  pass the focus debounce can fire before the value debounce and the blur commit is lost.
- E2E (Playwright): project `Artifact Table Tests`, `playwright/specs/artifact-table/tests/artifact-table.e2e-spec.ts`
  (multi-select + Open in Table, sort, filter, ctrl-click edit and save, add/delete an attribute instance)
  and `artifact-table-real-time.e2e-spec.ts` (two users: a rename in one session updates the other's table).

## Conventions

Standalone component, `ChangeDetectionStrategy.OnPush`, signal inputs, `inject()` DI, new
control flow (`@if`/`@for`/`@switch`), Tailwind `tw-` classes, Boeing EPL header on every
new file. HTTP stays in services, never in the component. Export the component from the
`shared/components` barrel. See `docs/ai/web/web-coding-standards.md` and
`docs/ai/web/artifact-explorer.md`.
