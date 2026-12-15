---
summary: "Artifact Explorer attribute editor: add, delete, grouped multi-instance (shared AttributeFieldGroupComponent), inline delete mode, and the create-child-artifact dialog (defaults, red required marker, create & add another, multi-instance persistence)"
tags: [web, artifact-explorer, attributes, editor, create]
fileMatch: "**/artifact-explorer/lib/components/editor/attributes-editor-panel/**,**/artifact-operations-context-menu/**,**/create-child-artifact-dialog/**,**/shared/components/attributes-editor/**,**/shared/matchers/**,**/attributes/constants/multiplicity-rules*"
---

# Artifact Explorer — Attribute Editor

## Overview

The attributes editor panel (`osee-attributes-editor-panel`) displays and edits attributes on an artifact within the Artifact Explorer. It supports:

- Inline auto-save editing via `PersistedArtifactAttributeEditorComponent`
- Adding new attribute instances via a dialog
- Deleting attribute instances via an inline delete mode toggle
- Grouped display for multi-instance attribute types

## Branch targeting (tab-pinned, not global)

An editor tab pins its own branch (`tab().branchId`): the same artifact can be open on two
branches, and a tab survives a global branch-selector change. `ArtifactEditorComponent`
therefore provides `provideBranchContext()` (from `@osee/transactions/services`) and feeds
`tab().branchId`/`tab().viewId` into the injected `BranchContextSource` via an effect. This
pins a **scoped `CurrentTransactionService`** for the whole editor subtree, so every write
below it (attribute save/add/delete, native content, conflict commit, **and relations**)
targets the tab's branch with no per-call override — reads were already tab-sourced, this
makes writes agree. The one exception is the history **revert dialog**: it opens at the
overlay root (outside the subtree) so it passes the tab branch explicitly as
`branchIdOverride` (it carries `data.branchId`). Full precedence rules:
`docs/ai/web/transaction-service.md` → "Branch targeting". Do **not** reintroduce per-call
`branchIdOverride` on the in-subtree editors — the scoped service handles it.

## Component architecture

```
ArtifactEditorComponent (artifact-editor)
├── provides provideBranchContext() → scoped CurrentTransactionService pinned to tab().branchId
├── Owns shared artifactResource (httpResource, includeRelations=true)
├── Subscribes to ArtifactChangeNotificationService.forArtifact(branchId, artifactId) for this artifact
├── Passes artifactResource + remoteChangeCount (attributes panel) + changeCount (history panel) to children
├── Toolbar: section tabs + add/delete buttons (sticky)
└── AttributesEditorPanelComponent (attributes-editor-panel)
    ├── Reads from parent's artifactResource (input)
    ├── Conflict detection (state owned here; warning rendered in the editor toolbar)
    ├── Native content editor + inline image preview (conditional)
    ├── Name attribute (always first)
    ├── Applicability dropdown (PLE branches only)
    └── Grouped attributes (via groupedAttrs computed)
        ├── Single-instance: rendered directly with PersistedArtifactAttributeEditorComponent
        └── Multi-instance: AttributeGroupComponent
            ├── Type header with count
            ├── Collapsible list (first 5, "show more")
            ├── Per-instance delete buttons (in delete mode)
            └── PersistedArtifactAttributeEditorComponent per instance
```

## Adding attributes

- **Toolbar button**: `add_circle_outline` icon in the sticky toolbar (the shared
  `osee-attribute-toolbar`, visible when the attributes section is active and the
  artifact is editable).
- **Dialog**: `AddAttributeDialogComponent` fetches valid attribute types from `/orcs/types/artifact/{typeId}/attributes` and shows types where the existing instance count is below the multiplicity maximum.
- **Multiplicity enforcement**:
  - EXACTLY_ONE (id=2) / ZERO_OR_ONE (id=3): only shows if 0 instances exist
  - ANY (id=1) / AT_LEAST_ONE (id=4): always shows, with quantity input (1–50)
- **Transaction**: Uses `CurrentTransactionService.modifyArtifactAndMutate` with `{ add: newAttributes }` where each new attribute has `id: '-1'`, `gammaId: '-1'`.

## Deleting attributes

- **Toolbar button**: `delete_outline` / `delete_sweep` icon toggles delete mode
  on/off (part of the shared `AttributeToolbarComponent`, see below).
- **Delete mode**: Shows the shared `AttributeDeleteButtonComponent`
  (`osee-attribute-delete-button`) next to every attribute:
  - **Deletable**: red `remove_circle_outline` icon, tooltip "Delete Attribute
    Instance", emits `delete` — the parent deletes via transaction.
  - **Non-deletable**: greyed disabled icon wrapped in a tooltip span explaining
    why (Name, applicability, or at the minimum multiplicity count).
- **Transaction**: Uses `modifyArtifactAndMutate` with `{ delete: [attr] }`. The operator maps this to `deleteAttributes: [{id: attrInstanceId}]` in the JSON payload, which the server processes via `deleteByAttributeId`.

## Shared presentational controls (delete button + toolbar)

The add/delete UX is shared between the artifact editor and the create dialog so
it stays consistent and isn't maintained twice. Two presentational components
live in `shared/components/attributes-editor/` (exported from
`@osee/shared/components`):

- **`AttributeDeleteButtonComponent`** (`osee-attribute-delete-button`) — renders
  the per-instance delete control. Inputs: `deletable` (enabled warning button
  vs. disabled-in-tooltip-span variant), `ariaLabel`, `disabledReason`,
  `disabledAriaLabel`. Output: `delete`. It holds no deletion logic and does no
  persistence — the parent wires `delete` to its own memory mutation (create
  dialog) or transaction (artifact editor). Used at every per-instance delete
  site: the panel (Name/Applicability disabled variants + single-instance),
  `AttributeGroupComponent`, and the shared `AttributesEditorComponent` (single +
  grouped).
- **`AttributeToolbarComponent`** (`osee-attribute-toolbar`) — the add button
  (`add_circle_outline`, gated by `showAdd`) + delete-mode toggle
  (`delete_outline` ↔ `delete_sweep`, warning when active). Outputs: `add`,
  `toggleDeleteMode`. Optional `addHelpAnchor` / `deleteHelpAnchor` string inputs
  apply the `oseeHelpAnchor` directive (default `''` = no-op, so consumers
  without the help drawer, like the create dialog, ignore them). Used by both the
  artifact editor toolbar and the create dialog title bar.

Do **not** re-inline this markup — extend the shared components instead.

## Shared multiplicity rules (delete eligibility)

The rule for whether an attribute instance may be deleted is a pure function
shared by all three sites (create dialog, panel, group) so it can't drift.
`attributes/constants/multiplicity-rules.ts` (exported from
`@osee/attributes/constants`):

