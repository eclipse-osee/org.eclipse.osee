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
import { moveItemInArray } from '@angular/cdk/drag-drop';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	linkedSignal,
	signal,
	viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import {
	MatFormField,
	MatPrefix,
	MatSuffix,
} from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatDialog } from '@angular/material/dialog';
import { MatSort, MatSortHeader, Sort } from '@angular/material/sort';
import { MatTooltip } from '@angular/material/tooltip';
import {
	MatCell,
	MatCellDef,
	MatColumnDef,
	MatHeaderCell,
	MatHeaderCellDef,
	MatHeaderRow,
	MatHeaderRowDef,
	MatRow,
	MatRowDef,
	MatTable,
	MatTableDataSource,
} from '@angular/material/table';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import { ArtifactLoaderService } from '@osee/artifact-with-relations/services';
import { isValidAttr } from '@osee/attributes/types';
import {
	ArtifactChangeNotificationService,
	ArtifactUiService,
	BranchInfoService,
	UiService,
} from '@osee/shared/services';
import {
	catchError,
	combineLatest,
	filter,
	forkJoin,
	map,
	merge,
	of,
	startWith,
	switchMap,
} from 'rxjs';
import { attribute } from '@osee/attributes/types';
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';
import { HelpAnchorDirective } from '../help-drawer/help-anchor.directive';
import { HelpButtonComponent } from '../help-drawer/help-button.component';
import { HelpTopicRegistryService } from '../help-drawer/help-topic-registry.service';
import { AttributeEditDialogComponent } from './attribute-edit-dialog/attribute-edit-dialog.component';
import {
	artifactTableColumn,
	buildDefaultColumns,
	validAttributeType,
} from './artifact-table-column';

/** Default and minimum column widths, in pixels. */
const DEFAULT_COLUMN_WIDTH = 180;
const MIN_COLUMN_WIDTH = 60;

/**
 * Reusable table that renders a set of artifacts (given a list of ids) as rows.
 *
 * This component is intentionally NOT an editor by name: editing is an optional mode
 * controlled by {@link editable}, defaulting to read-only. The default column model (Name,
 * Artifact Type, Artifact Id, then populated attributes, then valid-but-empty attributes) is
 * computed from the selection; see docs/ai/web/artifact-table.md "Default column model".
 *
 * Columns can be click-sorted (with the active column highlighted), reordered by dragging
 * their headers, and resized via a handle on the right edge of each header. Rows are kept to
 * a single truncated line to maximize how many are visible at once.
 *
 * Data loads from the current branch/view (via {@link UiService}) unless {@link branchId} /
 * {@link viewId} overrides are supplied. There is no batch "get many by id" endpoint today,
 * so artifacts load with one request each.
 */
@Component({
	selector: 'osee-artifact-table',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		MatTable,
		MatColumnDef,
		MatHeaderCell,
		MatHeaderCellDef,
		MatCell,
		MatCellDef,
		MatHeaderRow,
		MatHeaderRowDef,
		MatRow,
		MatRowDef,
		MatSort,
		MatSortHeader,
		MatIcon,
		MatIconButton,
		MatFormField,
		MatInput,
		MatPrefix,
		MatSuffix,
		MatTooltip,
		MatProgressSpinner,
		HelpButtonComponent,
		HelpAnchorDirective,
	],
	templateUrl: './artifact-table.component.html',
	styleUrl: './artifact-table.component.scss',
	// Fill the parent so the full-height flex layout (toolbar + scrollable table) resolves.
	host: {
		class: 'tw-block tw-h-full',
	},
})
export class ArtifactTableComponent {
	private uiService = inject(UiService);
	private artifactLoader = inject(ArtifactLoaderService);
	private artifactUiService = inject(ArtifactUiService);
	private branchInfoService = inject(BranchInfoService);
	private changeNotification = inject(ArtifactChangeNotificationService);
	private helpRegistry = inject(HelpTopicRegistryService);
	private dialog = inject(MatDialog);

