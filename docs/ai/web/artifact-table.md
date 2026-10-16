---
summary: "Reusable Artifact Table component: load artifacts by id list, optional edit mode, future column customization; first consumer is the Artifact Explorer multi-select 'Open in Table' tab"
tags: [artifact-table, artifact-explorer, attributes, reusable-component, tabs, transactions, column-preferences]
fileMatch: "**/shared/components/artifact-table/**,**/ple/artifact-explorer/**"
---

# Artifact Table

Status: commit 1 implemented (multi-select + "Open in Table" + hard-coded columns). Column
customization and inline editing remain planned follow-ups. This doc is the plan of record.

## Commit 1 — as built

- Shared loader `ArtifactUiService` (`@osee/artifact-with-relations/services`,
  `artifact-ui.service.ts`) exposes `getArtifact(branchId, artifactId, viewId, includeRelations?)`.
  It lives in the `artifact-with-relations` feature (not the explorer lib) so `shared/` can
  depend on it without a `shared -> feature` cycle. The `@osee/artifact-with-relations/services`
  path alias already existed in the tsconfigs; the barrel (`index.ts` -> `public-api.ts`) was added.
- `ArtifactTableComponent` (`osee-artifact-table`, `shared/components/artifact-table/`,
  exported from `@osee/shared/components`). Signal inputs `artifactIds` (required), `editable`
  (default false, reserved — read-only for now), optional `branchId`/`viewId` overrides that
  default to `UiService`. Columns are **hard-coded**: Name, Artifact Id, Artifact Type
  (`['name','id','typeName']`), bound to top-level `artifactWithRelations` fields. Loads via
  `forkJoin` of one `getArtifact` per id; spinner while loading, empty state when none.
- `artifactTableTab` added to the `tab` union and `'ArtifactTable'` to `TabType`
  (`lib/types/artifact-explorer.ts`).
- `ArtifactExplorerTabService.addArtifactTableTab(ids)` builds/focuses a table tab on the
  current branch/view, dedupes order-insensitively per branch, titles it `Table (N artifacts)`,
  defaults `editable` from branch type; `getTabIcon` returns `table_chart` for the new type.
- `ArtifactTabGroupComponent` renders `@case ('ArtifactTable')` as `<osee-artifact-table>`.
- `ArtifactHierarchySelectionService` (root-provided) holds the shared selection set for the
  recursive tree: `toggle` (ctrl/cmd), `selectRange` (shift, anchor-based), `selectSingle`,
  `clear`, `isSelected`, `selectedIds`. It also owns the tree's **flattened visible order**:
  each hierarchy level calls `registerLevel(parentId, orderedChildIds)` (and `unregisterLevel`
  on destroy), and `visibleOrder` walks the registry depth-first from the hidden root
  (`197818`), descending into a parent only when it is expanded. This lets shift-range span
  the whole tree, not just one level.
- Hierarchy `onArtifactClick`: shift = range across the whole tree's top-to-bottom visible
  order (parents, children, siblings), ctrl/cmd = toggle, plain click = unchanged
  single-tab-open. Selected rows get a highlight.
- Context menu gained a client-only **"Open in Table"** item (not gated on branch
  editability). It opens the current multi-selection, or the right-clicked artifact alone
  when that artifact is not part of the selection.

### Known limitations (commit 1)
- Shift-range uses the tree's flattened visible order built from each level's registered
  child order. If the same artifact id is rendered in two expanded places at once (it keys
  the registry by its own id), the two registrations collide; the common single-placement
  case is unaffected.
- N requests to load N artifacts (no batch-by-id endpoint). See the proposal below.
- `editable` input is accepted but inline editing is not implemented; the table is read-only.

Below is the original design (plan of record for the remaining work).

## Purpose

A single reusable table component that renders a set of artifacts (given a list of
artifact ids) as rows, with attributes as columns. It has two modes controlled by one
input:

- **Read-only** (default) — view artifacts in a grid.
- **Editable** — edit attribute values inline; edits persist through the transaction service.

