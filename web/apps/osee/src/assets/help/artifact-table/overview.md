# Artifact Table

The artifact table shows a set of artifacts as rows, one artifact per row, with their fields and attributes as columns. It is read-only unless opened in an editable context.

## Branch context

The info (ⓘ) button in the toolbar shows the branch this table is bound to — hover it to see the branch name and id. The table carries its own branch context, so it keeps showing the artifacts from that branch even if the application's current branch changes.

## Filtering

Use the filter box in the toolbar to narrow the rows. It matches your text (case-insensitive) against every visible column — the Name, Artifact Type, Artifact Id, and all attribute values (for an attribute with several values, any one of them can match). Clear the filter with the X button to show every row again. If nothing matches, a message below the column headers says so; change or clear the filter to see rows again. Your sort stays in place.

## Columns

The table always starts with three fixed columns: **Name**, **Artifact Type**, and **Artifact Id**.

After those come attribute columns, derived from the artifacts in the table:

- **Populated attributes** appear first (left side) — any attribute that has a value on at least one of the artifacts. The most widely populated attributes are ordered first.
- **Valid-but-empty attributes** appear to the right — attributes that are valid for the artifact types in the table but have no values yet. Their headers are slightly dimmed.

When a table contains artifacts of different types, a cell shows a muted dash (—) when that attribute does not apply to the row's artifact type, versus a blank cell when the attribute applies but has no value.

## Sorting

Click a column header to sort by that column. Click again to reverse the direction, and a third time to clear the sort. The active sort column is highlighted and shows an arrow, and the whole column is tinted so you can read the ordering top to bottom.

## Reordering columns

Drag a column header left or right and drop it onto another column to change the column order. The column being dragged dims, and the drop target shows a colored edge.

## Resizing columns

Each column is separated by a vertical divider. Hover the divider until the resize cursor appears, then drag left or right to change the column width.

- **Double-click** a divider to auto-fit the column back to the width of its header label.
- Columns never shrink narrower than their header name, so column names are always fully readable. Cell values that are too wide for their column are truncated with an ellipsis; hover a cell to see its full value.

## Editing a value

When the table is editable (opened against a working branch) and the column metadata has finished loading, hold **Ctrl** (or **Cmd** on Mac) and click an editable cell to open a dialog that edits the attribute in that cell. The **Name** column and any attribute column are editable; **Artifact Type** and **Artifact Id** are not, and cells that don't apply to a row's artifact type (shown as a dash) can't be edited. The editor matches the attribute's type — a toggle for yes/no, a dropdown for enumerated values, markdown, or a text field — and saves automatically when you change the value or click away; close the dialog with **Done**. Closing the dialog any way (Done, clicking outside it, or Escape) also saves a value you were still typing.

If another user changes the same attribute while you have an unsaved change in the dialog, the dialog keeps what you typed and shows a warning instead of saving over their change. Use the warning's resolve button to compare the two values and pick one, or its discard button to drop your change and see theirs. The dialog stays open until you do one of these.

## Attributes with multiple values

Some attributes can hold several values on one artifact. The table keeps one column per attribute and shows all of the values in the cell, separated by "; ". When a cell has more than one value, a small number after the text shows how many values there are, even if the text is cut off. Hover the cell to see each value on its own line. Sorting uses the combined text.

Ctrl-click such a cell to edit every value in one dialog:

- **Add Value** adds another value, pre-filled with the attribute's default. It only appears when the attribute allows another value; an attribute that holds at most one value only offers it while it is empty.
- The remove button next to a value deletes it immediately, without asking for confirmation. It is disabled (hover for the reason) for the Name, and for the last value of an attribute that requires at least one.
- An attribute with no values shows "No values." and, where allowed, **Add Value**.

The dialog and the table cell update as soon as the change is saved.

## Large selections

With hundreds of artifacts the table only draws the rows near the visible area and fills the rest with blank space, so scrolling stays smooth. Sorting, filtering, and the scrollbar still cover every row. When another user changes one of the artifacts, only that row is refreshed, and your sort, filter, column order, and column widths are kept.

## Row density

Rows are intentionally compact and limited to a single line so that as many artifacts as possible are visible at once. The header row stays pinned to the top as you scroll.