	/** Register this table's help topic so the help button can open it. */
	protected readonly helpTopicId = 'artifact-table';
	private readonly _registerHelp = this.helpRegistry.register({
		id: this.helpTopicId,
		label: 'Artifact Table',
		markdownPath: 'assets/help/artifact-table/overview.md',
		// Section order mirrors the headings in overview.md. All anchor to the table header
		// (the one highlightable anchor this component exposes).
		sections: [
			{
				id: 'branch-context',
				label: 'Branch context',
				anchorId: 'artifact-table-header',
			},
			{
				id: 'filtering',
				label: 'Filtering',
				anchorId: 'artifact-table-header',
			},
			{
				id: 'columns',
				label: 'Columns',
				anchorId: 'artifact-table-header',
			},
			{
				id: 'sorting',
				label: 'Sorting',
				anchorId: 'artifact-table-header',
			},
			{
				id: 'reordering-columns',
				label: 'Reordering columns',
				anchorId: 'artifact-table-header',
			},
			{
				id: 'resizing-columns',
				label: 'Resizing columns',
				anchorId: 'artifact-table-header',
			},
			{
				id: 'editing-a-value',
				label: 'Editing a value',
				anchorId: 'artifact-table-header',
			},
		],
	});

	/** Ids of the artifacts to load as rows. */
	artifactIds = input.required<string[]>();

	/** Reserved for a later edit mode; read-only until inline editing lands. */
	editable = input<boolean>(false);

	/** Optional branch override; defaults to the current branch from UiService. */
	branchId = input<string>();

	/** Optional view override; defaults to the current view from UiService. */
	viewId = input<string>();

	private branchId$ = toSignal(this.uiService.id, { initialValue: '' });
	private viewId$ = toSignal(this.uiService.viewId, { initialValue: '' });
	/** Current branch type ('working' | 'baseline' | ...), used to gate editing. */
	private branchType = toSignal(this.uiService.type, { initialValue: '' });

	/**
	 * The branch this table is bound to — its own stored branch context, independent of the
	 * app's current branch once an override is supplied.
	 */
	protected effectiveBranchId = computed(
		() => this.branchId() ?? this.branchId$()
	);
	protected effectiveViewId = computed(() => this.viewId() ?? this.viewId$());

	/** Branch name for the effective branch id, resolved for display in the toolbar. */
	protected branchName = toSignal(
		toObservable(this.effectiveBranchId).pipe(
			switchMap((branchId) => {
				if (!branchId || branchId === '0' || branchId === '-1') {
					return of('');
				}
				return this.branchInfoService.getBranch(branchId).pipe(
					map((branch) => branch?.name ?? ''),
					catchError(() => of(''))
				);
			})
		),
		{ initialValue: '' }
	);

	protected dataSource = new MatTableDataSource<artifactWithRelations>([]);
	private sort = viewChild(MatSort);

	/** Free-text filter applied across the visible columns' cell text. */
	protected filterText = signal<string>('');

	constructor() {
		this.dataSource.sortingDataAccessor = (artifact, columnKey) =>
			this.sortValue(artifact, columnKey);
		this.dataSource.filterPredicate = (artifact, filter) =>
			this.matchesFilter(artifact, filter);

		// Keep the data source wired to the loaded rows and the sort directive.
		effect(() => {
			this.dataSource.data = this.data();
		});
		effect(() => {
			const sort = this.sort();
			if (sort) {
				this.dataSource.sort = sort;
			}
		});
		// Push the filter text into the data source (lowercased, trimmed).
		effect(() => {
			this.dataSource.filter = this.filterText().trim().toLowerCase();
		});
	}

	onFilterInput(event: Event) {
		this.filterText.set((event.target as HTMLInputElement).value);
	}

	clearFilter() {
		this.filterText.set('');
	}