The component is deliberately **not** called a "mass editor" or anything with "editor" in
the name, because editing is an optional mode, not its identity. The component is
`ArtifactTableComponent` (`osee-artifact-table`). Its first consumer is the Artifact
Explorer, which exposes it as a tab opened via a context-menu action labeled
**"Open in Table."**

Column customization (per-user and global saved layouts) is a **planned follow-up**, not
part of the first commit. The design below reserves the seams for it so the later change
is additive.

## Scope by commit

### Commit 1 (this effort)
- `ArtifactTableComponent` in `shared/components/`, consumable as `@osee/shared/components`.
- Loads artifacts from a list of ids on the current branch/view.
- `editable` input flag toggles read-only vs. inline-editable cells.
- Explorer integration: multi-select (shift/ctrl) in the hierarchy, a context-menu
  "Open in Table" action, a new tab type, and tab rendering.

### Commit 2+ (future, out of scope here)
- Column chooser (show/hide columns). Click-to-sort, drag reorder, and resize are already
  built (see "Column interactions"); the chooser adds show/hide on top.
- Persist column layouts per-user and globally (order, widths, visibility, sort), modeled on
  the MIM column-preferences pattern and wired through the existing explorer preferences
  service. Today sort/order/width are in-memory client state only.

## Component API

Location: `web/apps/osee/src/app/shared/components/artifact-table/artifact-table.component.ts`
Selector: `osee-artifact-table`
Exported from: `web/apps/osee/src/app/shared/components/public-api.ts` (barrel `@osee/shared/components`)

### Inputs

```ts
// Signal inputs (Angular 21, standalone, OnPush).
artifactIds = input.required<string[]>();   // which artifacts to load (row set)
editable = input<boolean>(false);            // false = read-only, true = inline edit
branchId = input<string>();                  // optional override; defaults to UiService.id
viewId = input<string>();                    // optional override; defaults to UiService.viewId
columns = input<artifactTableColumn[]>();    // optional explicit column config (see below)
```

Rationale for `branchId`/`viewId` as optional overrides: most consumers (including the
explorer) operate on the current branch/view from `UiService`, so defaulting there keeps
call sites terse. Consumers that need a fixed branch (e.g. a diff or a report) can pass
explicit values. The component resolves `effectiveBranchId = branchId() ?? uiService.id`
via `computed`.

### Outputs

Commit 1 keeps editing self-contained (the component persists its own edits), so no
required outputs. Optional convenience output for consumers that want to react:

```ts
artifactsSaved = output<string[]>();  // artifact ids that were just persisted
```

## Data loading

- Reuse `ArtifactExplorerHttpService.getartifactWithRelations(branchId, artifactId, viewId, includeRelations)`
  which hits `GET /orcs/branch/{branch}/artifact/{artifact}/related/direct`.
- **There is no batch "get many artifacts by id" endpoint today.** Commit 1 loads N
  artifacts with N calls (forkJoin / per-row httpResource). This is acceptable for the
  typical selection size (handful to low dozens).
  - **Recommended follow-up:** propose a batch endpoint (e.g.
    `POST /orcs/branch/{branch}/artifacts/byIds` returning `artifactWithRelations[]`) to
    collapse N calls into one. Track as a known limitation, not a blocker.
- Loading should be signal-based (`httpResource` / `toSignal`) to match app conventions,
  with a loading state and per-row error handling (one failed artifact must not blank the
  whole table).

### Row model

Rows bind to `artifactWithRelations` (`@osee/artifact-with-relations/types`): `id`,
`name`, `typeId`, `typeName`, `icon`, `attributes: attribute<...>[]`, `editable`,
`applicability`. The table does not invent a new row type beyond a thin wrapper if sorting
metadata is needed.

### Columns

```ts
type artifactTableColumn = {
  key: string;          // 'name' | 'type' | 'id', or an attribute type id
  label: string;        // header text
  attributeTypeId?: `${number}`;  // present for attribute-backed columns
  editable?: boolean;   // per-column override; gated by the component-level editable flag
  visible?: boolean;    // default true; the future column chooser toggles this
};
```

