---
summary: "Angular 18+, Material, Tailwind, signals, httpResource patterns for OSEE web"
tags: [web, angular, material, tailwind, playwright]
fileMatch: "web/**"
---

# OSEE Web Coding Standards

These instructions apply when working with code under the `web/` directory.

Generate code for our repo using **Angular (v18+)**. **Follow our repo style exactly.**

## Component architecture

- Use `@Component` with the `imports` array listing Angular Material and other dependencies (**no NgModule usage**).
- Do not introduce NgModules. Put all dependencies in the Component `imports` array.
- Use `changeDetection: ChangeDetectionStrategy.OnPush`.
- Use `@if` `@else` `@for` `@loading` etc rather than `ngIf` `ngFor` etc.
- Display tooltips for why things are disabled.
- **No member/parameter decorators.** Never use `@Input`, `@Output`,
  `@ViewChild`, `@ViewChildren`, `@ContentChild`, `@Host`, `@HostBinding`,
  `@HostListener`, or `@Inject`. Use the function APIs: `input()`, `output()`,
  `model()`, `viewChild()`, `contentChild()`, `inject()`. Only the class-level
  `@Component`, `@Directive`, `@Injectable`, and `@Pipe` remain.
- **Do not use host bindings.** No `@HostBinding`, `@HostListener`, `@Host`, and
  no `host: {}` metadata for classes/attributes/listeners. Apply classes and
  attributes in the parent's template (or on the root element of the component's
  own template) instead.

## Dependency injection + state

- Use `inject()` for DI (e.g., `MatDialogRef`, `MAT_DIALOG_DATA`, services).
- Use **signals** for local component state if stateful.
- Use RxJS (`BehaviorSubject`/`ReplaySubject`/etc.) only when needed, matching the patterns in our code.
- Use `viewChild()` or `viewChild.required()` if template references to forms or elements are required.
- **Avoid constructors in components.** Prefer field initializers with `inject()` and lifecycle callbacks (`afterNextRender`, effects) for initialization logic. For data loading, use signal-based patterns (`httpResource`, `toSignal()`, `computed()`) which handle async state declaratively without constructor logic. Use a constructor only when logic must run synchronously at creation time before the first render and no signal-based alternative exists (e.g., synchronous batch rendering of pre-loaded local data).

### Signals first

- **Prioritize signals**: `signal()`, `computed()`, `linkedSignal()`, signal
  forms, and `httpResource` for state, derived state, forms, and reads.
- **Minimize `effect()`.** Effects are for true side effects only (logging,
  non-Angular APIs, imperative DOM). Never use an effect to copy one signal into
  another. Instead:
  - Derived read-only value → `computed()`.
  - Derived value that is also locally writable/resettable when a source changes
    (e.g. selected item that resets when the list changes) → `linkedSignal()`.
  - Async load keyed on a signal → `httpResource` / `resource`.
- **Source → sink.** Write every data flow in one direction, from the data source
  to the sink that consumes it (service/resource → `computed`/`linkedSignal` →
  template). Declare sources first and sinks after them, and do not push values
  back upstream or mutate a source from a sink's derivation.

### Prefer reactive chains over manual `subscribe`

Manual `.subscribe()` calls tend to cause side effects and leak open streams.
Prefer declarative composition and keep imperative subscriptions rare and bounded.

- **Prefer signal/declarative sources** (`toSignal`, `httpResource`, `computed`,
  `async` pipe in templates) over `.subscribe()` wherever the value only feeds
  the view or another stream.
- **Never nest `subscribe` inside `subscribe`.** Compose with a flattening
  operator (`switchMap`, `mergeMap`, `concatMap`, `exhaustMap`) so the whole flow
  is one chain with a single terminal `.subscribe()`.
- **Always bound long-lived streams** so they complete. Use
  `takeUntil(<end-signal>)`, `takeUntilDestroyed()`, `take(n)`, or `first()`.
  A subscription that never completes is a leak.