- `isRequiredMultiplicity(attr)` — true for `EXACTLY_ONE` / `AT_LEAST_ONE`.
- `isUnlimitedMultiplicity(attr)` — true for `ANY` / `AT_LEAST_ONE`.
- `canAddAttributeInstance(attr, instanceCount)` — EXACTLY_ONE/ZERO_OR_ONE only with 0 instances;
  ANY/AT_LEAST_ONE always; unknown multiplicity false. Used by the artifact table edit dialog
  (the explorer's `AddAttributeDialogComponent` still has its own equivalent filter).
- `isAttributeInstanceDeletable(attr, allAttributes)` — Name is never deletable;
  optional types (`ANY` / `ZERO_OR_ONE`) always are; required types only when
  more than one instance of that type exists (the minimum count must remain).

`AttributesEditorComponent.canDelete` (gated by `allowDelete()`),
`AttributesEditorPanelComponent.isDeletable` / `deleteInlineAttribute`, and
`AttributeGroupComponent.isDeletable` all delegate to this util. Do not
reimplement the rule inline.

## Multi-instance grouping

When multiple attributes of the same type exist, they are rendered by
`AttributeGroupComponent`, which wraps them in the shared
`AttributeFieldGroupComponent` (header + bordered box) and projects a persisted
editor per instance:

- The header shows the type name + instance count ("Type Name (N)") — provided by
  the shared shell, not inline markup.
- Individual editors use `[showLabel]="false"` (label omitted since the header provides context)
- Text inputs show placeholder "Enter value..." when empty
- The `@for` loop tracks by `attr.id` (the instance ID — immutable across edits)
- Sort order: `typeId` then `id`
- Per-instance delete uses the shared `osee-attribute-delete-button` (shown in
  delete mode); `isDeletable` delegates to the shared multiplicity rule.
- **Delete-button alignment**: in delete mode the group leaves a delete-button column outside its box, sized by a hidden placeholder `osee-attribute-delete-button`. Each row pins its button into that column (`absolute left-full ml-[13px]`: box `p-2` + border + row `gap-1`), so group and single-field delete buttons share one column. If `AttributeFieldGroupComponent`'s padding changes, update the 13px.
- **Collapse behavior**: Groups with more than 5 instances show only the first 5, with a "Show N more..." link to expand. "Show less" collapses back.
- The component encapsulates its own expand/collapse state and emits
  `deleteAttribute` events to the parent panel.

## Native content editor and preview

`osee-native-content-editor` (`shared/components/attributes-editor/native-content-editor/`) renders an artifact's Name + Extension + Native Content (Input Stream) as one control. It is a `<fieldset>` whose `<legend>` is the attribute name ("Native Content"), so the group is labelled for users and assistive tech (`getByRole('group', { name: 'Native Content' })`).

- **Header:** icon, full file name (`name.ext`), status text, then Download / Update actions.
- **Auto-save (attributes panel):** like the other persisted editors, choosing a file in the Update dialog saves immediately. The panel binds `[saveStatus]` (`NativeContentSaveStatus`: `'saving' | 'error' | null`). While saving, the editor shows "Saving…" and disables Update and Download. On error it shows "Save failed." with Retry (`retryRequested`) and Discard (`discardRequested`).
- **Pending state is cleared by the reload, not by the transaction.** `pendingNativeChanges` and `nativeSaveStatus` are `linkedSignal`s keyed on `nativeRevision` (the name + extension + native content gammas). They reset only when the saved artifact reloads with new gammas, so the editor keeps showing the new file instead of flashing the old one. This relies on the artifact editor reloading after a successful local commit.
- **Dirty + conflict handling (same contract as the persisted editors):**
  - While `nativeSaveStatus` is `'saving'` or `'error'`, the panel publishes `${artifactId}-${nativeContent.id}` to `EditorDirtyService` (`_publishNativeDirty` effect, cleaned on destroy). Tab close then awaits or prompts, unload prompts, and a remote change flags a conflict instead of reloading over the file.
  - While `remoteChangeWhileDirty()`, the editor gets `[conflicted]="true"`. Update and Retry are disabled with a tooltip, and `saveNativeContent` refuses to write.
  - Resolve (`clearLocalState`) and Discard & Refresh (`dismissAndRefresh`) also call `clearPendingNativeContent()`. A failed upload is binary, so it is not a resolution-dialog candidate; reconciling drops it in favor of the server's file.
- **Delete mode:** the editor sits in a `flex gap-1` row like single fields, with `osee-attribute-delete-button` (`ariaLabel="Delete file"`). `deleteNativeContent` deletes Native Content plus the Extension (if deletable), since an orphaned Extension is hidden. It obeys `isDeletable` and the conflict block.
- **Stream values are base64 on every transaction path.** `TransactionBuilderDataFactory` decodes Input Stream values for `createArtifacts`/`setAttributes` (`readAttributes`) and for `addAttributes` (`addAttribute`). `addAttributes` used to store the base64 text, so a file added through it rendered "Preview unavailable" and downloaded as text. Files added before that fix stay corrupt until re-uploaded with Update. Regression test: `TransactionEndpointTest.testAddInputStreamAttributeDecodesBase64`.
- **Adding:** the panel's add dialog never lists Extension, which is set from the file and never rendered on its own. Choosing Native Content opens the Update File dialog (`pickNativeContentFile`) and adds the file plus its Extension (`getExtensionChange`) in one transaction. It never adds an empty Native Content. Both helpers live in `pick-native-content-file.ts` and are shared with the editor's Update flow.
- **Styling:** the fieldset border and legend match `osee-attribute-field-group` (`tw-border-osee-neutral-50 dark:tw-border-osee-neutral-60`, legend `tw-text-xs tw-font-medium`). It uses `tw-pb-2` because the legend's lower half already sits 8px above the content.
- **Form consumers:** the shared `osee-attributes-editor` passes no `saveStatus`. Its parent form saves later, so pending changes read "Unsaved changes" and Download stays disabled until then.
- **Pending state:** built with `summarizeNativeChanges(changes)` (name, extension, base64 content, `hasChanges`). Bind its fields to `pendingName` / `pendingExtension` / `pendingContent` / `hasUnsavedChanges`.
- **File dialog modes** (`UpdateNativeContentDialogData.mode`, chosen via `pickNativeContentFile(dialog, { mode, ... })`):
  - **`add`** (Add Attribute → Native Content): "Add File", explains that the attribute stores a file on the artifact and that the extension is saved with it, "Add File" button, no current file.
  - **`update`** (editor's Update button): "Update File", shows the current file and explains that the artifact takes the new file's name and extension, "Update" button.
  - Both show the maximum size.
- **The file dialog** (`UpdateNativeContentDialogComponent`, `@osee/shared/dialogs`) previews a chosen image before confirming (`isSupportedImageFile`, object URL via `createObjectUrl$`, revoked on change and close). Non-images show a file icon and name.

### Inline preview (`osee-native-content-preview`)

Shown by the editor whenever the file's extension has a preview kind. Images preview by default.

- **Kinds are a registry**, `native-content-preview-kind.ts` (`PREVIEW_KINDS`). Image extensions come from `SUPPORTED_IMAGE_EXTENSIONS`. To preview another type, add a kind there and a `@case` in the preview template.
- **Source:** the stored content comes from `NativeContentDownloadService.createNativeContentResource` (`httpResource.blob`). An unsaved upload (`pendingContent`) is displayed over it. The request must **not** depend on `pendingContent`. Toggling it cancelled in-flight downloads, which CXF logs server-side as `SEVERE: Problem with writing the data, class ...Lib$1, ContentType: application/octet-stream`.
- **Refresh:** the `revision` input (the native content attribute's `gammaId`) is read inside the request, so a saved change refetches.
- **No flash on save:** `httpResource` drops its value while it reloads, and a save clears the pending upload in the same update. So the displayed blob is a `linkedSignal` that keeps the current image while the same artifact reloads. The skeleton shows only on a first load. Off-reload, a blob is reused only if it came from the same source; a stored-file blob is never reused for a pending upload, so Discard returns to the stored file.
- **Blob handling:** the blob is re-typed from the extension (`retypeBlob`) because the server may return octet-stream, which breaks SVG in `<img>`. Object URLs come from `createObjectUrl$`, which revokes on switch and destroy.
- **States:** loading skeleton, error with retry, empty content, undecodable image. The caption shows pixel dimensions and size (`BytesPipe`). The inline image never zooms in place: in a narrow panel that clips. Its button is "Open Image Viewer" (not "full size": the viewer opens fitted).
- **Dialog-structure exception:** the viewer is a lightbox, not a form, so it deliberately skips `mat-dialog-content` / `mat-dialog-actions` and the Cancel/Submit buttons. It uses a fixed-height column (`tw-h-[95vh]`, matching `NATIVE_IMAGE_VIEWER_DIALOG_CONFIG`; the dialog host has no height for `h-full` to resolve against), a Close icon button in the title row, and floating zoom controls.
- **Image viewer:** clicking the image opens `NativeImageViewerDialogComponent` (`NATIVE_IMAGE_VIEWER_DIALOG_CONFIG`: 95vw × 95vh, `tw-backdrop-blur-sm` backdrop). It opens fitted (never upscaled past 100%; fit tracks viewport resizes). A floating pill in the image area's bottom-right holds zoom level menu (Fit, 50–400%) / zoom out / logarithmic `mat-slider` (10%–800%, `aria-valuetext` = percent) / zoom in / Fit To Screen. The pill is a sibling of the viewport, so input on it never pans or zooms. The slider is styled with `--mat-slider-*` tokens using OSEE variables. It must stay `[step]="0"` (continuous): with any step, Material eases the handle to each snapped value with an 80ms transition instead of following the pointer, so it lags the cursor. `SLIDER_MAX` is 1000 because the native input still steps by 1. `mat.slider-*` is included in `styles.sass` (it was missing, which rendered every `mat-slider` as a black bar with a square handle). The mouse wheel and trackpad pinch zoom at the cursor (deltas normalized for line/page `deltaMode`; horizontal-only wheel still scrolls). Drag (or arrow keys) pans when the image overflows. The viewport hides its scrollbars (`[scrollbar-width:none]`, `[&::-webkit-scrollbar]:tw-hidden`) but stays scrollable: a draggable scrollbar inside a drag-to-pan surface moves the opposite way. and double-click toggles fit ↔ 100% at the cursor. Keys: `+`/`=`, `-`, `0` (fit), `1` (100%), Esc.
  - **How keys are read:** from a `keydown` listener on the viewer's own element, with `autoFocus: '[role="region"]'` so the image area starts focused. Don't use `MatDialogRef.keydownEvents()`. The CDK sends overlay keydowns only to the topmost overlay with listeners, and an attached `matTooltip` overlay is one, so shortcuts died whenever a tooltip showed.
  - **Slider value text:** its `aria-valuetext` comes from `mat-slider`'s `[displayWith]`. Material's thumb overrides a direct `aria-valuetext` binding. Zoom math lives in pure functions in `image-zoom.ts`. The image is sized with explicit px from `natural × scale`, so fit and zoom share one code path. It gets the Blob, not a URL, and creates its own object URL, so it outlives the opener and needs no refetch. A new browser tab was rejected: the REST endpoint needs the app's auth headers, and a blob URL tab breaks once revoked.

Tests: `native-content-editor.e2e-spec.ts` (Playwright), plus specs beside the editor, preview, preview-kind registry, and `fileUtils`. The e2e spec has two suites:
- **Native Content Editor:** read-only and parallel, against the demo SAWTSR image.
- **Native Content Editor file lifecycle:** serial, on its own API-created branch and Image artifact. It covers add → replace → fail/discard/retry → delete, alternating the 1×1 and 2×2 `NativeFileTest.png` fixtures so every save is a real change.

## Key signals and computeds

| Signal/Computed | Purpose |
|---|---|
| `attributes` | All attributes sorted by typeId then id, with last-known-good caching |
| `groupedAttrs` | Attributes grouped by typeId into `{name, attrs[]}` entries |
| `otherAttrs` | Attributes minus Name, Native Content, and Extension |
| `deleteMode` | Input from parent — controls visibility of delete icons |
| `remoteChangeCount` | Input from parent — incremented when a remote SSE change is detected |
| `remoteChangeWhileDirty` | Public signal — true when remote change arrived while user has unsaved edits (read by the parent toolbar warning) |
| `resolvingConflict` | Public signal — true while the on-demand server fetch for the resolution dialog is in flight (disables the toolbar Resolve/Discard buttons) |
| `artifactResource` | Input from parent — shared `httpResource` (includes relations), no local fetch |

## Real-time change awareness

The attributes panel participates in the SSE real-time notification system:

- **Data source**: Reads from parent's shared `artifactResource` (passed as input). Does NOT create its own `httpResource`.
- **Remote change detection**: Uses `remoteChangeCount` input + `effect()` to detect when the parent signals a remote change.
- **Conflict handling**: If `EditorDirtyService.hasDirtyEditors()` is true when a remote change arrives, shows a warning banner and blocks auto-save.
- **Preserving local edits (critical)**: When a remote change arrives and the user has unsaved edits for this artifact, the parent `ArtifactEditorComponent` **skips** `artifactResource.reload()` (via `dirtyService.hasDirtyEditorsForEntity(artifactId)`). Reloading would overwrite the in-progress edits and clear the ring. The latest server state is instead fetched on demand when the resolution dialog opens.
- **Save blocking**: `PersistedArtifactAttributeEditorComponent` has a `conflicted` input. When true, `saveAttribute()` returns early without saving (local edit state is preserved so the field stays in the resolution dialog). Stale deferred commits are handled by the commit model below, NOT by suppressing at the input — `FocusLostInputComponent` is a dumb input with no conflict awareness.
- **Visual indicator**: Dirty fields blocked by a pending remote change show an **amber** ring (`tw-ring-osee-yellow-10 dark:tw-ring-osee-amber-9`) via host class binding (the `blockedUnsaved` computed). Amber means "unsaved, blocked — resolve to save"; it does **not** claim this specific field conflicts (per-field conflict truth is only known after the dialog's server fetch). Red is reserved for the confirmed conflicts shown in the dialog. The editor's dirty key is `${artifactId}-${attributeId}` (immutable across edits — intentionally excludes `gammaId` so the ring survives a gamma bump).
- **Warning location**: The conflict warning (with Resolve and Discard actions) is a full-width row rendered below the button row inside the `ArtifactEditorComponent` sticky toolbar container, not in the panel. The panel owns the state (`remoteChangeWhileDirty`, `resolvingConflict`) and the actions (`openConflictResolutionDialog()`, `dismissAndRefresh()`); the parent reads them through the `#attrPanel` template reference (which shadows the `attrPanel` viewChild in template scope, so it is used as an instance — `attrPanel.remoteChangeWhileDirty()`, not `attrPanel()`). Living inside the sticky container keeps the warning pinned without a fragile manual `top` offset, and the dedicated row avoids truncating the message.
- **Dismiss & Refresh**: The toolbar refresh button calls the panel's `dismissAndRefresh()`, which clears dirty state and reloads the parent resource, discarding local edits.

## Per-field save-status indicator

Because the editors auto-save on blur (there is no Save button), a field can sit with an
unsaved edit and the user may not realize they must click out to persist it. A small inline
indicator makes that lifecycle visible.

- **Component**: `osee-field-save-status` (`FieldSaveStatusComponent`, `@osee/shared/components`)
  — a stateless, presentational component. It takes a nullable `status`
  (`fieldSaveStatus = 'unsaved' | 'saving' | 'error' | null`) and a `fieldName`, and maps the
  enum to a view: `unsaved` → amber `edit` glyph, `saving` → spinner, `error` → red
  `error_outline`, `null` → **nothing**. It holds no logic and no timers; it only renders. A
  polite `aria-live` region announces transitions for screen readers.
- **Silent when clean**: `null` renders nothing, so a clean/saved field shows no indicator —
  the editor looks untouched in the common case. The indicator appears only for
  unsaved / saving / error.
- **Status derivation lives in the editor** (`PersistedArtifactAttributeEditorComponent.saveStatus`,
  a `computed`), because that component already owns the save lifecycle. Precedence:
  `blockedUnsaved()` → `null` (the amber **conflict ring** already communicates that state —
  do not double up with a glyph); then `saving()` → `saving`; then `saveError()` → `error`;
  then dirty → `unsaved`; else `null`. `saveError` is set in the save `error` handler and
  cleared when a new edit starts (`trackPendingEdit`) or a save succeeds, so a stale failure
  doesn't linger once the user resumes editing.
- **No layout shift (gutter/overlay)**: the indicator is absolutely positioned in the field's
  top-right corner (the label row's trailing whitespace) with the host only `tw-relative`.
  It takes **no flow space** and the host adds **no padding/width**, so toggling it never
  reflows the field. (An earlier reserved-padding `tw-pr-6` gutter was removed: it widened the
  host, which misaligned grouped instances inside their bounding box and didn't apply to the
  applicability dropdown. Absolute overlay avoids both.)
- **Intrinsic to persisted editors, not opt-in**: it is the visual counterpart of auto-save,
  so the persisted editor always renders it (no input toggle). It is deliberately **absent**
  from the in-memory create-dialog editor (`osee-attributes-editor`), which does not auto-save
  per field — a "click out to save" hint there would be a lie.
- **Markdown label**: the Markdown Content widget now renders a label (gated on `showLabel()`,
  `aria-labelledby` wired) like the other widgets, so it reads consistently and the indicator
  has the same label-row context.

## Closing a tab / leaving the page (seamless auto-save)

The editors auto-save on blur, and **closing a tab or the window is itself a blur** — so a
close almost always triggers the save that would make it safe. The close flow is built around
that fact instead of nagging on any dirty state. The single source of truth is
`EditorDirtyService`, which exposes a **leave-state model** consumed by every close path (do
not re-derive it from the raw dirty/conflict signals):

- `leaveStateFor(entityId)` / `globalLeaveState()` → `'clean' | 'saving' | 'conflicted'`.
  Conflict dominates dirtiness (a held conflict can't auto-save); otherwise dirty ⇒ `saving`,
  else `clean`.
- `awaitSettled(entityId, timeoutMs)` → `Promise<'saved' | 'timeout'>`. Resolves when the
  entity's dirty editors clear (the real save-completion signal: the editor calls `markClean`
  in its save `next` handler) or the deadline elapses. The deadline is required because a save
  can **fail** (the field stays dirty), so the caller can fall back to a prompt instead of
  hanging. This replaced an ad-hoc `effect`+`setTimeout` race that used to live in the tab
  component — keep the await-settle logic in the service where it is unit-tested.
- `clearEntity(entityId)` → drop all of one entity's dirty keys + its conflict flag on an
  **explicit discard**. This exists because a conflicted field editor's `ngOnDestroy`
  deliberately skips `markClean` (structural teardown must not drop a live conflict edit), so
  when the user discards a conflicted tab the keys would otherwise leak — leaving
  `globalLeaveState()` stuck at `saving` and firing a phantom `beforeunload` prompt for an
  artifact already discarded. `closeTab` calls it on both discard paths (the `conflicted`
  branch, and the `saving` timeout-discard). It bumps the generation like `clearAll` so a
  reconnect-flush can't resurrect the discarded edit after the editor is gone.

**Tab close** (`ArtifactTabGroupComponent.closeTab`, resolved by stable `tabId`, not index):
- `clean` → close immediately.
- `saving` → `await awaitSettled(artifactId, 2500)`; close silently on `'saved'`, prompt only
  on `'timeout'` (save stalled/failed). No message in the common case — the save the blur
  started simply lands first.
- `conflicted` → the one case that warns up front, since the edit genuinely can't be saved.

> Close by **`tabId`** via `removeTabByTabId`, never by artifact id: the same artifact can be
> open on two branches (and a user close targets one tab), and the index can
> shift while awaiting the save.

**Closing-state UI (no stacked prompts).** While a tab's close is awaiting its save, its id is
held in a `closingTabs` signal (`isClosing(tabId)`): the tab's × is replaced by a small
`mat-progress-spinner` and the button is gone, so the up-to-2.5s wait cannot be clicked
repeatedly into stacked `confirm()` dialogs. `closeTab` also early-returns if `isClosing(tabId)`
is already set, guarding the programmatic path. The flag is cleared in a `finally` so it is
released whether the save lands, times out, or the prompt is dismissed.

**Prompts are plain `confirm()`** (not a `MatDialog`) — custom actions were judged not worth a
component now that the save-on-close path makes a prompt rare. The messages are deliberate:
each leads with the situation, states that changes are unsaved, then maps the two `confirm()`
buttons (OK discards + closes, Cancel keeps the tab open). The `saving`-timeout prompt points
the user at the network badge (top right, green = connected) and to try closing again, since a
stalled save is almost always a lost connection.

**Browser/window unload** (`ArtifactExplorerComponent.onBeforeUnload`): prompts (native
`beforeUnload`) when `globalLeaveState() !== 'clean'` — i.e. for **both** `saving` and
`conflicted`. Unlike an in-app tab close, a real unload **cannot await** the async
`POST /orcs/txs` (it can't complete before the page tears down) and the stack has no
synchronous-commit path, so a still-dirty editor at unload is genuine data-loss risk worth the
prompt. A fully `clean` editor leaves with no prompt — the common case, since the blur-save
usually lands before the user actually leaves.

> The panel publishes its conflict truth into the root service via
> `dirtyService.setConflicted(artifactId, remoteChangeWhileDirty())` (effect) and clears it on
> destroy, so the close flows can read conflict state without reaching into panel instances.

## Conflict resolution dialog

When a conflict exists, the warning banner offers a **Resolve** button (`merge_type` icon) that opens `AttributeConflictResolutionDialogComponent`.

- **Pending value tracking**: `PendingAttributeValuesService` (provided at the panel level, not root — one scope per panel) records each editor's unsaved value keyed by attribute instance ID. Editors register on change (`set`) and clear on save/revert (`remove`).
- **Dirty tracking timing per widget**: Conflict detection requires a field to be marked dirty *before* the remote change arrives.
  - **Text / single-line** (`FocusLostInputComponent`) commits/saves only on blur, so it also exposes a `liveInput` output that fires on every keystroke. `PersistedArtifactAttributeEditorComponent.onLiveInput()` uses it so a remote change arriving mid-typing (before blur) is still caught as a conflict instead of overwriting the in-progress text.
  - **Markdown** marks dirty as the user types (its `onMarkdownChange`).
  - **Enum dropdown / boolean toggle** are atomic — dirty at the moment of selection/toggle (`ngModelChange`), which is also when the save fires. They are intentionally *not* dirty on open (browsing isn't an edit) and not deferred to after save (that would miss the in-flight and conflict-blocked windows).
- **Commit model (one save path, staleness owned in one place)**: every widget funnels through `PersistedArtifactAttributeEditorComponent.commit(value)` → `saveAttribute(value)`. `saveAttribute` is the single owner of save validity: it drops no-op writes (`value === previousValue`) and refuses to write while `conflicted()` (resolution owns the write; local edit state is preserved). Two thin wrappers differ only by *when* the commit arrives relative to the user action, which determines the staleness risk:
  - `commitImmediate(value)` — the action and the save are in the same tick: boolean toggle (`onBooleanChange`), enum select (`onEnumChange`), markdown drop/image insert (`onMarkdownCommitted`). No staleness window, so it records (`trackPendingEdit`) + saves directly. **Atomic widgets must use this** — routing them through the deferred path was the bug that made enum selections never save (they are not dirty-first).
  - `commitDeferred(value)` — reported asynchronously after the action: the text input's debounced blur (`onTextCommitted`) and the markdown blur (`onMarkdownFocusOut`). A resolve/discard can land between the edit and this commit, so it is dropped unless it still represents the field's live edit (test below).
- **Edit generation + value identity (stale-commit precision)**: `EditorDirtyService` exposes a monotonic `generation()` bumped only by `clearAll()` (conflict resolve/discard/forced refresh — a *bulk* invalidation; a per-field `markClean` on a normal save does not bump it). A field captures the generation when its live edit begins (`trackPendingEdit`, clean→dirty transition) and clears it on save/clean. `commitDeferred` drops a commit unless: its captured generation still matches, the field is still dirty, **and the committed value equals the field's current pending value** (`PendingAttributeValuesService.get(id)`). Value identity is the decisive check: if the user discards an edit and then **retypes a different value**, the stale debounced echo of the *old* text still arrives, but pending is now the new text, so it is rejected; generation also rejects it even if the new text equals the old. Value-identity is complete on its own; the generation is a cheap first gate.
- **Why the input is dumb**: `FocusLostInputComponent` reports commits (`valueChange` at settled blur) and keystrokes (`liveInput`) and has **no** conflict/staleness awareness (the old `suppressCommit` input was removed). Keeping validity in one consumer-side owner avoids splitting the defense across the input and the consumer — that split is what let the enum bug slip through.
- **`trackPendingEdit()` (efficiency + correctness)**: All change handlers funnel through this helper. It always updates the pending value (a plain `Map` write, no reactivity — the dialog needs the newest value), but only touches the dirty signal on an actual clean↔dirty transition (guarded by `isDirty()`), avoiding `Set` rebuilds and subscriber churn on every keystroke. If the value is edited back to the persisted value, it cleans the field (clears dirty + pending).
- **Shared orchestration**: The detect → fetch → categorize → dialog → apply → commit → **refresh** flow lives in `@osee/shared/conflict-resolution` (`ConflictResolutionService`), not in the panel. The panel calls `conflictResolution.resolve({...})` supplying only its page-specific bits (fetch via `getartifactWithRelations`, commit via `modifyArtifactAndMutate`, refresh via `artifactResource().reload()`). The canonical description of the shared module lives in `docs/ai/web/conflict-resolution.md`; the artifact-explorer-specific notes are below.
- **On-demand server fetch + categorization**: Opening the dialog fetches current server state (the shared resource was deliberately not reloaded) and runs the pure `categorizeConflicts(base, server, pending, keyOptions?, stagedAdds?)`, which sorts each edit into one bucket:
  - **Server unchanged** (server value === base value): safe edit — saved with the server's fresh gamma, no decision needed (`autoSaveAttrs`).
  - **True conflict** (server and local diverge and differ): presented in the dialog.
  - **Server-deleted** (attribute gone from server while edited locally): a delete conflict (re-add vs accept-deletion).
  - **Converged** (server value === local value): surfaced read-only (`convergedAttrs`) so the still-ringed field is explained; nothing is applied.
  - **Staged add** (a new instance staged while conflicted): applied without prompting (`stagedAddAttrs`), or surfaced as a collision conflict if the server also added an instance of the same type. See "Adding/deleting while conflicted" below.
  - If there are no true conflicts, the safe edits and staged adds are committed silently without showing the dialog.
- **Dialog shows every changed field**: true conflicts are interactive cards; everything else is read-only so the field count matches the editor's rings. **Uncontested Changes** lists safe edits plus staged adds (tagged "Added"); **Already In Sync** lists converged edits. No extra request — `categorizeConflicts` returns all buckets from the one fetch.
- **Resolution actions** (per attribute):
  - `take-theirs` / `accept-deletion` — discard the local edit; server state stays authoritative.
  - `take-yours` / `manual` — overwrite the server value using its **fresh gamma** for concurrency.
  - `re-add` — re-create a server-deleted attribute with the local value.
  - `take-both` — keep the server value and add the local value as a **new instance** (only offered when multiplicity is `ANY` or `AT_LEAST_ONE`).
  - `manual` — edit the resolved value with `AttributeValueEditorComponent`, a presentational (non-persisting) editor rendering the same widget as the attribute's store type.
- **Apply mapping**: `mapResolutionsToOperations(resolvedConflict[]) -> { set, add }` (pure, shared) turns the dialog's choices into transaction operations; the panel batches `set`/`add` (plus the safe edits) into one `modifyArtifactAndMutate`, then reloads. This mapping is shared with the workflow editor so both apply resolutions identically.
- **Reusability**: The dialog, types, categorizer, mapper, and services are all in `@osee/shared/conflict-resolution` and used by both the artifact editor and the ACTRA workflow editor.

### Adding / deleting attributes while conflicted

Add and delete normally commit immediately, but doing so mid-conflict would bypass the
resolution dialog. So while `remoteChangeWhileDirty()` is true:

- **Add** stages the new instance in `StagedAttributeService` (panel-provided) instead of
  committing. Staged instances render with the amber ring, are editable in place, and are
  reconciled through the dialog as `stagedAdds` (applied as an `add`, or surfaced as a
  collision conflict if the server also added the same type). See the "Staging new
  attributes during conflict" section in `docs/ai/web/conflict-resolution.md`.
- **Delete** of a *staged* (unpersisted) instance just discards it locally — no transaction.
  Delete of a *persisted* instance is blocked with a message telling the user to resolve
  first (an immediate delete would bypass resolution and shift the base).
- Staged adds are cleared alongside dirty flags and pending values on resolve/discard.

## Server endpoints used

- `GET /orcs/types/artifact/{artifactTypeId}/attributes` — returns all valid attribute types with multiplicity
- `POST /orcs/txs` — transaction endpoint for add/delete/modify operations

## PersistedArtifactAttributeEditorComponent inputs

| Input | Type | Default | Purpose |
|---|---|---|---|
| `attr` | `attribute` | required | The attribute to edit |
| `artifactId` | `` `${number}` `` | required | Owning artifact ID |
| `artifactApplicability` | `applic` | required | Artifact's applicability |
| `disabled` | `boolean` | `false` | Disables editing |
| `conflicted` | `boolean` | `false` | Blocks auto-save when a remote conflict exists |
| `showLabel` | `boolean` | `true` | Controls mat-label visibility (false in grouped mode) |

## Creating artifacts (create-child dialog)

Creating a new artifact from the hierarchy right-click menu uses a **different**
editor than the panel above. The dialog renders `osee-attributes-editor`
(`AttributesEditorComponent` from `@osee/shared/components`) — the in-memory,
not-yet-persisted form editor — whereas the panel uses
`PersistedArtifactAttributeEditorComponent` (auto-save per field). The dialog
collects all values first and creates the artifact in a single transaction.

Component: `CreateChildArtifactDialogComponent`
(`.../artifact-operations-context-menu/dialogs/create-child-artifact-dialog/`).
Opened by `ArtifactOperationsContextMenuComponent.createChildArtifact`.

### Default attribute values

When the user picks an artifact type, the dialog fetches its valid attribute
types and **pre-fills any that have a default value** so the user doesn't retype
common values (e.g. `Extension = "md"` on Markdown types).

**Backend** — `GET /orcs/types/artifact/{artifactTypeId}/attributes`
(`TypesEndpointImpl.getArtifactTypeAttributes`) returns `AttributePojo<?>[]`
where the `value`/`displayableString` carries the default:

- `buildDefaultValuedAttribute(artType, attrToken)` builds each pojo.
- The default comes from `artType.getAttributeDefault(attrType)` — the
  **artifact-type-scoped** default (e.g. Markdown's `.exactlyOne(Extension, "md")`),
  **not** `attrType.getBaseAttributeTypeDefaultValue()`. The base default is
  often `null` (String's base default is null), so the artifact-type default is
  what carries `"md"`. Falls back to empty string when there's no usable default.
- There is **no separate `defaultValue` field** on the wire `attribute` type —
  the seeded `value` is the default.

**Frontend** — the loaded attribute-type tokens (defaults live in each token's
`value`) are the source of the pre-filled values. The dialog keeps them as
signals: `allAttributeTypes` (every valid type) and `visibleAttributes` (the
ones currently in the editor). `AttributesEditorComponent` renders each
attribute's `value` as its starting input value and mutates it in place via
`ngModel`, so `visibleAttributes()` always reflects the latest edits. At submit
time `snapshotData()` builds the payload from `visibleAttributes()`.

> Every visible attribute is submitted — required ones and any the user added —
> even when left at its (possibly empty) default. An added-but-untouched
> attribute is still created, using its seeded default or an empty value when the
> type has no default. `snapshotData()` does **not** filter empties: everything
> shown in the dialog ends up on the created artifact.

### Required-only initial view + add/delete attributes

The create dialog initially shows **only the required attributes** for the
selected type (multiplicity `EXACTLY_ONE`/`AT_LEAST_ONE`), so the user isn't
faced with every optional field up front.

- An `effect()` seeds `visibleAttributes` with the required attributes (each via
  `toSeededAttribute`, which stringifies the token's default `value`) whenever
  the selected type's attributes load.
- The dialog **title bar** (`h1 mat-dialog-title`) holds the shared
  `osee-attribute-toolbar` (add icon button + delete-mode toggle) — the same
  component the artifact editor uses. There is no separate sticky Name/Type
  header; Name and Type are ordinary fields in the dialog content, and the
  attribute editors are listed below them.
- The add button opens the shared `AddAttributeDialogComponent` (reused from the
  attributes-editor-panel) with `allAttributeTypes` and the current
  `visibleAttributes` as `existingAttributes`. Chosen types are appended to
  `visibleAttributes` — **with their default `value` seeded**, same as the
  panel's add flow. The toolbar's `showAdd` is bound to `hasAddableAttributes()`.
- The toolbar's `toggleDeleteMode` drives a `deleteMode` signal, bound to the
  editor's `[allowDelete]`. Only in delete mode do removable attributes show a
  delete control; the editor's `deleteAttribute` output calls `removeAttribute`,
  which filters `visibleAttributes`.

**Default on add (panel + dialog).** When an attribute is added — in the
attributes-editor-panel *or* the create dialog — its editor is pre-filled with
the attribute type's default. The panel's `addAttributes` uses
`getSeededDefaultValue(type)` = the token's server-seeded `value` (e.g.
`Extension → "md"`), falling back to a store-type default (`getStoreTypeDefault`:
Boolean→`false`, Integer/Long→`0`, else `""`). Do **not** revert this to a
store-type-only default — the seeded token `value` is the real per-type default.

#### Shared editor opt-in delete

`AttributesEditorComponent` exposes an opt-in delete affordance so the create
dialog can remove optional attributes without affecting the panel/merge-manager/
actra consumers:

- `allowDelete = input<boolean>(false)` — when `true`, deletable attributes
  render the shared `osee-attribute-delete-button`. The create dialog binds this
  to its `deleteMode` toggle so deletes only appear in delete mode.
- `deleteAttribute = output<attribute>()` — emits the attribute to remove.
- Opt-in (default off) so the three other consumers are unchanged.

#### `updatedAttributes` output emits only changed instances

`AttributesEditorComponent` has two distinct output paths, and only one is emit-only-changed:

- The **create dialog** reads `visibleAttributes()` directly via `snapshotData()` (above) — every
  visible attribute is submitted, unchanged or not. This is unaffected by the below.
- The **`updatedAttributes` output** (used by the actra workflow editor and merge-manager) emits only
  the attributes whose value the user actually changed. On first render the component snapshots each
  instance's baseline value into a `WeakMap` keyed by object reference (the only stable per-instance
  identity, since `[(ngModel)]` mutates `attribute.value` in place and new/duplicate instances share
  id `-1`); `emitUpdatedAttributes()` then emits an instance only when its current value differs from
  that baseline. Clearing a value back to empty still counts as a change (removal), so empty is not
  filtered out — the earlier `value !== ''` filter was removed. This stops a single edit from sweeping
  every non-empty attribute into a consumer's transaction. (See `docs/ai/web/actra.md` for how the
  workflow editor then splits emitted edits into `set`/`add`.)

**`canDelete()` is per-instance, not per-type.** It gates on `allowDelete()` then
delegates to the shared `isAttributeInstanceDeletable(attr, this.attributes())`
(see "Shared multiplicity rules" above): `false` for Name; `true` for optional
types; and for required types only when more than one instance of that type is
present — so extra instances of a required type **are** deletable and only the
last one is locked. Do not simplify it back to `!isRequired()` — that wrongly
hides the delete button on the 2nd..Nth instance of a repeatable required type.

#### Grouped layout — shared `AttributeFieldGroupComponent`

The `Name (count)` header + bordered box shell is a single shared component,
`AttributeFieldGroupComponent` (`@osee/shared/components`), used by **both** the
artifact editor's panel and the create dialog (via the shared editor). It's a
presentational wrapper: `name` + `count` inputs and an `<ng-content>` slot, so
each consumer projects its own instance editors (the panel projects persisted
per-field editors + its collapse toggle; the shared editor projects in-memory
fields). Do not re-inline this grouping — extend the shared component instead.

Grouping is controlled by its **own** input, `groupByType = input<boolean>(false)`
— **independent of `allowDelete`**. When `groupByType` is `true` (the create
dialog sets `[groupByType]="true"`), the shared editor renders the **grouped
layout**: attributes grouped by type; a type with multiple instances uses
`AttributeFieldGroupComponent`; single-instance types render as a plain field.
The default consumers (`groupByType` off) keep the **flat** one-field-per-
attribute layout. The store-type field switch is shared between both layouts via
an `<ng-template #attrField>` + `ngTemplateOutlet`. Native-content (Input Stream)
attributes render only in the flat layout (the create dialog has no native
content).

> Keep grouping (`groupByType`) separate from the delete affordance
> (`allowDelete`). They were coupled once (grouping gated on `allowDelete`),
> which meant turning delete mode off in the create dialog silently disabled
> multi-instance grouping. Delete buttons inside the grouped layout are still
> gated by `allowDelete()` via `canDelete()`.

#### Multiple instances of the same type need unique form-control names

Each rendered field's `[name]` must be unique **per instance**, not just per
type. The editor keys names as `'attr<StoreType>' + attribute.typeId + $index`
(via `let attrIndex = $index` on the `@for`). If the name is keyed only by
`typeId`, two instances of the same type register the same template-driven form
control, Angular collapses them, and the second instance's `ngModel` never binds
— its value is silently lost. Keep the `$index` suffix on every `[name]`.

### Required-field highlighting

The create dialog uses **Angular Material's default** error behavior — a field
turns red only after it's touched/dirty (`ShowOnDirtyErrorStateMatcher`). No
`[errorStateMatcher]` override is set, and the editor is **not** given
`highlightRequiredImmediately`. (An earlier immediate-highlight-on-render variant
was removed in favor of default behavior; `ImmediateErrorStateMatcher` still
exists in `@osee/shared/matchers` and the editor still exposes
`highlightRequiredImmediately` for other potential consumers, but the create
dialog no longer opts in.)

The required-field **asterisk is red** via the app-wide pattern (see
`web-coding-standards.md` → "Required field marker"): each `mat-form-field` sets
`hideRequiredMarker` and renders a red `*` (`tw-text-warning`) inside its
`<mat-label>`; the enum dropdown applies the same internally. There is **no**
`--mat-form-field-required-marker-color` token (it doesn't exist in Material 21).

A required-field **legend lives in the dialog title bar**: when the form is
invalid it shows the red "Required fields (\*) are not all filled out"; when
valid it shows the informational "\* indicates a required field". The Create /
Create & add another buttons stay disabled until the form is valid.

### Create & add another

Users typically create many artifacts of the same type under the same parent.
Rather than re-opening the dialog each time, the dialog has two submit buttons:

| Button | Method | Behavior |
|--------|--------|----------|
| **Create** | `createAndClose()` | Emits the create request (`keepOpen: false`) then closes the dialog. |
| **Create & add another** | `createAndAddAnother()` | Emits the create request (`keepOpen: true`), clears **only the name**, and refocuses the name input. Type and attribute values carry over. |

Both use `exact: true` when matched in Playwright (Create is a prefix of
Create & add another).

Design decisions (from user preference):
- **Per-typed name, no auto-numbering.** The user must type a new name for each
  artifact — no `name (1)`, `name (2)` auto-increment.
- **Attributes carry over** on "add another" (not reset to defaults) so shared
  values are entered once.
- **Same type + parent per session.** Different parent or type = re-open the
  dialog. No multi-parent support inside one dialog.
- Chosen over a multi-line "one name per line" textarea — matches the industry
  standard (Django admin, Jira, Salesforce), gives per-item feedback, lower risk.

### Emit-and-subscribe-once pattern (no nested subscribe)

The dialog does **not** run the create transaction itself. It exposes an RxJS
`Subject` and the opener owns a single bounded subscription. This keeps the flow
as one reactive chain instead of a subscribe inside the dialog plus a subscribe
in the opener.

```typescript
// Dialog: a Subject (not Angular output() — output has no .pipe())
readonly create = new Subject<{
  data: createChildArtifactDialogData;
  keepOpen: boolean;
}>();

createAndAddAnother() {
  this.create.next({ data: this.snapshotData(), keepOpen: true });
  this.data.name = '';
  this.nameInput()?.nativeElement.focus();
}
createAndClose() {
  this.create.next({ data: this.snapshotData(), keepOpen: false });
  this.dialogRef.close();
}
// Builds the payload from the visible attributes (editor mutates their value
// in place). Includes ALL visible attributes, even empty ones, so an
// added-but-untouched attribute is still created with its default/empty value.
// Deep-copied so each emitted request is independent of later edits.
private snapshotData() {
  const attributes = this.visibleAttributes()
    .map((attr) => ({ ...attr, value: `${attr.value ?? ''}` }));
  return { ...this.data, attributes };
}
```

```typescript
// Opener (ArtifactOperationsContextMenuComponent.createChildArtifact):
// one chain, one terminal subscribe, bounded by the dialog lifecycle.
this.branchId$
  .pipe(
    take(1),
    switchMap((branchId) => {
      const dialogRef = this.dialog.open(CreateChildArtifactDialogComponent, {
        data: { name: '', artifactTypeId: '0', parentArtifactId: this.artifactId(),
                attributes: [], operationType },
        minWidth: '60%',
      });
      return dialogRef.componentInstance.create.pipe(
        takeUntil(dialogRef.afterClosed()),        // stream ends when dialog closes
        filter(({ data }) => data && data.name !== '' &&
                data.artifactTypeId !== '0' && data.parentArtifactId !== '0'),
        mergeMap(({ data }) => this.createArtifactTransaction(branchId, data))
      );
    })
  )
  .subscribe();
```

Why these operators:
- **`mergeMap`, not `switchMap`**, for the per-create step — `switchMap` would
  cancel an in-flight create if the user clicks "Create & add another" rapidly.
  `mergeMap` lets every create run to completion.
- **`takeUntil(dialogRef.afterClosed())`** bounds the `create` stream so it
  completes when the dialog closes — no leaked open subscription.
- **`take(1)`** on `branchId$` so the outer stream completes after one open.

### Multiple attribute instances: create, then add the extras

The create transaction sends **separate `{ typeId, value }` objects per
instance** — not an array value. But the two ORCS paths behave differently:

- `createArtifacts[].attributes` → `readAttributes` → `setSoleAttributeFromString`
  (one instance per type; repeated same-type nodes overwrite each other).
- `modifyArtifacts[].addAttributes` → `createAttributeFromString` per node
  (**no dedup** — every node becomes a new attribute instance, even identical
  values). This is the same path the artifact editor's "Add attribute" uses.

So the opener (`createArtifactTransaction`) does a **two-step** transaction via
`splitAttributeInstances`:

1. Create the artifact with the **first** instance of each type
   (`firstPerType`, scalar nodes under `createArtifacts[].attributes`).
2. If any type had extra instances (`extras`), read the new artifact id from the
   create response (`result.results.ids[0]`) and fire a second `performMutation`
   with `modifyArtifacts: [{ id, addAttributes: extras }]` — the non-deduping add
   path — so all instances persist, including identical values.

> Do **not** try to create multiple same-type instances through
> `createArtifacts[].attributes` (array or repeated scalar) — the create path
> collapses them. Use the follow-up `addAttributes` modify for the extras.

### E2E persistence verification pattern

The Playwright coverage (`create-delete.e2e-spec.ts`) verifies these behaviors
**end-to-end against the running backend**, not just in the dialog. Two
verification styles, depending on the case:

- **Single-instance values** (default persists, added-but-untouched persists,
  values carry across "Create & add another"): capture the create response
  (`res.url().includes('orcs/txs')`), read the new id from `results.ids[0]`, GET
  `/orcs/branch/{branchId}/artifact/{id}/related/direct?viewId=-1&includeRelations=false&includeAttributes=true`
  (the JSON endpoint — the plain `/artifact/{id}` path returns HTML) and assert
  on `artifact.attributes`.
- **Multiple instances of the same type** (distinct or identical values): verify
  by **opening the created artifact in the artifact editor** and asserting the
  grouped `attribute-group-header` shows the right count (e.g. "(2)"/"(3)") with
  the expected values. Do **not** verify multi-instance counts via
  `related/direct` — that JSON endpoint does **not** reliably return every
  instance of the same attribute type (it collapses them), so counting from it
  under-reports. The editor loads all instances and is the accurate check. Open
  the new child from the hierarchy tree (it appears under the expanded parent);
  the `searchAndOpenArtifact` helper is flakier mid-suite.

> Enum (`osee-attribute-enums-dropdown`) writes its selected value back to the
> model on an `auditTime(500)` delay. When a test selects an enum value and then
> immediately submits, wait past that window first (e.g. `waitForTimeout(1000)`)
> or the value won't be in the payload. This is real component latency, not just
> a test artifact. The same-value multi-instance test sidesteps this entirely by
> using a type seeded at its default (Qualification Method = Unspecified) and
> adding more instances without any enum selection.