- If `columns` is not supplied, the component derives the **default column model** below.
- Attribute columns are keyed by attribute **type id**; a cell reads the matching
  `attribute` from that row's `attributes[]`.

## Default column model

This is the model used when a consumer does not pass an explicit `columns` config. It is
adapted from the IDE client mass editor (`MassXViewerFactory` +
`SkynetXViewerFactory.getAllAttributeColumnsForArtifacts`), keeping that editor's
content-first ordering but dropping its always-on audit columns (last-modified by/date/txn/
comment, token, user groups, hierarchy index, markdown-html) and relation columns, which
are overload for a general-purpose table. Those remain candidates for the future column
chooser, not defaults.

### What the IDE does (reference)

The IDE builds the attribute column set as the **union across all selected artifacts**,
ordered: Name first, then attribute types that are *in use* (populated on at least one
artifact), then the remaining valid-but-empty attribute types. All are shown. The web model
keeps exactly this ordering idea and trims the rest.

### Default columns (in order)

1. **Name** — top-level field, always first, always shown.
2. **Artifact Type** — always shown; essential because a selection can span multiple
   artifact types, so each row needs to say which type it is.
3. **Artifact Id** — stable identifier, shown.
4. **Populated attribute columns** — one per attribute type that has a non-empty value on
   **at least one** selected artifact. Ordered by population count across the selection
   (descending), then alphabetically by label as a tiebreaker. This keeps the data-bearing
   columns on the left.
5. **Valid-but-empty attribute columns** — one per attribute type that is *valid* for at
   least one selected artifact's type but is populated on **none** of them. Ordered
   alphabetically by label. These sit to the right of the populated columns.

All columns are visible by default (the future chooser hides/reorders; it is not required
to reveal a valid field). This is choice **A + full valid set**: default to content-first,
but still surface every valid attribute as a right-side column rather than hiding empties.

### Rules and edge cases

- **De-dupe by attribute type:** a type appears in exactly one group. If it is populated on
  any artifact it goes in the populated group (4) and never also in group (5).
- **Exclude field-backed attribute types:** attribute types already shown as a fixed field
  column are not repeated as an attribute column. Specifically the **Name** attribute type
  (`ATTRIBUTETYPEIDENUM.NAME`) is skipped, since every artifact populates it and it is already
  the fixed Name column. The exclusion set (`FIELD_ATTRIBUTE_TYPE_IDS` in
  `artifact-table-column.ts`) is where any future field/attribute overlaps are added.
- **Populated** means: the row's `attributes[]` contains an attribute of that type id whose
  value is non-empty. Empty string / null / empty array counts as not populated. (Uses the
  `attribute` value, not merely attribute presence.)
- **Valid set source:** `artifactWithRelations.attributes` only lists attributes an
  artifact *has*, not its full valid set. The valid-but-empty group therefore needs the
  per-type valid attribute types, fetched via the shared
  `ArtifactUiService.getArtifactTypeAttributes(typeId)` (`@osee/shared/services`,
  `GET /orcs/types/artifact/{typeId}/attributes`), once per distinct artifact type in the
  selection and unioned. Columns 1-4 do not depend on this call, so the table renders them
  immediately and the empty group fills in when the metadata resolves.
- **Mixed-type cells:** a cell for an attribute type that is **not valid** for that row's
  artifact type renders as a visually distinct "not applicable" blank (e.g. a muted dash),
  separate from a valid-but-empty cell which renders as plain empty (and is editable once
  inline edit lands). This lets the user tell "no value" apart from "can't have this
  attribute."
- **Single-type selection** collapses naturally: Name, Type, Id, then that type's populated
  attributes, then its remaining valid attributes.
- **Label collisions:** attribute columns are keyed by type id (unique); the human label is
  the attribute `name`. If two types share a display name, the key still disambiguates them.

### Interaction with persistence (future)

The default model above is the fallback. When saved per-user or global column layouts land,
a present layout overrides the default; absent one, the default algorithm is used unchanged.
The default computation does not change when persistence is added.