	/**
	 * Loaded rows. `undefined` while a load is in flight (template shows a spinner); `[]` when
	 * there is nothing to show.
	 */
	private rows = toSignal(
		combineLatest([
			toObservable(this.artifactIds),
			toObservable(this.effectiveBranchId),
			toObservable(this.effectiveViewId),
		]).pipe(
			switchMap(([ids, branchId, viewId]) => {
				if (!branchId || ids.length === 0) {
					return of<artifactWithRelations[]>([]);
				}
				const idSet = new Set(ids);
				// Reload the rows whenever one of this table's artifacts changes on this branch
				// (local saves feed the same stream via performMutation → emitLocalChange, so
				// the acting tab refreshes too), or after an SSE reconnect. `startWith` does the
				// initial load.
				const reload$ = merge(
					this.changeNotification
						.forBranch(branchId)
						.pipe(filter((inv) => idSet.has(inv.artifactId))),
					this.changeNotification.resync$
				).pipe(startWith(undefined));
				return reload$.pipe(
					switchMap(() =>
						forkJoin(
							ids.map((id) =>
								this.artifactLoader.getArtifact(
									branchId,
									id,
									viewId
								)
							)
						)
					)
				);
			})
		),
		{ initialValue: undefined }
	);

	protected loading = computed(() => this.rows() === undefined);
	protected data = computed(() => this.rows() ?? []);

	/** Stable row identity for MatTable so rows are not torn down/rebuilt needlessly. */
	protected trackByArtifactId = (
		_index: number,
		artifact: artifactWithRelations
	) => artifact.id;

	/** Distinct artifact *type* ids present in the loaded rows. */
	private artifactTypeIds = computed(() => [
		...new Set(this.data().map((a) => a.typeId)),
	]);

	/**
	 * Valid attribute types per artifact type id, fetched once per distinct type in the
	 * selection. Used to surface the valid-but-empty column group; while this is loading the
	 * table still renders the fixed + populated columns.
	 */
	private validTypesByArtifactType = toSignal(
		toObservable(this.artifactTypeIds).pipe(
			switchMap((typeIds) => {
				if (typeIds.length === 0) {
					return of(new Map<string, validAttributeType[]>());
				}
				return forkJoin(
					typeIds.map((typeId) =>
						this.artifactUiService
							.getArtifactTypeAttributes(typeId)
							.pipe(
								switchMap((attrs) =>
									of<[string, validAttributeType[]]>([
										typeId,
										attrs.map((a) => ({
											typeId: a.typeId as `${number}`,
											label: a.name ?? a.typeId,
											template: a,
										})),
									])
								)
							)
					)
				).pipe(switchMap((entries) => of(new Map(entries))));
			})
		),
		{ initialValue: new Map<string, validAttributeType[]>() }
	);

	/**
	 * Precomputed attribute cell text per artifact, keyed artifactId -> attributeTypeId ->
	 * display text, where `null` means "not applicable for this artifact type". Built once per
	 * data/metadata change so the template never scans an artifact's attributes per cell per
	 * change-detection pass. Each artifact's attributes are indexed into a Map once.
	 */
	private attributeCellsByArtifact = computed(() => {
		const validByType = this.validTypesByArtifactType();
		const result = new Map<string, Map<string, string | null>>();

		for (const artifact of this.data()) {
			// Index this artifact's attributes by type id once.
			const byType = new Map<
				string,
				(typeof artifact.attributes)[number]
			>();
			for (const attr of artifact.attributes) {
				if (!byType.has(attr.typeId)) {
					byType.set(attr.typeId, attr);
				}
			}
			const validTypeIds = new Set<string>(
				(validByType.get(artifact.typeId) ?? []).map((vt) => vt.typeId)
			);

			const cells = new Map<string, string | null>();
			// Union of attribute types this row has or could have.
			const typeIds = new Set<string>([
				...byType.keys(),
				...validTypeIds,
			]);
			for (const typeId of typeIds) {
				const attr = byType.get(typeId);
				if (attr === undefined) {
					// Not present: valid-but-empty ('') vs not-applicable (null).
					cells.set(typeId, validTypeIds.has(typeId) ? '' : null);
					continue;
				}
				if (
					isValidAttr(attr) &&
					attr.value !== null &&
					attr.value !== undefined
				) {
					cells.set(typeId, `${attr.value}`);
				} else {
					cells.set(typeId, '');
				}
			}
			result.set(artifact.id, cells);
		}
		return result;
	});

