---
summary: "Top-level navigator (side nav): structure file, sections, row layout, active-item styling, and the selectors Playwright relies on"
tags: [web, navigation, navigator, layout, playwright]
fileMatch: "**/layout/lib/navigation/**,**/navigation-element.ts,**/ci-dashboard-navigation-structure.ts"
---

# Top-Level Navigator

The side navigator (`TopLevelNavigationComponent`, `web/apps/osee/src/app/layout/lib/navigation/top-level-navigation/`) renders `navigationStructure` from `top-level-navigation-structure.ts`. Zenith's entries come from `ciNavigationStructure`, spread into that list.

## Structure

- **Elements** - each `navigationElement` is a dropdown (`isDropdown: true`, has `children`) or a leaf (`routerLink`). `requiredRoles` hides an element from users without the role; `usesBranch` keeps the branch query params on navigation.
- **Sections** - top-level elements may set `section` (`Applications`, `Administration`, `Account`). A heading renders once per run of consecutive elements with the same section, so keep each section's elements together. A heading disappears when none of its elements are visible to the user.
- **Labels are lookup keys** - routes find their page title by label (e.g. `navigationStructure[0].children.find((page) => page.label === 'Branch Access')`), so renaming a label breaks that route's title.

## Rendering

- **One row layout** - every row uses the `rowLabel` template (icon + label), so icons and text align at every depth. Group rows are 40px, child rows 36px (`--mat-list-list-item-one-line-container-height`). Children sit behind a left guide line.
- **Active item** - the selected leaf, or a collapsed group containing it, uses `tw-bg-primary` with background-colored text. The text color must be set through the list item's label tokens (`--mat-list-list-item-label-text-color` and its hover/focus variants), because Material's inner label element ignores a color class on the row. An open group containing the active page gets a primary-colored label.
- **Chevron** - one `expand_more` icon rotated -90deg when collapsed.

## Testing

- Playwright finds rows as `osee-top-level-navigation mat-list-item` with `data-active="true|false"` (see `navigation-highlighting.e2e-spec.ts`); keep both.
- Find nav links by role and accessible name, scoped to the navigator: `page.locator('osee-top-level-navigation').getByRole('link', { name: 'Artifact Explorer' })`. Do not match on icon text (`'travel_explore Artifact'`); whitespace between icon and label is not guaranteed, and the PLE home page has links with the same names.