## Column interactions (sort / reorder / resize) — as built

All three operate on the live column model and are client-only state for now (not yet
persisted; persistence will capture order + widths + sort alongside visibility).

- **Sort:** backed by `MatTableDataSource` + `MatSort`. Each header is a `mat-sort-header`
  (click cycles asc/desc/none, with the Material arrow indicator). A `sortingDataAccessor`
  maps a column key to its comparable value: `name` -> name, `type` -> typeName, `id` ->
  `Number(id)` (numeric sort), attribute columns -> the cell's display text. The active
  sorted column is highlighted beyond the arrow: the header gets a tint + primary color +
  bold (via the `aria-sort` attribute), and the body cells of that column get a lighter tint
  (`activeSort()` signal updated from `matSortChange`, bound as a per-cell class) so the
  ordering column reads top to bottom.
- **Reorder:** native HTML5 drag-and-drop on the header cells (each `<th>` is
  `draggable="true"` with `dragstart`/`dragover`/`drop`/`dragend`). On drop, the source and
  target column keys are resolved and `moveItemInArray` reorders the `columns` signal.
  `columns` is a `linkedSignal` seeded from the computed default column set, so a reorder
  persists while the selection is unchanged but re-seeds when the artifact set changes.
  Feedback: the dragged header dims (`--dragging`), the hovered target shows a colored
  insertion edge (`--drop-target`).
  - Native DnD is used instead of CDK `cdkDropList`/`cdkDrag`: CDK's drop list measures
    element rects assuming flex/flow layout and did not register drops reliably on the native
    `<table>` header cells. Native DnD does not depend on that layout measurement.
- **Resize:** each header's right edge carries a **visible column divider** that doubles as
  the affordance; a slightly wider (9px) grab strip (`artifact-table__resize`) straddles that
  divider. Dragging captures the pointer and writes a per-column pixel width into a `widths`
  signal (`Map<key, px>`, default 180, floored at the column's label-driven min width so a
  name never clips). Writes are coalesced to one per animation frame. Width/min/max are bound
  on both header and body cells. A hover/active accent guide line marks the divider while
  resizing. **Double-click** a divider to auto-fit: the manual width override is dropped and
  the column falls back to its label-min width. The handle stops propagation so resizing never
  triggers a sort or a column drag.
  - Body cells carry a faint right border and headers a crisper one, so the grid reads as
    resizable columns and alignment is visible top to bottom.

## Row density — as built

Rows are deliberately compact to maximize how many are visible: `table-layout: fixed`,
28px row height, 12px cell text, and single-line cells (`white-space: nowrap; overflow:
hidden; text-overflow: ellipsis`) bounded by the column width. Truncated content is still
readable via a `title` tooltip on the cell. This is why resize matters: narrowing a column
simply clips its text with an ellipsis rather than wrapping or growing the row.

## Toolbar: filter + branch context + help — as built

A single-row toolbar sits above the scroll container (so it stays visible while the table
body scrolls, alongside the separately-sticky header row). The component owns all toolbar
spacing (`tw-pt-4 tw-pb-4 tw-pl-4 tw-pr-4`); the tab wrapper adds no padding. Left to right:

- **Filter bar (left):** an outlined `matInput` bound to a `filterText` signal; an effect
  pushes the trimmed, lowercased value into `dataSource.filter`. The `filterPredicate`
  matches the term as a case-insensitive substring against the fixed fields (name, type, id)
  and every attribute cell's precomputed display text (reusing `attributeCellsByArtifact`, so
  filtering does not re-scan raw attributes). A clear (X) suffix button resets it. The field
  is a capped width (`.artifact-table__filter`: `width: 280px; max-width: 50%`), not
  full-width; a flex spacer separates it from the right-aligned buttons.