	/** O(1) cell lookup for the template: text, or `null` when not applicable. */
	protected cellText(artifactId: string, typeId: string): string | null {
		return (
			this.attributeCellsByArtifact().get(artifactId)?.get(typeId) ?? ''
		);
	}

	// --- Inline attribute editing (ctrl-click a cell) ---

	/**
	 * Whether this table permits inline editing. The `editable` input already encodes
	 * "opened against a working branch" (set by the tab service at open time); we additionally
	 * block editing when the current branch is explicitly baseline as a safety net.
	 */
	protected canEdit = computed(
		() => this.editable() && this.branchType() !== 'baseline'
	);

	/**
	 * Ctrl/cmd-click an attribute cell to open a single-attribute editor dialog. No-op unless
	 * the table is editable, the branch is a working branch, and the attribute type is valid
	 * for the row's artifact type (not a "not applicable" cell).
	 */
	onCellClick(
		event: MouseEvent,
		artifact: artifactWithRelations,
		column: artifactTableColumn
	) {
		if (!(event.ctrlKey || event.metaKey) || !this.canEdit()) {
			return;
		}
		// Editable columns: any attribute column, plus the fixed Name column (Name is just the
		// NAME attribute). Artifact Type and Artifact Id are not editable.
		const typeId = this.editableTypeIdFor(column);
		if (!typeId) {
			return;
		}
		// Attribute columns: skip "not applicable" cells (type invalid for this artifact).
		if (
			column.kind === 'attribute' &&
			this.cellText(artifact.id, typeId) === null
		) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();

		const attr = this.resolveEditableAttribute(artifact, typeId);
		if (!attr) {
			return;
		}
		this.dialog.open(AttributeEditDialogComponent, {
			data: {
				artifactId: artifact.id,
				artifactName: artifact.name,
				applicability: artifact.applicability,
				attr,
				branchId: this.effectiveBranchId(),
			},
			autoFocus: 'dialog',
			width: '640px',
			maxWidth: '90vw',
		});
	}

	/** Whether a given cell can be edited (drives the editable hover/cursor styling). */
	protected isCellEditable(
		artifact: artifactWithRelations,
		column: artifactTableColumn
	): boolean {
		if (!this.canEdit()) {
			return false;
		}
		const typeId = this.editableTypeIdFor(column);
		if (!typeId) {
			return false;
		}
		// Attribute columns: not editable when "not applicable" for this artifact type.
		if (
			column.kind === 'attribute' &&
			this.cellText(artifact.id, typeId) === null
		) {
			return false;
		}
		return true;
	}

	/**
	 * The attribute type id a column edits, or `undefined` if the column is not editable.
	 * Attribute columns edit their own type; the fixed Name column edits the NAME attribute;
	 * Artifact Type and Artifact Id are not editable.
	 */
	private editableTypeIdFor(
		column: artifactTableColumn
	): `${number}` | undefined {
		if (column.kind === 'attribute') {
			return column.key;
		}
		if (column.key === 'name') {
			return ATTRIBUTETYPEIDENUM.NAME as `${number}`;
		}
		return undefined;
	}

	/**
	 * Build the attribute object the editor needs: the existing instance from the row when
	 * present (enriched with store-type metadata from the valid-type template), otherwise a
	 * new (`id:'-1'`) instance seeded from the type template so a blank cell can be filled.
	 */
	private resolveEditableAttribute(
		artifact: artifactWithRelations,
		typeId: `${number}`
	): attribute<string, ATTRIBUTETYPEID> | undefined {
		const template = this.validTypesByArtifactType()
			.get(artifact.typeId)
			?.find((vt) => vt.typeId === typeId)?.template;

		const existing = artifact.attributes.find((a) => a.typeId === typeId);
		if (existing) {
			// Enrich with store-type metadata the loaded attribute may lack.
			return {
				...existing,
				name: existing.name ?? template?.name,
				storeType: existing.storeType ?? template?.storeType,
				enumOptions: existing.enumOptions ?? template?.enumOptions,
				multiplicity: existing.multiplicity ?? template?.multiplicity,
			} as attribute<string, ATTRIBUTETYPEID>;
		}
		if (!template) {
			return undefined;
		}
		// New instance for a valid-but-empty attribute.
		return {
			...template,
			id: '-1',
			gammaId: '-1',
			value: '',
		} as attribute<string, ATTRIBUTETYPEID>;
	}