- **Choose the flattening operator deliberately** for repeated/user-triggered
  actions:
  - `switchMap` — cancel the previous inner when a new outer arrives (typeahead,
    latest-wins reads). **Do not** use for writes you don't want cancelled.
  - `mergeMap` — run all inners concurrently; use when every action must complete
    even if the user triggers them rapidly (e.g. a "create & add another" button
    firing repeated create transactions).
  - `concatMap` — queue inners in order (ordered writes).
  - `exhaustMap` — ignore new outers while one is in flight (submit buttons that
    shouldn't double-fire).
- **Expose an RxJS `Subject`, not Angular `output()`, when the parent needs to
  compose the event into a stream** — `output()` has no `.pipe()`. A dialog that
  emits submit requests its opener flattens into a transaction is the canonical
  case (see `docs/ai/web/artifact-explorer-attributes.md` → "Create & add another").

## Angular Material + dialogs

- Use angular materials where possible.
- Use Angular Material dialog primitives: `MatDialogTitle`, `MatDialogContent`, `MatDialogActions`, `MatDialogClose`.
- For dialogs, return values via `MatDialogRef.close(value)`.
- Use explicit interfaces for data passed via `MAT_DIALOG_DATA`.

### Dialog styling (mandatory for all dialogs)

All dialogs must follow this structure and styling:

```html
<h1 mat-dialog-title>
  <div class="tw-flex tw-flex-row tw-items-center tw-gap-2">
    <mat-icon>icon_name</mat-icon>
    Dialog Title Text
  </div>
</h1>
<mat-dialog-content>
  <!-- content -->
</mat-dialog-content>
<div mat-dialog-actions align="end" class="tw-gap-2">
  <button mat-stroked-button class="tw-text-foreground-text" (click)="onCancel()">
    Cancel
  </button>
  <button mat-stroked-button [mat-dialog-close]="data" [disabled]="form.invalid">
    Submit
  </button>
</div>
```

Rules:
- **Title**: `<h1 mat-dialog-title>` with icon + text in a flex row using `tw-gap-2`. No colored backgrounds on the title bar.
- **Actions**: `<div mat-dialog-actions align="end" class="tw-gap-2">`. Always right-aligned with gap.
- **Cancel button**: `mat-stroked-button` with `class="tw-text-foreground-text"`. Always use the word "Cancel" (not "Close" or "Dismiss"). This overrides Material's default primary color to use the neutral foreground color.
- **Submit button**: `mat-stroked-button` (no extra color class). Text describes the action (e.g., "Insert Table", "Ok").
- **Destructive button**: `mat-stroked-button` with `class="tw-text-warning"`. Only for actions that permanently delete or destroy data (e.g., "Delete", "Remove", "Purge"). Never use warning color on Cancel/Close.
- **No `mat-flat-button` or `class="primary-button"`** in dialog actions. Use `mat-stroked-button` for all buttons.

## Empty state messages

When a panel or section has no content to display (e.g., no branch selected, no artifact open, no results), show a helpful empty state message following these rules:

- **Text**: `tw-text-sm tw-opacity-50` — small, muted, not italic.
- **Icons** (if used): same `tw-opacity-50` as the text.
- **Container padding**: `tw-p-4` to align with form field content edges.
- **No italic** — plain text only.
- **Message content**: Tell the user what action to take (e.g., "Select a branch to browse the artifact hierarchy.").

## Icon buttons

- Use `mat-icon-button` for toolbar and panel actions (not `mat-flat-button` or `mat-raised-button` with icons only).
- **Default state**: foreground text color (inherits from theme). No opacity reduction or greying out.
- **Hover**: default Material ripple/circle shading (no custom override needed).
- **Selected/active state**: `tw-text-primary` to indicate the active panel or toggled-on state.
- **Disabled state**: Material handles disabled styling automatically — do not add custom disabled classes.
- Always include `matTooltip` and `aria-label` for accessibility.

Example (activity bar toggle):
```html
<button
  mat-icon-button
  (click)="toggleSection('hierarchy')"
  matTooltip="Artifact Hierarchy"
  aria-label="Artifact Hierarchy"
  [class]="isActive('hierarchy') ? 'tw-text-primary' : ''">
  <mat-icon>account_tree</mat-icon>
</button>
```

## Toggle button groups

- Use `mat-button-toggle-group` for mutually exclusive options (not radio buttons).
- Always add `hideSingleSelectionIndicator` to remove the default checkmark indicator on the selected toggle. This is purely visual — it does not prevent setting a default `[value]` on the group.
- Selected state: **primary background with background-colored text** (filled). Set these Material tokens inline as Tailwind arbitrary properties on the group, with values from the OSEE theme variables (not Material palette variables):
  - `--mat-button-toggle-selected-state-background-color: var(--osee-primary-default)`
  - `--mat-button-toggle-selected-state-text-color: var(--osee-background-background)`
- Never use white text on a colored (filled) background for toggle selections — use the background token so it adapts to light/dark mode.

## Autocomplete dropdowns (clear button)

All autocomplete-style dropdown inputs (`mat-autocomplete`) must include a clear (X) icon button as a `matSuffix` when a value is selected. This lets users quickly reset the field without manually clearing text.

Rules:
- Show the clear button only when there is a selected value (non-empty, non-default).
- Use `mat-icon-button` with `matSuffix`, icon `close`, and `aria-label` describing the action.
- Use `(mousedown)` instead of `(click)` so the button fires before the input's `focusout` event closes the autocomplete panel.
- Call `event.preventDefault()` and `event.stopPropagation()` in the handler to prevent focus loss side effects.
- The handler should reset both the bound value (e.g., route state, signal) and any filter text.

Example:
```html
<mat-form-field appearance="outline" subscriptSizing="dynamic" class="tw-w-full">
  <mat-label>Select a Branch</mat-label>
  <input matInput [matAutocomplete]="auto" ... />
  @if (hasSelection()) {
    <button
      matSuffix
      mat-icon-button
      aria-label="Clear selection"
      (mousedown)="clearSelection($event)">
      <mat-icon>close</mat-icon>
    </button>
  }
  <mat-autocomplete #auto="matAutocomplete" ...>
    ...
  </mat-autocomplete>
</mat-form-field>
```

## Form field appearance

- **Prefer `appearance="outline"`** for all `mat-form-field` elements and shared input components. Outline is the standard style across the app — it provides clear field boundaries and consistent visuals. Use `appearance="fill"` only in legacy table cells (e.g., MIM messaging tables) where the compact fill style is still in use.
- **All form fields use transparent backgrounds** — set globally via `--mdc-filled-text-field-container-color: transparent` in `styles.sass`. This ensures fields inherit the container's background rather than adding their own fill color. Do not override this per-component.
- **`appearance="outline"` is the standard default** for all shared input components (`applicability-dropdown`, `persisted-string-attribute-input`, `persisted-number-attribute-input`, `focus-lost-input`). Outline gives clear field boundaries and works well in standalone editors, dialogs, and panels.
- **Form field components must not define their own padding.** The parent container is responsible for spacing. Outline floating labels need top clearance to avoid clipping:
  - **Multiple outline fields**: `tw-flex tw-flex-col tw-gap-4` on the container, plus `tw-pt-2` (dialog) or `tw-pt-4` (page/panel) for the first field's label.
  - **Single outline input at the top of a dialog**: `tw-pt-2` is sufficient — the dialog title provides separation.

  ```html
  <!-- Dialog with multiple outline fields -->
  <mat-dialog-content class="tw-flex tw-flex-col tw-gap-4 tw-pt-2">
    <mat-form-field appearance="outline" class="tw-w-full" subscriptSizing="dynamic">
      <mat-label>Name</mat-label>
      <input matInput />
    </mat-form-field>
    <mat-form-field appearance="outline" class="tw-w-full" subscriptSizing="dynamic">
      <mat-label>Description</mat-label>
      <input matInput />
    </mat-form-field>
  </mat-dialog-content>
  ```
- Always include `subscriptSizing="dynamic"` unless the field needs a fixed-height hint/error area.
- Prefer Tailwind utility classes for spacing and layout around form fields over custom component styles.

### Customizing shared inputs (`appearance` and `showLabel`)

Shared input components expose signal inputs for context-specific customization:

| Input | Type | Default | Purpose |
|-------|------|---------|---------|
| `appearance` | `'outline' \| 'fill'` | `'outline'` | Controls `mat-form-field` appearance |
| `showLabel` | `boolean` | `true` | Controls whether `<mat-label>` renders (applicability dropdown) |

**When to use each value:**

- **Standalone editors** (artifact explorer, dialogs): Use defaults — outline with label shown.
- **Table cells** (MIM messaging tables, CI dashboard): Use `appearance="fill"` and `[showLabel]="false"`. Fill is more compact in constrained cells, and the column header already identifies the field.

Examples:

```html
<!-- Artifact explorer (defaults: outline + label) -->
<osee-persisted-applicability-dropdown
  [artifactId]="artifact.id"
  [(applicability)]="artifact.applicability" />

<!-- MIM table cell (fill + no label) -->
<osee-persisted-applicability-dropdown
  appearance="fill"
  [showLabel]="false"
  [artifactId]="item.id"
  [(applicability)]="item.applicability" />

<!-- String input in table cell -->
<osee-persisted-string-attribute-input
  appearance="fill"
  [artifactId]="item.id"
  [value]="item.name" />
```

## Form validation error state

Angular Material decides when to paint a field red via an `ErrorStateMatcher`.
The default (`ShowOnDirtyErrorStateMatcher`) only highlights after the control is
dirty or the form is submitted. For most forms that's correct — don't yell at the
user before they've typed.

- **Default behavior:** leave the matcher alone (touch/dirty-based highlighting).
- **Highlight required fields immediately** (before the user touches them) only
  when the form's whole purpose is to show what's blocking submission up front —
  e.g. a create dialog with a disabled submit button and several required fields.
  Use `ImmediateErrorStateMatcher` from `@osee/shared/matchers`, which reports
  `control.invalid` regardless of touched/dirty/submitted state.
- **Make it opt-in on shared editors.** When a shared component (like
  `osee-attributes-editor`) has consumers that want each behavior, expose a
  boolean `input()` (default `false`) and swap the matcher in a `computed()`
  rather than changing the default for everyone.

```typescript
highlightRequiredImmediately = input<boolean>(false);
private readonly immediateMatcher = new ImmediateErrorStateMatcher();
private readonly defaultMatcher = new ShowOnDirtyErrorStateMatcher();
protected readonly errorMatcher = computed<ErrorStateMatcher>(() =>
  this.highlightRequiredImmediately() ? this.immediateMatcher : this.defaultMatcher
);
```

New shared matchers live in `web/apps/osee/src/app/shared/matchers/` and must be
exported from that folder's `public-api.ts` (import via `@osee/shared/matchers`).

## Required field marker

The asterisk (`*`) that marks a required field **must be red** (the warning
color) so required fields read consistently across the app.

Material 21 renders its own required marker via `.mdc-floating-label--required`
with no color token — it just inherits the label color, and there is **no
`--mat-form-field-required-marker-color` token**. Do **not** try to color it by
targeting `.mat-mdc-form-field-required-marker` / `.mdc-floating-label--required`
(that violates the "never target internal Material/MDC classes" rule below).

Instead, suppress Material's marker and render the asterisk yourself:

1. Add `hideRequiredMarker` to the `mat-form-field`.
2. Put a red `*` inside the `<mat-label>` using `tw-text-warning`, shown only
   when the field is actually required.

```html
<mat-form-field appearance="outline" hideRequiredMarker subscriptSizing="dynamic">
  <mat-label>
    Artifact Name @if (isRequired()) {<span class="tw-text-warning"> *</span>}
  </mat-label>
  <input matInput required />
</mat-form-field>
```

For a static always-required field, drop the `@if` and just include the span.
Shared input components that build their own `mat-label` from a string label
(e.g. `osee-attribute-enums-dropdown`) apply the same pattern internally, gated
on their `required` input.

## Styling (Angular Material + Tailwind)

Reach for the first option that works and only escalate when it genuinely can't
express what you need:

1. **Tailwind utility classes** for layout, spacing, colors, and typography.
2. **Material CSS custom property tokens** for Material-specific visuals Tailwind
   can't reach (selected-state colors, indicator heights, control sizes). Tokens
   are Material's public theming API. Set them as Tailwind arbitrary properties
   directly on the element in the template:
   `class="[--mat-button-toggle-height:32px] [--mdc-tab-indicator-active-indicator-height:2px]"`.
   Common tokens: `--mdc-filled-text-field-container-color` (field background),
   `--mat-menu-item-one-line-container-height` (menu item height),
   `--mdc-radio-state-layer-size` (radio touch target).
3. **A component input** such as `appearance="outline"` (borderless fields) when
   no token exists.
4. **Restructure the template, or use a different component**, when the public
   API still can't express it.

Hard rules:

- **Do not put styling in `@Component` metadata** — no `styleUrls:`, no `:host`
  blocks, no ad-hoc `styles:` for appearance. All styling lives in the template
  via Tailwind classes and token arbitrary properties.
- **Never target a component's internal Material/MDC classes**
  (`.mdc-text-field--filled`, `.mat-mdc-menu-item`, `.mat-button-toggle-button`,
  etc.) through **any** mechanism — `::ng-deep`, descendant selectors, or
  Tailwind's `[&_selector]:utility` syntax
  (e.g. `[&_.mat-button-toggle-button]:tw-w-full`). These are implementation
  details that break on dependency upgrades. Use a token or input instead
  (steps 2–4). `::ng-deep` is additionally deprecated — never use it.

**Never turn off view encapsulation.** Do not set
`encapsulation: ViewEncapsulation.None` (or `ShadowDom`) on any component, and
do not add `styles:` blocks to work around it. When a token must reach Material
components nested inside child components, set the token inline with a Tailwind
arbitrary property on the element that wraps them (custom properties inherit
into descendants without needing to disable encapsulation):

```html
<div class="[--mat-form-field-container-color:transparent]">
  <child-with-form-fields />
</div>
```

### Material overrides and the color palette

- **Override Material components inline with Tailwind utilities in the
  template** (e.g. `tw-bg-primary`, `tw-text-warning`). Tailwind utilities are
  emitted as `!important` in this repo, so they win over Material's styles without
  specificity hacks or encapsulation tricks.
- **Use the Tailwind color palette defined for this repo** (see "Theme colors")
  — never the Angular Material palettes or Material theme variables (e.g.
  `mat.$blue-palette`, `--mat-sys-*`, `--mdc-*` color vars) for colors.
  Material component tokens (step 2 above) are still fine for non-color
  sizing/shape tokens, set inline.

## Animations

- **Do not use `@angular/animations`** (`trigger`, `state`, `transition`).
- Register keyframes/animations in the Tailwind config
  (`theme.extend.keyframes` / `theme.extend.animation`) and trigger them from the
  template with Tailwind classes toggled by a signal:

```html
<div [class]="open() ? 'tw-animate-fade-in' : 'tw-animate-fade-out'"></div>
```

## Typing + code style (apply broadly)

- Keep code **strongly typed**.
- Prefer type aliases over interfaces.
- No explicit any.
- Prefer `const` if never reassigned.
- Function names should start with a verb.
- Match our naming and folder structure in imports and selectors.
- Mark `private`, `protected`, `readonly` where applicable, especially for class variables.

## Imports + barrel exports

- **Always prefer barrel imports** (e.g., `@osee/shared/types`, `@osee/shared/services`, `@osee/shared/components`, `@osee/shared/utils`, `@osee/transactions/services`, `@osee/transactions/types`, `@osee/attributes/constants`, etc.) over relative paths when the target is exported from a barrel.
- When creating new shared types, services, or components, **add them to the appropriate `public-api.ts`** barrel so consumers can import via the `@osee/` path.
- Use relative imports only for files within the same feature folder that are not exported from a barrel (e.g., sibling files like `./markdown-editor-examples`).
- **Beware of circular barrel dependencies.** A cycle occurs when barrel A exports a file that (transitively) imports from barrel B, and barrel B exports a file that imports from barrel A. Symptoms include `Cannot read properties of undefined (reading 'ɵcmp')` errors in tests. To break cycles, use a relative import for the specific file instead of the barrel import at the point where the cycle would close.

## Theme colors

The app uses a token-based color system via CSS variables and Tailwind utilities. Colors adapt automatically to light/dark mode.

### Primary palette (blue in light, light-blue in dark)

| Tailwind class | Light mode | Dark mode | Use case |
|---|---|---|---|
| `tw-text-primary` | `#2979ff` (blue-28) | `#4fc3f7` (light-blue-19) | Default primary accent |
| `tw-text-primary-lighter` | `#2962ff` (blue-29) | `#81d4fa` (light-blue-18) | Lighter primary variant |
| `tw-text-primary-darker` | `#0d47a1` (blue-25) | `#29b6f6` (light-blue-20) | Darker primary variant |
| `tw-text-primary-500` | `#2196f3` (blue-21) | `#03a9f4` (light-blue-21) | M2 500-weight primary |

### Warning/error palette (red in both modes)

| Tailwind class | Light mode | Dark mode | Use case |
|---|---|---|---|
| `tw-text-warning` | `#ff1744` (red-28) | `#ff1744` (red-28) | Destructive actions (Delete, Remove) |
| `tw-text-warning-lighter` | `#ef5350` (red-20) | `#ef5350` (red-20) | Lighter warning variant |
| `tw-text-warning-darker` | `#b71c1c` (red-25) | `#b71c1c` (red-25) | Darker warning variant |

### Caution palette (amber, themed per mode)

| Tailwind class | Light mode | Dark mode | Use case |
|---|---|---|---|
| `tw-text-caution` | `#b58a00` (amber-8) | `#ffd54f` (amber-16) | "Not allowed, but not an error" feedback |

`caution` is a single themed token (backed by `--osee-caution-default` in `osee-variables.css`) that resolves to a **darker amber in light mode** and a **brighter amber in dark mode**, so it stays readable on either surface **without a per-use `dark:` variant**. It works with any Tailwind color utility (`tw-text-caution`, `tw-ring-caution`, `tw-bg-caution`). The canonical use is the markdown editor's cross-branch drop guard overlay.

### Usage guidelines

- Use `tw-text-primary` / `tw-bg-primary` for primary-colored text and backgrounds.
- Use `tw-text-warning` for destructive actions only (Delete, Remove, Purge). **Do not use on Cancel/Close buttons.** Do not use hard-coded slot numbers like `tw-text-osee-red-8` — always prefer the semantic `tw-text-warning` token which adapts to the theme.
- Use `tw-text-caution` (amber) for feedback that a thing is **not allowed but is not an error or a destructive action** — e.g. a blocked drop that broke nothing. Reserve the red `tw-text-warning` for genuine errors and destructive actions, so the two read differently. Like the others, prefer the `caution` token over raw `tw-text-osee-amber-*` slots.
- Use the Material `primary-button`, `tertiary-button`, `error-button` CSS classes on `mat-raised-button` / `mat-flat-button` for pre-themed buttons (these use the M3 theming system, not Tailwind).
- For foreground/background semantic tokens (adapt to light/dark automatically): `tw-text-foreground-base`, `tw-bg-background-card`, `tw-bg-background-hover`, etc.
- Prefer semantic color tokens over hard-coded `osee-*` slot numbers. Use `tw-text-primary` instead of `tw-text-osee-blue-28`, use `tw-text-warning` instead of `tw-text-osee-red-8`.

## Templates + Tailwind

- Use Tailwind utility classes in templates for layout and spacing. Ensure all Tailwind classes are prepended by `tw-`.
- Tailwind class order must adhere to `eslinttailwindcss/classnames-order`.
- If Tailwind classes override Angular Material button colors (e.g., `tw-bg-*`, `tw-text-*`), add Tailwind disabled variants so disabled buttons still appear disabled (e.g., `disabled:tw-bg-*`, `disabled:tw-text-*`, `disabled:tw-cursor-not-allowed`).
- To show tooltips on disabled buttons, wrap the button with a `span`/`div` that hosts the tooltip (don't attach the tooltip directly to a disabled button).

## Tooltip text conventions

- **Action labels** (short phrases naming what a button does): Use Title Case, no period. Examples: "Upload Image", "Add Column", "Exit Fullscreen", "Insert or Edit Table", "Preview With Images".
- **Explanatory sentences** (describing state, reasons, or instructions): Use sentence case with a trailing period. Examples: "Editing is disabled.", "Save the artifact first to enable image uploads.", "Click the edit icon to return to editing."
- Never use ALL CAPS for tooltips.

## HTTP + loading patterns

- **All HTTP calls (`httpResource`, `HttpClient`) must live in services, not in components.** Components consume service methods — they never inject `HttpClient` or call `httpResource` directly.
- Prefer `httpResource` for read-only endpoints wherever possible.
- For `text/plain` endpoints, use `httpResource.text(() => url)` or explicitly set `responseType: 'text' as const` in the `httpResource` request object. Do not allow JSON parsing errors for text endpoints.
- Prefer the repo's global refresh pattern:
  - Ensure the `httpResource` factory **reads** `uiService.updateCount()` so it refreshes after updates.
  - After successful non-transaction HTTP mutations (`PUT`, `POST`, `DELETE`) that should trigger refreshes, set `this.uiService.updated = true` in the service layer after the request completes.
- Do not manage per-request disable/loading flags manually. Use either:
  - `resource.isLoading()` for resource-specific loading, and/or
  - `loadingGlobal()` from `HttpLoadingService` (via `toSignal`) for global loading.
- Our `loadingGlobal()` is a **string**. Always compare explicitly:
  - Use `loadingGlobal() === 'true'` / `loadingGlobal() === 'false'` (do not rely on truthy/falsy).

Example pattern:

```typescript
private loadingService = inject(HttpLoadingService);
protected readonly $loadingGlobal = this.loadingService.isLoading;
protected readonly loadingGlobal = toSignal(this.$loadingGlobal, { initialValue: 'false' });
```

## URL state and cross-page carryover (design decision required)

The top navigation links use `queryParamsHandling="merge"` (`top-level-navigation.component.html`),
so **every query param on the current URL is copied onto the next page's URL**. That is how the
selected branch follows the user between pages. It also means any param a page adds and forgets
about becomes junk on every other page: it clutters the URL, can collide with a same-named param
on another page, and can make the next page try to restore state that does not belong to it.

**Whenever you add, change, or remove anything stored in the URL (query param, path segment, or
fragment), you must decide and document its carryover scope. Do not leave it to the default.**
Pick exactly one:

| Scope | Meaning | Who may read it | Typical examples |
|---|---|---|---|
| **Shared** | Intentionally follows the user across pages. | Shared services, any page. | `branchType`, `branchId` (`BranchRoutedUIService`), `view` (`ViewsRoutedUiService`) |
| **Page-local** | Meaningful on one page only. Must be gone from the next page's URL. | Only the owning page. | Open tabs (`tab`, `activeTab`), a selected row, a table filter |
| **Not in the URL** | Ephemeral or private, or too large for a URL. | n/a | Panel widths, drafts, large selections |

Rules:
1. **Default to page-local.** Only make a param shared when other pages genuinely read it and it
   has the same meaning everywhere. A shared param needs a shared service that reads it (like
   `BranchRoutedUIService`) and an entry in the table above.
2. **Prefer the route path for page-local state** when it fits (e.g. Dispatch keeps its tab in the
   path, `/ple/dispatch/publishing/attributes`, so it can never leak through `merge`). Use a query
   param when the state is optional, repeated, or not hierarchical.
3. **A page-local query param must be cleaned up by its owner.** The nav merge is app-wide and
   cannot know which params are local. Remove the params when the owning page is left, and make
   sure the owner's own re-creation (e.g. moving between two routes that both render the same
   component) is not mistaken for leaving. Reference implementation:
   `ArtifactExplorerUrlStateService` (`removeTabParamsOutsideExplorer`, run when the explorer is
   destroyed and the URL is outside its route). If a second feature needs the same cleanup,
   extract it into a shared helper instead of copying it.
4. **Pick a name that cannot collide.** Params from different pages are merged into one URL, so a
   page-local `id` or `filter` can clobber, or be misread as, another page's. Check that no other
   page already uses the name with a different meaning (`grep` the app for `queryParams` /
   `queryParamMap`) and use a specific name.
5. **Treat URL values as untrusted input.** Validate and parse them before use (ids against a
   numeric pattern, enums against a known set) and ignore anything malformed instead of throwing.
   Never build requests, HTML, or shell/SQL fragments from a raw param.
6. **Keep URLs bounded.** Many proxies reject URLs over about 8 KB. If a param can grow with user
   data (a list of ids, a filter set), budget it and decide what happens when it does not fit
   (see `MAX_TAB_PARAM_LENGTH` / `fitTabKeys`).
7. **Write state with the parsed URL tree, not `navigate([])`.** Use
   `router.navigateByUrl(tree, { replaceUrl: true })` for state that changes as the user works so
   it does not flood browser history (see "What to avoid" under Playwright for the named-outlet
   reason). Skip the navigation when the URL would not change.
8. **Do not store state in the fragment (`#`)** unless it is a true in-page anchor. Router helpers
   (`queryParamsHandling`, `queryParamMap`, input binding) do not cover it.

Record the decision in the feature's `docs/ai/` doc as a short "URL state" table: param, scope,
owner, written when, cleared when. Add a Playwright test that leaves the page through the top nav
and asserts that page-local params are gone and shared params remain (see
`tab-url-state.e2e-spec.ts`).

## Errors

- If displaying errors is required, use the ui service:
  - `import { UiService } from '@osee/shared/services';`
  - `uiService = inject(UiService);`
  - `this.uiService.ErrorText = "error message";`
- For a failed server request, show a short message and put the server's reason in the collapsed details: `this.uiService.setErrorTextAndDetails('Failed to save.', summarizeServerError(err))` (`@osee/shared/utils`). Never put a raw response body in the message: server exceptions return a full Java stack trace. The shared error snackbar caps its size and scrolls, but the message should still be one line.

## Required header (top of every file)

Include the Boeing EPL header comment block at the top of every **new** file. The content should be exactly the same, but the comment syntax can be different based on the file type. **Do not modify or update headers on existing files** — leave them as-is (they may have older copyright years or different contributor lists).

```text
/*********************************************************************
 * Copyright (c) 2026 Boeing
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
```

## Formatting and linting

Run all commands from `web/apps/osee/`.

- **Prettier** (format changed files): `npx prettier --write <file1> <file2> ...`
- **ESLint** (lint changed files): `npx eslint <file1> <file2> ...`

**Defer formatting and linting to the very end.** Do **not** run prettier or
eslint after each edit or between steps while implementing a change. Keep editing
and verifying behavior first; formatting/linting is a single final pass, not an
inner-loop step.

- Run them **once, at the end** of a development session (or when the user
  explicitly asks) — as a single batch across **all** files changed during the
  session, not file-by-file as you go.
- This also avoids repeated slow `npx` startups mid-task and keeps the diff
  focused on behavior until the work is otherwise complete.
- Use relative paths from `web/apps/osee/`.

```bash
# Final pass — batch all changed files together
npx prettier --write <file1> <file2> ...
npx eslint <file1> <file2> ...
```

## Playwright E2E tests

Tests live in `web/apps/osee/playwright/specs/` organized by feature area (e.g., `mim/tests/`, `artifact-explorer/tests/`). The framework is `@ngx-playwright/test`.

### Running tests

All commands run from `web/apps/osee/`. The OSEE backend (port 8089) and Angular dev server (port 4200) must be running. Always pass `--config playwright.config.ng.ts` to use the correct project configuration.

**Serve the frontend with plain `ng serve` (DEV mode) for e2e — not a `demo`/`none`/`prod` configuration.** DEV mode authenticates every browser context as a built-in user, which is what the default-`page` tests expect (and what CI serves). Other configurations require an account to be seeded per context, so plain-`page` tests fail with `401 Unauthorized` on their first API call.

```bash
# Run all tests (includes setup)
npx playwright test --config playwright.config.ng.ts

# Run a specific project
npx playwright test --config playwright.config.ng.ts --project "Setup" --project "Artifact Explorer Tests"

# Run tests matching a grep pattern
npx playwright test --config playwright.config.ng.ts --project "Setup" --project "Artifact Explorer Tests" --grep "Table Dialog"

# Run a single test file
npx playwright test --config playwright.config.ng.ts --project "Setup" --project "Artifact Explorer Tests" playwright/specs/artifact-explorer/tests/markdown-editor.e2e-spec.ts

# Run in headed mode for debugging
npx playwright test --headed --grep "should insert a table"

# View last test report
npx playwright show-report
```

**Important:** Always include the `"Setup"` project when running tests — most projects depend on it for database initialization.

### Project structure

- **Config**: `playwright.config.ng.ts` defines `baseURL` (from `playwright/shared/test-config.ts`), test directories, and project dependencies.
- **Shared config**: `playwright/shared/test-config.ts` exports `APP_BASE`, `API_BASE`, and `AUTH_HEADER`. Use these for API calls and `waitForResponse` URL matching — never hardcode `localhost` URLs.
- **Navigation**: Use **relative paths** in `page.goto()` (e.g., `'/ple/artifact-explorer'`, `'/ci/admin'`). The config's `baseURL` handles resolution. Do not use `APP_BASE` for navigation.
- **Test files**: Named `*.e2e-spec.ts`. Include the Boeing EPL header.
- **Helper utilities**: Place shared navigation and setup functions in a `utils/helpers.ts` file within the feature's spec folder. Import and reuse them across tests.
- **Register new test directories**: When creating tests in a new feature folder under `playwright/specs/`, add a corresponding project entry in `playwright.config.ng.ts` with the appropriate `testDir` and `dependencies`.

### Writing effective tests

- **Use accessible locators** in priority order: `getByRole`, `getByLabel`, `getByText`, `getByTestId`. Avoid CSS selectors and XPath — they break on refactors.
- **Add `data-testid` attributes** to components when no accessible locator is available. Prefer this over fragile structural selectors.
- **Prefer adding aria attributes over `data-testid`** when the element lacks a semantic role or label. Adding `role`, `aria-label`, or `aria-labelledby` to the component template improves both accessibility and testability — use `data-testid` only as a last resort when no meaningful aria semantics apply (e.g., a purely decorative wrapper). For tooltips, `matTooltip` (Material 21) renders no `role="tooltip"`, so `getByRole('tooltip')` never matches; assert the overlay by text with `page.locator('mat-tooltip-component').filter({ hasText: '...' }).first()` (the component's public selector, not an internal MDC class).
- **Wait for state, not time.** Use `expect(...).toBeVisible()`, `waitForResponse`, or `waitForSelector` instead of `waitForTimeout`. Fixed timeouts are flaky and slow.
- **Before clicking an element that appears as a result of a previous async step, assert it is present/ready first.** When one action triggers a server round-trip and a re-render (e.g. a workflow transition, a save, a state change) and the next step clicks a control that only appears after that re-render, assert the control with `await expect(locator).toBeVisible()` (or `.toBeEnabled()`) immediately before `.click()`. Do NOT chain clicks across an async boundary assuming the previous one has settled — under CI load the click fires before the control renders, silently misses, and the flow stalls (e.g. a dropdown that never opens, so the item inside it is never clicked). This is the per-element form of "wait for state, not time": gate each click on its own target, not on the timing of the step before it.
- **Commit `updateOn: 'blur'` inputs before you rely on their value or on a validity-gated control.** Some OSEE inputs bind with `[ngModelOptions]="{ updateOn: 'blur' }"` (e.g. the MIM new-platform-type "Name" field), so `fill()` alone does NOT update the model or re-run validation — the value only commits on blur. If a later step depends on that value (or clicks a Next/Submit button gated on the form being valid), blur the input first with `await locator.blur()`. This is especially sharp on forms that rebuild their model object on every edit (the platform-type stepper replaces the whole `platformType` on each enum-set change), where an uncommitted field is silently dropped and the gated button never enables. Blur is also the correct commit trigger for focus-lost auto-save editors — use `locator.blur()` (or `element.evaluate((el) => el.blur())`), never `keyboard.press('Tab')`.
- **Give slow actions their own timeout; don't lean on a big top-level `test.setTimeout`.** Playwright's `actionTimeout` is unset in our config, so an action against an element that never becomes actionable (e.g. `.click()` on a button that stays disabled) inherits the ENTIRE test timeout — a test with `test.setTimeout(600000)` then hangs for ten minutes on one bad click and buries where it stalled. Bound the action instead so it fails fast at its own line: prefer an explicit precondition (`await expect(button).toBeEnabled(); await button.click();`), or set a per-test default with `page.setDefaultTimeout(20000)` at the top of a long test. Keep `test.setTimeout` as a loose ceiling sized just above the test's real runtime, not as the thing that catches a stuck step.
- **On SSE-connected pages, never use `waitForLoadState('networkidle')`.** OSEE opens its real-time stream via `fetchEventSource` (a long-lived request), so the page never reaches network-idle and the wait hangs until timeout. Use the shared SSE-aware helpers in `playwright/shared/sse-helpers.ts` instead:
  - `waitForNetworkIdleIgnoringSse(page)` — resolves when the page's discrete data calls have gone quiet, ignoring the real-time stream (`/events`, presence). The SSE-safe equivalent of `networkidle`.
  - `waitForRealtimeConnected(page)` — resolves when the SSE stream is live (the toolbar's "Real-time sync active." status). A tab must be connected before it can receive cross-user events.
  - `waitForPageReadyForSse(page)` — both of the above. **Call this on every participating page after navigation before any two-user cross-user step.** Acting before a page is settled can no-op the action; asserting before the other tab is connected misses the event. This gate is what makes two-user SSE tests deterministic (both the actra and artifact-explorer real-time specs rely on it). Prefer a concrete web assertion when one cleanly captures readiness; reach for these when no single UI signal does.
  - `waitForPresenceHeartbeat(page)` — resolves when the tab has completed its `POST /orcs/sse/presence/heartbeat`. Presence is heartbeat-driven with a debounce, so `waitForPageReadyForSse` (connected + idle) does NOT guarantee the heartbeat has gone out. Before asserting a presence avatar, start this listener BEFORE opening the editor (so a heartbeat firing during open is not missed) and await both tabs' heartbeats. Waiting on the heartbeat POST is deterministic; a longer avatar-visibility timeout is not.
- **In GET-on-notify flows, the observing tab must be connected BEFORE the acting tab mutates.** OSEE delivers cross-user changes as a notify that triggers a refetch — there is no replay of a notify that fired before a tab subscribed. So a mutation committed while the other tab is still connecting is lost to that tab permanently, and no assertion timeout can recover it. Gate BOTH tabs through `waitForPageReadyForSse` *before* the acting user saves/transitions/creates — not merely before the assertion. This is the sharp, irreversible form of "don't act too early."
- **For two-user tests, create each user's page with the `userPage` fixture** (`playwright/shared/two-user-fixtures.ts`), not a bare `browser.newContext()`. Two-user SSE tests need each user in its OWN context (distinct auth + its own SSE connection), which means contexts created directly off `browser`. The config-level `video`/`trace` only cover the fixture-managed context, so those hand-made contexts get no video and, if a test forgets to close them, leak. The `userPage` fixture solves both: call `const joe = await userPage(DEMO_USERS.joe)` (no manual close, no `testInfo`), and its teardown always closes every context it created and retains each one's video **only on failure** (attached to the report), deleting it on pass. Use `newUserPage(browser, user)` only for a short-lived setup page you close yourself (it records no video); use `userPage` for the users whose interaction the test actually exercises.
- **Keep tests independent.** Each test should set up its own state. Use `test.beforeEach` for shared navigation, not shared mutable state between tests.
- **A test must run identically on a retry.** Retries (and `--repeat-each`) re-run the test body but do NOT re-run `beforeAll`, so a test that mutates shared state (created once in `beforeAll`) starts a retry from the ALREADY-mutated state, not a clean one. This breaks two ways: (1) the retry silently tests a different state than the first attempt, so its screenshot/trace no longer explains the original failure; (2) the mutation may now be a no-op (e.g. renaming a field to a value it already holds fires no save, so a `waitForResponse` hangs). Make each test idempotent: create its own state in `beforeEach` (or reset it there), OR derive mutation targets from the current state / a unique value (e.g. `` `Name ${Date.now()}` ``) so the action is always a real change regardless of leftover state. Do not rely on a sibling test having reset the shared artifact. Per the auto-save guidance below, a **unique artifact per test** is the most robust form of this.
- **Use `test.describe` blocks** to group related tests and share setup via `beforeEach`.
- **Assert on outcomes, not implementation.** Check that the user sees the right content — don't assert internal class names or DOM structure that could change.
- **One logical behavior per test** — or consolidate related behaviors that share setup cost. Multiple related `expect` calls verifying different aspects of a single workflow are fine. Separate tests for unrelated features that could run in parallel.

### Writing robust tests

- **Verify data, not just visibility.** When a dialog or form loads data, assert the actual field values — not just that the element appeared.
- **Verify outputs end-to-end.** If a user action produces output (text, DOM changes, downloads), assert the output contains the expected structure and content.
- **Test programmatic state via `page.evaluate()`** when no visible indicator exists — e.g., reading selection ranges, scroll positions, or computed values from the DOM.
- **Use `locator.filter({ hasText })` for icon-only buttons** — buttons with only an icon and no label often lack accessible names. Filter by the icon's text content.
- **Scope locators to reduce ambiguity** — prefer `page.locator('section button')` over `page.getByRole('button')` when multiple buttons share similar names across different page regions.
- **Opening a `mat-select` can swallow a single click** — when the trigger just rendered or reflowed (e.g. a select in a just-opened dialog or wizard step), one `.click()` may not open the overlay, so the option never renders and the wait for it times out even though its data loaded fine. Use `openSelectAndChooseOption(trigger, option, { clickTarget?, optionTimeout? })` from `playwright/shared/select-helpers.ts`: it re-drives the open until `option` is visible (guarded so it never re-clicks an already-open panel) then clicks it, or `clickTarget` for a multi-select pseudo-checkbox. Not for `.fill()`-driven search autocompletes (next bullet) — it opens the trigger, it doesn't type a filter.
- **Type into a debounced-search autocomplete with `pressSequentially`, not `fill`.** Autocompletes whose options come from a server search driven by the input's `valueChanges` with a `debounceTime` (e.g. the branch selector and the MIM Platform Type dropdown) need per-character input. `fill()` sets the value in one shot and emits a single input event that the debounce can coalesce or mis-time, so the search never fires and the listbox stays empty. Use `await input.click({ force: true }); await input.fill(''); await input.pressSequentially('value');` then assert the option is visible before clicking it. (Plain `mat-select` overlays with static options are fine to open with a click — this only applies to search-backed autocompletes.)
- **Drive Angular CDK drag-and-drop with a hover/press/double-hover/release sequence, not `dragTo` or coordinate math.** OSEE's draggable surfaces (the artifact hierarchy's `cdkDrag` nodes dropped onto the relations editor or the markdown editor) use **Angular CDK** drag, which is pointer-based — Playwright's `locator.dragTo()` (HTML5 DnD) does not drive it, and a hand-rolled `mouse.move(x,y)` sequence is unreliable (CDK needs its enter registered). The proven pattern (used by `mim/traceability` and `artifact-explorer/markdown-artifact-link`) is: `await source.hover(); await page.mouse.down(); await target.hover(); await target.hover(); await page.mouse.up();` — the **double** `target.hover()` is required so CDK registers the drop-list enter before release. The drop routes to the `cdkDropList` by geometry regardless of any overlay on top.
- **During a CDK drag, `mouseenter`/`mousemove` are suppressed on the page — use `pointermove` (or CDK's own position) to track the pointer.** If a drop target needs to react to *where* within it the pointer is mid-drag (e.g. the markdown editor's split "embed vs. link" overlay), a `(mouseenter)`/`(mousemove)` handler will not fire during the CDK drag. Bind `(pointermove)` and compute the region from the event's coordinates relative to the element's `getBoundingClientRect()`. In a test, assert the resulting visible state (the highlighted half), not the mouse events.

### Testing auto-save (focus-lost) editors

The artifact explorer uses persistent editors that save automatically when focus leaves the editor. To avoid test state leaking between tests:

- **Use a unique artifact per test.** Each test that modifies editor content should open a different artifact. This eliminates cross-test interference entirely — no blur-save waits needed.
- **Use parallel mode** when each test has its own artifact. Serial mode is only needed if tests intentionally share state.
- **The table dialog reads from the textarea's DOM value directly**, not from the backend. No save is needed before opening the dialog — just `fill()` and click the toolbar button.
- **For cursor positioning**, use `page.evaluate()` to set `selectionStart`/`selectionEnd` after `textarea.click()`. No blur dispatch needed.
- **Scope dialog button locators to `mat-dialog-container`** to avoid matching buttons behind the dialog backdrop.
- **Test disabled states and their explanations** — verify the button is disabled and that the user receives feedback explaining why (tooltip, message, etc.).
- **Use `.first()` for tooltip assertions** — Angular Material can leave stale tooltip overlays in the DOM. Use `.first()` when asserting tooltip visibility to avoid strict-mode violations.

### Patterns to follow

```typescript
import { test, expect } from '@ngx-playwright/test';

test.describe('Feature Name', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/ple/feature-route');
    // shared setup: select branch, wait for load, etc.
  });

  test('should do the expected thing', async ({ page }) => {
    await page.getByRole('button', { name: 'Action' }).click();
    await expect(page.getByText('Expected Result')).toBeVisible();
  });

  test('should verify data was parsed correctly', async ({ page }) => {
    // Set up known state
    const textarea = page.getByRole('textbox', { name: 'Editor' });
    await textarea.fill('known input');

    // Trigger action
    await page.getByRole('button', { name: 'Edit' }).click();

    // Verify the dialog fields contain parsed data
    await expect(page.getByRole('textbox', { name: 'Field 1' })).toHaveValue('expected');
  });

  test('should verify selection covers correct range', async ({ page }) => {
    const textarea = page.getByRole('textbox', { name: 'Editor' });
    await textarea.fill('before\\ntarget content\\nafter');

    await page.getByRole('button', { name: 'Select' }).click();

    const selection = await page.evaluate(() => {
      const ta = document.querySelector('textarea') as HTMLTextAreaElement;
      return ta.value.substring(ta.selectionStart, ta.selectionEnd);
    });
    expect(selection).toContain('target content');
    expect(selection).not.toContain('before');
  });
});
```

### What to avoid

- **Hardcoded URLs** — use relative paths for `page.goto()` and `APP_BASE` only for `waitForResponse` or API request matching.
- **Local-only data** — never hardcode branch names, artifact names, or IDs that only exist in your local database. Tests run against CI's demo database which is initialized by Setup projects. Use branch/artifact names created by the Setup scripts (e.g., `'MIM Demo'`, `'SAW Product Line'`, `'SAW PL Hardening Branch'`). When writing tests with `playwright codegen`, replace any local-specific names with the CI equivalents before committing.
- **`keyboard.press('Tab')` for triggering blur/save** — in headless mode, Tab doesn't reliably move focus away from an element. Use `element.evaluate((el) => el.blur())` instead to programmatically trigger blur. This works consistently in both headed and headless modes.
- **`router.navigate([])` from root-level services** — when a singleton service (like `BranchRoutedUIService`) calls `router.navigate([], { queryParams, queryParamsHandling: 'merge' })`, Angular resolves `[]` relative to the root route, which can strip named outlets and cause 404s on pages with child routes. Use `router.navigateByUrl(tree)` with a parsed URL tree instead — it preserves the full URL structure including outlets and only updates query params.
- **Chained `waitForTimeout`** — replace with proper waitFor conditions.
- **Overly specific selectors** — `page.locator('div > span:nth-child(3)')` will break on any layout change.
- **Tests that depend on execution order** — use `test.describe.configure({ mode: 'serial' })` only when tests genuinely share state (e.g., multi-step workflows like branch creation then commit).
- **Screenshot-only tests** — screenshots are for documentation, not assertions. Always pair with `expect` calls.
- **Testing only that something is visible** — always verify the content/value, not just presence. A dialog opening is not enough; verify the data inside it.
- **Using `getByRole('button', { name: 'tooltip text' })` for icon buttons** — `matTooltip` doesn't set accessible name. Use `.filter({ hasText: 'icon_name' })` instead.

### Writing efficient tests

Page navigation is the primary time cost (~5s per test). Minimize it:

- **Enable parallel execution.** Add `test.describe.configure({ mode: 'parallel' })` at the top of each describe block whose tests are independent (no shared mutable state). This runs tests across multiple workers simultaneously.
- **Consolidate related assertions into fewer tests.** Group assertions that test the same feature area into one test with multiple steps. A single test that verifies "insert with caption, insert without caption, and edit existing caption" is faster than three separate tests each paying the navigation cost. Use `await test.step('step name', async () => { ... })` to label each phase — failure reports will show exactly which step failed.
- **Reset state within a test instead of relying on fresh navigation.** Use `textarea.fill('')` or similar resets between sub-steps within a consolidated test rather than creating a new test.
- **Keep `beforeEach` minimal.** Only include shared navigation. Dialog-specific setup (opening the table dialog) belongs in individual tests or a nested describe's own `beforeEach`.
- **Never let one test mutate state that another test depends on.** If a test renames an artifact, edits data, or changes configuration, either undo the change at the end of that test or consolidate the dependent steps into a single test. Tests that rely on execution order or shared mutable state are fragile in parallel runs. When multiple sequential steps share state (e.g., rename → verify → close), combine them into one test with labeled steps rather than splitting across separate tests.

### Debugging failing tests

When a test fails — locally or in CI — read the captured artifacts before changing any code. A timeout on `waitForResponse` or `toBeVisible` tells you *where* the test stopped, not *why*; the artifacts almost always show the real cause (wrong state, a validation error toast, an element that never rendered). Guessing from the error line alone leads to patching the symptom (bumping a timeout) instead of the cause.

The config runs with `retries: 0`, `trace: 'retain-on-failure'`, and `video: 'retain-on-failure'`, so a failing test always leaves a full first-run record and a passing one leaves nothing. Artifacts land in `web/apps/osee/test-results/<test-dir>/` (per test) and are uploaded by CI on failure. For each failure, check them in this order:

- **`error-context.md`** — the accessibility snapshot of the page at the moment of failure. This is the fastest signal: it shows the actual rendered state (current workflow state, field values, which buttons exist) and any visible error/toast text. A failing transition that "hung" often has a `[Field] is required for transition` alert sitting right there in the snapshot — the transition was rejected, not slow.
- **`test-failed-*.png`** — the failure screenshot(s). Confirms visually what the snapshot describes and catches purely visual issues (overlay covering a button, wrong tab focused).
- **`*.webm` / `attachments/user-video-*.webm`** — the video. Watch it to see how the page reached the failing state. For two-user tests the `userPage` fixture attaches one video per user (`user-video-0` = first user created, `user-video-1` = second); compare them to see which side missed an event.
- **`trace.zip`** — open with `npx playwright show-trace trace.zip` for the full timeline: every action, network request, and DOM snapshot. Use it to confirm whether an expected request fired at all (e.g. filter for `/ats/action/transition`) and what it returned. A `waitForResponse(... status === 200)` that hangs usually means the request happened but returned a non-200 — the trace shows the real status and body.

Reproduce locally with the same filters CI used, `--headed` to watch it, and `page.pause()` to freeze at a step and inspect the live DOM:

```bash
npx playwright test --config playwright.config.ng.ts --project "Setup" --project "Actra Tests" --grep "branch creation" --headed --workers 1
```

Fix the root cause the artifacts point to — a wrong start state, an unfilled required field, a race where a tab acted before it was SSE-connected — rather than widening a timeout. If the artifacts show the page in a state the test did not expect (e.g. a workflow born in a different state than assumed), the cause may be on the server/demo-data side, not in the test.

## After development checklist

Before presenting changes as complete, **ask the user** if you should run through these steps. Do not perform them automatically during development — only when the user approves or at the end of a development chunk.

1. **Format and lint** — Run prettier and eslint on changed files (see [Formatting and linting](#formatting-and-linting) above). The `/web-lint-prettier-changed` hook automates this.
2. **Build check** — Verify no TypeScript diagnostics exist in changed files.
3. **Run relevant tests** — Identify which Playwright test suites cover the changed components (`playwright/specs/` by feature area). Run them per the instructions in [Running tests](#running-tests). If failures occur, diagnose and fix before presenting the result.
4. **Code review** — Trigger the "Review Changed Code" hook (`.kiro/hooks/code-review.kiro.hook`) to review all changed web and Java files for code quality, bugs, and standards adherence.
5. **URL state check** — If the change adds or alters anything in the URL (query param, path segment, fragment), confirm its carryover scope (shared, page-local, or not in the URL) is decided, documented, and cleaned up on leave, per [URL state and cross-page carryover](#url-state-and-cross-page-carryover-design-decision-required).
6. **Review documentation** — Check if any `docs/ai/` files describe components, patterns, or architecture that was modified. If docs reference stale class names, signal names, CSS classes, or file paths, propose updates and wait for approval before writing. Keep docs concise and factual — describe what IS, not what was.