- **Branch context (right):** an info (`info_outline`) icon button whose tooltip shows
  `Branch: {name} ({id})`. This surfaces the component's stored branch context. The branch
  name is resolved from the effective branch id via `BranchInfoService.getBranch(id)`
  (`@osee/shared/services`) as a `toSignal`, falling back to empty on error or a sentinel id.
  "Effective branch" = the `branchId` input override if present, else the current branch from
  `UiService` — so once an override is passed, the table keeps its own branch context
  independent of the app's current branch.
- **Help button (right):** see below.

### Column header styling

Header cells are bold (`font-weight: 600`) and use the **same page background** as the rest
of the view (`--mat-sidenav-content-background-color`) rather than a distinct shade. The
background is kept opaque (not transparent) because the header is `position: sticky` — a
transparent header would let scrolled body rows bleed through.

## Help — as built

The component exposes a help button (right end of the toolbar) using the shared help-drawer
system (`@osee/shared/components` help-drawer: `HelpButtonComponent`,
`HelpTopicRegistryService`, `HelpAnchorDirective`), the same pattern used elsewhere in the web
app (e.g. the markdown table dialog).

- The component injects `HelpTopicRegistryService` and registers a topic `artifact-table`
  (label "Artifact Table") during construction, pointing at
  `assets/help/artifact-table/overview.md`. Registered sections mirror the markdown headings:
  Branch context, Filtering, Columns, Sorting, Reordering columns, Resizing columns, Editing a
  value (all anchored to `artifact-table-header`).
- `<osee-help-button [topicId]="helpTopicId" />` is always available (shown for loading /
  empty / populated states). Clicking it opens the shared help popup window on this topic.
- The table element carries `oseeHelpAnchor="artifact-table-header"` so the topic's section
  links highlight the table.
- Help content lives at `web/apps/osee/src/assets/help/artifact-table/overview.md`. Keep that
  markdown, the registered `sections` above, and this doc in sync when interactions change.

## Inline editing (ctrl-click a cell) — as built

Editing is gated by `canEdit() = editable() && branchType() !== 'baseline'`. The `editable`
input already encodes "opened against a working branch" — the explorer sets the tab's
`editable` from the branch type when opening the table from the hierarchy
(`ArtifactExplorerTabService.addArtifactTableTab` → `editable = branchType === 'working'`); the
`branchType !== 'baseline'` check (from `UiService.type`) is a safety net. `branchType` is a
`toSignal` on the component (an earlier bug referenced an undefined `branchType()` — it must be
declared).

- **Interaction:** ctrl/cmd-click an editable cell to open an edit dialog for that single
  attribute. Editable = any **attribute** column (skipping "not applicable" cells) **plus the
  fixed Name column** — Name is just the NAME attribute, so `editableTypeIdFor` maps the `name`
  field column to `ATTRIBUTETYPEIDENUM.NAME` and the rest of the flow is identical. Artifact
  Type and Artifact Id are not editable. Editable cells show a `context-menu` cursor and a
  hover tint (driven by `isCellEditable`). A plain click does nothing (so sorting/column
  interactions are unaffected).
- **Dialog, not a menu:** the editor opens in a `MatDialog` (`AttributeEditDialogComponent`,
  `artifact-table/attribute-edit-dialog/`), **not** a `MatMenu`. A menu was tried first but its
  overlay panel didn't carry the themed surface/text tokens (black text in dark mode) and its
  small panel sizing crammed the rich editor widgets. The dialog themes correctly and sizes to
  content (640px / max 90vw). It follows the mandatory dialog standards in
  `web-coding-standards.md` (`<h1 mat-dialog-title>` with icon, `tw-pt-4` content, `mat-dialog-actions`
  with a stroked button). The dialog provides `PendingAttributeValuesService` (editor-scoped,
  not root).
- **Editor reuse:** the dialog hosts the shared `PersistedArtifactAttributeEditorComponent` —
  the same per-field auto-save editor the artifact explorer uses. It switches widget by
  `attribute.storeType` (Boolean toggle, Enum select, Markdown, text) and persists via
  `CurrentTransactionService` (`modifyArtifactAndMutate`, mapping an existing instance to `set`
  and a new `id:'-1'` instance to `add`). Dirty tracking and conflict handling come with the
  shared editor (`EditorDirtyService`, `@osee/shared/conflict-resolution`).