	/** The default columns computed from the selection (pre-reorder). */
	private defaultColumns = computed<artifactTableColumn[]>(() =>
		buildDefaultColumns(this.data(), this.validTypesByArtifactType())
	);

	/**
	 * The displayed columns. Seeded from {@link defaultColumns}; user drag-reordering mutates
	 * this. It re-seeds whenever the default column set changes (e.g. a new artifact set), so
	 * reordering is preserved within a given selection but not forced across selections.
	 */
	protected columns = linkedSignal<
		artifactTableColumn[],
		artifactTableColumn[]
	>({
		source: this.defaultColumns,
		computation: (next) => next,
	});

	/** Per-column widths in pixels, keyed by column key (user resizes). */
	private widths = signal<Map<string, number>>(new Map());

	/** The currently sorted column key (empty when unsorted); drives column highlight. */
	protected activeSort = signal<string>('');

	onSortChange(sort: Sort) {
		this.activeSort.set(sort.direction ? sort.active : '');
	}

	/** Column keys for MatTable header/row defs. */
	protected displayedColumns = computed(() =>
		this.columns().map((c) => c.key)
	);

	/**
	 * Label-driven minimum width per column key, so a column is never narrower than its name.
	 * Computed once per column set (not per cell/CD). Approximated from label length since we
	 * cannot measure the DOM here; errs slightly wide so the name never clips.
	 */
	private minWidths = computed(() => {
		const CHAR_PX = 7.5; // approx width of a 12px label character
		const CHROME_PX = 48; // sort arrow + resize handle + horizontal padding
		const map = new Map<string, number>();
		for (const column of this.columns()) {
			map.set(
				column.key,
				Math.max(
					MIN_COLUMN_WIDTH,
					Math.ceil(column.label.length * CHAR_PX) + CHROME_PX
				)
			);
		}
		return map;
	});

	/**
	 * Final effective width per column key: max(user width, label min). Computed once per
	 * change to columns/widths rather than recomputed per cell binding.
	 */
	protected columnWidths = computed(() => {
		const widths = this.widths();
		const mins = this.minWidths();
		const map = new Map<string, number>();
		for (const column of this.columns()) {
			const chosen = widths.get(column.key) ?? DEFAULT_COLUMN_WIDTH;
			map.set(column.key, Math.max(chosen, mins.get(column.key) ?? 0));
		}
		return map;
	});

	widthOf(key: string): number {
		return this.columnWidths().get(key) ?? DEFAULT_COLUMN_WIDTH;
	}

	private minWidthOf(key: string): number {
		return this.minWidths().get(key) ?? MIN_COLUMN_WIDTH;
	}

	// --- Column reorder (native HTML5 drag on header cells) ---

	/** Column key currently being dragged, or null. Drives drop-target styling. */
	protected draggingKey = signal<string | null>(null);
	/** Column key currently hovered as a drop target while dragging. */
	protected dragOverKey = signal<string | null>(null);