- **Branch override:** the editor gained an optional `branchId` input, passed through to
  `modifyArtifactAndMutate(..., branchIdOverride)`. The table/dialog pass the table's
  `effectiveBranchId()` so edits target the table's bound branch rather than the app's current
  branch (which can differ once a `branchId` override is in play).
- **Flush on close:** text (`FocusLostInputComponent`) and markdown commit on a ~500ms
  debounced blur / focusout. A dialog closing would destroy the editor before that fires and
  lose the edit, so the editor exposes a public `saveNow()` that flushes the pending value
  immediately; the dialog calls it on every close path (Done button + `beforeClosed()`, which
  covers backdrop click and Escape). Enum/boolean save instantly on selection, so nothing is
  pending for them.
- **Attribute resolution:** the editor needs the full attribute (with `storeType` /
  `enumOptions` / `multiplicity`), which the loaded `artifactWithRelations.attributes` may
  lack. `validAttributeType` was extended to carry the type's full attribute `template` (from
  `getArtifactTypeAttributes`), so `resolveEditableAttribute` enriches an existing instance, or
  seeds a new (`id:'-1'`) instance for a valid-but-empty cell.

### Component relocation (shared editor)

`PersistedArtifactAttributeEditorComponent` was moved from
`ple/artifact-explorer/lib/components/editor/attributes-editor-panel/persisted-artifact-attribute-editor/`
to `shared/components/persisted-artifact-attribute-editor/` (exported from
`@osee/shared/components`). It only ever depended on shared services (transactions,
conflict-resolution, shared components), so it was a general-purpose editor misplaced in the
explorer lib. Relocating it lets the shared artifact table reuse it without a `shared → feature`
dependency; the explorer consumers (`attributes-editor-panel`, `attribute-group`) now import it
from the shared location. It still imports its two sibling widgets (`FocusLostInputComponent`,
`MarkdownEditorComponent`) by relative path to avoid a self-referential `@osee/shared/components`
barrel cycle.

### Live refresh (SSE) — as built

The row-loading pipeline reloads on SSE change notifications, so local saves and remote edits
are reflected without reopening the table. The `switchMap` over `(artifactIds, branchId,
viewId)` builds a `reload$` trigger = `merge(changeNotification.forBranch(branchId)` filtered
to the table's artifact ids, `changeNotification.resync$)` with `startWith(undefined)` for the
initial load; each emission re-runs the `forkJoin` of `getArtifact` per id. Because
`performMutation` feeds the same stream via `emitLocalChange`, the acting tab refreshes from its
own write too. (Currently any change to one of the table's artifacts reloads **all** rows via a
single `forkJoin`; fine for typical selection sizes. A future optimization could refetch only
the changed id.)

Saving from the ctrl-click dialog is confirmed working with the branch override and the
`saveNow()` flush on close.

### Batch editing (future)

The current editing is per-cell (one attribute at a time, auto-saved). A future enhancement
could batch edits across many rows/cells into a **single atomic transaction**
(`createTx` + `modifyArtifact` per artifact + `performMutation`) for one commit / one undo
point across a mass edit.

## Artifact Explorer integration

### 1. Multi-select in the hierarchy (new)

`ArtifactHierarchyComponent`
(`ple/artifact-explorer/lib/components/hierarchy/artifact-hierarchy/`) currently has **no
selection model** — a row click opens a single tab (`addTab(artifact)` →
`tabService.addArtifactTab`). We add:

- A selection set (signal) of selected artifact ids. Because the hierarchy is **recursive**
  (one component instance per level), the selection state must live in a shared
  service (e.g. `ArtifactHierarchySelectionService`, root- or feature-provided) rather than
  in the component, so all levels read/write the same set.