	onColumnDragStart(event: DragEvent, key: string) {
		this.draggingKey.set(key);
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'move';
			// Firefox requires data to be set for a drag to start.
			event.dataTransfer.setData('text/plain', key);
		}
	}

	onColumnDragOver(event: DragEvent, key: string) {
		if (this.draggingKey() === null) {
			return;
		}
		// Allow the drop.
		event.preventDefault();
		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'move';
		}
		if (this.dragOverKey() !== key) {
			this.dragOverKey.set(key);
		}
	}

	onColumnDrop(event: DragEvent, targetKey: string) {
		event.preventDefault();
		const sourceKey = this.draggingKey();
		this.onColumnDragEnd();
		if (sourceKey === null || sourceKey === targetKey) {
			return;
		}
		this.columns.update((cols) => {
			const from = cols.findIndex((c) => c.key === sourceKey);
			const to = cols.findIndex((c) => c.key === targetKey);
			if (from === -1 || to === -1) {
				return cols;
			}
			const copy = [...cols];
			moveItemInArray(copy, from, to);
			return copy;
		});
	}

	onColumnDragEnd() {
		this.draggingKey.set(null);
		this.dragOverKey.set(null);
	}

	// --- Column resize (pointer drag on the header's right-edge handle) ---

	private resizeKey: string | null = null;
	private resizeStartX = 0;
	private resizeStartWidth = 0;
	private resizeFrame = 0;
	private pendingWidth = 0;

	/** Column key being actively resized (for divider styling); null when idle. */
	protected resizingKey = signal<string | null>(null);

	onResizeStart(event: PointerEvent, key: string) {
		event.preventDefault();
		event.stopPropagation();
		this.resizeKey = key;
		this.resizingKey.set(key);
		this.resizeStartX = event.clientX;
		this.resizeStartWidth = this.widthOf(key);
		(event.target as Element).setPointerCapture?.(event.pointerId);
	}

	onResizeMove(event: PointerEvent) {
		if (this.resizeKey === null) {
			return;
		}
		const delta = event.clientX - this.resizeStartX;
		this.pendingWidth = Math.max(
			this.minWidthOf(this.resizeKey),
			this.resizeStartWidth + delta
		);
		// Coalesce rapid pointermove events into at most one signal write (one table
		// re-render) per animation frame.
		if (this.resizeFrame === 0) {
			this.resizeFrame = requestAnimationFrame(() => {
				this.resizeFrame = 0;
				const key = this.resizeKey;
				if (key === null) {
					return;
				}
				const width = this.pendingWidth;
				this.widths.update((prev) => {
					const next = new Map(prev);
					next.set(key, width);
					return next;
				});
			});
		}
	}

	onResizeEnd() {
		this.resizeKey = null;
		this.resizingKey.set(null);
		if (this.resizeFrame !== 0) {
			cancelAnimationFrame(this.resizeFrame);
			this.resizeFrame = 0;
		}
	}

	/**
	 * Double-click a divider to auto-fit: drop any manual width override so the column falls
	 * back to its label-driven minimum width.
	 */
	onResizeAutoFit(event: Event, key: string) {
		event.preventDefault();
		event.stopPropagation();
		this.widths.update((prev) => {
			if (!prev.has(key)) {
				return prev;
			}
			const next = new Map(prev);
			next.delete(key);
			return next;
		});
	}

	/**
	 * Row filter: case-insensitive substring match against the fixed fields (name, type, id)
	 * and every attribute cell's display text. `filter` is already trimmed + lowercased.
	 */
	private matchesFilter(
		artifact: artifactWithRelations,
		filter: string
	): boolean {
		if (filter === '') {
			return true;
		}
		if (
			artifact.name.toLowerCase().includes(filter) ||
			artifact.typeName.toLowerCase().includes(filter) ||
			artifact.id.toLowerCase().includes(filter)
		) {
			return true;
		}
		const cells = this.attributeCellsByArtifact().get(artifact.id);
		if (cells) {
			for (const text of cells.values()) {
				if (text && text.toLowerCase().includes(filter)) {
					return true;
				}
			}
		}
		return false;
	}

	/** The value MatSort compares for a given column key (uses the precomputed cell map). */
	private sortValue(
		artifact: artifactWithRelations,
		columnKey: string
	): string | number {
		switch (columnKey) {
			case 'name':
				return artifact.name;
			case 'type':
				return artifact.typeName;
			case 'id':
				return Number(artifact.id);
			default:
				return this.cellText(artifact.id, columnKey) ?? '';
		}
	}
}