- Modifier-aware click handling on the row:
  - plain click → existing behavior (open single tab) or set selection to just this row
    (decide and document; keep existing single-tab-open behavior to avoid regressing muscle
    memory, and treat ctrl/shift as the "select" gesture).
  - ctrl/cmd-click → toggle this row in the selection.
  - shift-click → range-select from the last anchor to this row (requires a flattened
    visible-order list; derive from the expanded-state service).
- Visual selected state on rows (background highlight).

### 2. Context-menu action (extend)

Each row already opens a `MatMenu` via `openContextMenu($event, artifact)` rendering
`ArtifactOperationsContextMenuComponent`. That menu is driven by backend-supplied
`operationTypes`. The "Open in Table" action is **client-only** (no backend operation
type), so add it directly to the context-menu template as a static item, shown when the
selection has 2+ artifacts (or always, defaulting to the right-clicked artifact). It calls
`tabService.addArtifactTableTab(selectedIds)`.

### 3. New tab type (extend the discriminated union)

In `ple/artifact-explorer/lib/types/artifact-explorer.ts`:

```ts
export type artifactTableTab = {
  tabType: 'ArtifactTable';
  artifactIds: string[];
  editable: boolean;        // explorer opens editable on a working branch, read-only otherwise
} & abstractTab;

export type tab = artifactTab | artifactTableTab;   // was: artifactTab
export type TabType = 'Artifact' | 'ArtifactTable' | 'ChangeReport' | 'MarkdownEditor';
```

### 4. Tab service (extend)

In `ArtifactExplorerTabService`:
- `addArtifactTableTab(artifactIds: string[])` — builds an `artifactTableTab` on the current
  branch/view, defaults `editable` from branch type (`working` → true), dedupes if a table
  tab for the same id set already exists, titles it e.g. `Table (N artifacts)`.
- Extend `getTabIcon` / `getTabIconClasses` for the `'ArtifactTable'` case (e.g. a
  `table_chart` / `grid_on` material icon).

### 5. Tab rendering (extend)

In `artifact-tab-group.component.html`, add a `@case ('ArtifactTable')` to the existing
`@switch (tab.tabType)` that renders:

```html
<osee-artifact-table
  [artifactIds]="tab.artifactIds"
  [editable]="tab.editable" />
```

`ArtifactTableComponent` is imported into `ArtifactTabGroupComponent.imports`.

## Reuse vs. build

Reuse:
- `ArtifactExplorerHttpService.getartifactWithRelations` (per-id load)
- `CurrentTransactionService` `createTx`/`modifyArtifact`/`performMutation` (atomic batch save)
- `attribute` / `artifactWithRelations` types and store-type cell widgets
- `UiService` / `CurrentBranchInfoService` (branch/view)
- `MatTable` + `MatTableDataSource` (reference: `world/world.component.ts` for
  sort/filter/data-source wiring)
- `EditorDirtyService` + `@osee/shared/conflict-resolution`

Build:
- `ArtifactTableComponent` (shared)
- hierarchy multi-select (selection service + modifier click handling)
- `'ArtifactTable'` tab type, `addArtifactTableTab`, tab render case
- context-menu "Open in Table" item

## Known limitations / open decisions

- No batch artifact-by-id endpoint yet (N calls). Propose a batch endpoint as follow-up.
- Plain-click vs. modifier-click selection semantics in the hierarchy need a final call;
  default proposal keeps single-click opening a single tab and uses ctrl/shift for
  selection.
- Column customization persistence (per-user + global) is deferred to a later commit;
  model on MIM `MimPreferencesService` + `ColumnPreferencesDialogComponent` and the
  existing `ArtifactExplorerPreferencesService` (note its `updateArtifactExplorerPrefs`
  currently sends empty `setAttributes` and must be extended to carry column config).

## Conventions

Standalone component, `ChangeDetectionStrategy.OnPush`, signal inputs, `inject()` DI, new
control flow (`@if`/`@for`/`@switch`), Tailwind `tw-` classes, Boeing EPL header on every
new file. HTTP stays in services, never in the component. Export the component from the
`shared/components` barrel. See `docs/ai/web/web-coding-standards.md` and
`docs/ai/web/artifact-explorer.md`.
