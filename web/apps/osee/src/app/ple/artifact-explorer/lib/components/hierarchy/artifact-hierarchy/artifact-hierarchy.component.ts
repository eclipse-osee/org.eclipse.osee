/*********************************************************************
 * Copyright (c) 2023 Boeing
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
import { CdkDrag } from '@angular/cdk/drag-drop';
import { AsyncPipe, DOCUMENT } from '@angular/common';
import {
	Component,
	computed,
	DestroyRef,
	ElementRef,
	Injector,
	Input,
	afterNextRender,
	Signal,
	inject,
	input,
	signal,
	viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { MatMenuTrigger } from '@angular/material/menu';
import { ExpandIconComponent } from '@osee/shared/components';
import {
	UiService,
	ArtifactChangeNotificationService,
} from '@osee/shared/services';
import {
	BehaviorSubject,
	combineLatest,
	debounceTime,
	filter,
	map,
	merge,
	shareReplay,
	startWith,
	switchMap,
	tap,
} from 'rxjs';
import { ATTRIBUTETYPEIDENUM } from '@osee/attributes/constants';
import { ArtifactExplorerEditAccessService } from '../../../services/artifact-explorer-edit-access.service';
import { ArtifactExplorerHttpService } from '../../../services/artifact-explorer-http.service';
import { ArtifactExplorerTabService } from '../../../services/artifact-explorer-tab.service';
import { ArtifactHierarchyArtifactsExpandedService } from '../../../services/artifact-hierarchy-artifacts-expanded.service';
import { ArtifactHierarchySelectionService } from '../../../services/artifact-hierarchy-selection.service';
import { ArtifactIconService } from '../../../services/artifact-icon.service';
import {
	artifactWithRelations,
	artifactTypeIcon,
	operationType,
} from '@osee/artifact-with-relations/types';
import { DEFAULT_HIERARCHY_ROOT_ARTIFACT } from '../../../types/artifact-explorer-constants';
import { ArtifactOperationsContextMenuComponent } from '../artifact-operations-context-menu/artifact-operations-context-menu.component';

@Component({
	selector: 'osee-artifact-hierarchy',
	imports: [
		AsyncPipe,
		ArtifactOperationsContextMenuComponent,
		MatIcon,
		CdkDrag,
		MatMenuTrigger,
		ExpandIconComponent,
	],
	templateUrl: './artifact-hierarchy.component.html',
})
export class ArtifactHierarchyComponent {
	private artExpHttpService = inject(ArtifactExplorerHttpService);
	private uiService = inject(UiService);
	private changeNotification = inject(ArtifactChangeNotificationService);
	private tabService = inject(ArtifactExplorerTabService);
	private artifactIconService = inject(ArtifactIconService);
	private editAccessService = inject(ArtifactExplorerEditAccessService);
	private artifactsExpandedService = inject(
		ArtifactHierarchyArtifactsExpandedService
	);
	private selectionService = inject(ArtifactHierarchySelectionService);
	private destroyRef = inject(DestroyRef);

	constructor() {
		// Drop this level's child-order registration when the level is torn down (e.g. its
		// parent collapses) so the tree's flattened visible order stays accurate.
		this.destroyRef.onDestroy(() =>
			this.selectionService.unregisterLevel(this.levelKey())
		);
	}

	artifactId = input.required<string>();
	private parentHierarchy = inject(ArtifactHierarchyComponent, {
		skipSelf: true,
		optional: true,
	});
	/**
	 * Path key of this level (`/<rootId>/.../<artifactId>`). The same artifact can be rendered in
	 * more than one place, so the selection registry is keyed by path, not bare artifact id.
	 */
	readonly levelKey: Signal<string> = computed(
		() => (this.parentHierarchy?.levelKey() ?? '') + '/' + this.artifactId()
	);
	@Input() set paths(paths: string[][]) {
		this._paths.next(paths);
	}

	protected _paths = new BehaviorSubject<string[][]>([[]]);

	branchId$ = this.uiService.id;
	branchType$ = this.uiService.type;
	viewId$ = this.uiService.viewId;

	trackById(_index: number, item: artifactWithRelations) {
		return item.id;
	}

	// UI expand/collapse artifacts in the hierarchy

	expandArtifact(value: string) {
		this.artifactsExpandedService.expandArtifact(this.artifactId(), value);
	}

	collapseArtifact(value: string) {
		this.artifactsExpandedService.collapseArtifact(
			this.artifactId(),
			value
		);
	}

	artifactIsExpanded(value: string) {
		return this.artifactsExpandedService.isExpanded(
			this.artifactId(),
			value
		);
	}

	/** Whether this artifact has an open tab on the hierarchy's branch. */
	isOpenInTab(branchId: string, artifactId: string): boolean {
		return this.tabService.isArtifactOpen(branchId, artifactId);
	}

	toggleExpandButton(artifactId: string) {
		return this.artifactIsExpanded(artifactId)
			? this.collapseArtifact(artifactId)
			: this.expandArtifact(artifactId);
	}

	// Multi-selection

	isSelected(artifactId: string): boolean {
		return this.selectionService.isSelected(artifactId);
	}

	/**
	 * Suppress the browser's native text selection when a modifier is held. A shift/ctrl-click
	 * starts/extends a text selection on `mousedown` (before `click` fires), so preventing it
	 * here is what stops artifact names from being highlighted during multi-select; the
	 * subsequent `click` still fires and drives {@link onArtifactClick}.
	 */
	onArtifactMouseDown(event: MouseEvent) {
		if (event.shiftKey || event.ctrlKey || event.metaKey) {
			event.preventDefault();
		}
	}

	/**
	 * Row click handler. Modifier clicks drive the multi-selection used by "Open in Table";
	 * a plain click keeps the existing behavior of opening the artifact in a single tab.
	 *
	 * Shift-range spans the whole tree in top-to-bottom visible order (parents, children, and
	 * siblings), resolved by the selection service from the per-level child order each
	 * hierarchy level registers.
	 */
	onArtifactClick(event: MouseEvent, artifact: artifactWithRelations) {
		if (event.shiftKey) {
			event.preventDefault();
			this.selectionService.selectRange(artifact.id);
			return;
		}
		if (event.ctrlKey || event.metaKey) {
			event.preventDefault();
			this.selectionService.toggle(artifact.id);
			return;
		}
		// Plain click: preserve single-tab-open behavior.
		this.addTab(artifact);
	}

	// Hierarchical children (lightweight - only name, id, icon)

	/**
	 * Structural change trigger: fires on remote creates/deletes via SSE (plus local updates), and
	 * on SSE resync (reconnect) since structural changes may have been missed during the gap.
	 */
	private structuralChange$ = this.branchId$.pipe(
		filter((branch) => branch !== '' && branch !== '-1' && branch !== '0'),
		switchMap((branch) =>
			merge(
				this.changeNotification.structuralChangesForBranch(branch),
				this.changeNotification.resync$
			)
		),
		map(() => true)
	);

	/**
	 * Name-change trigger: refetches this level when a child artifact's Name attribute changes, so
	 * its tree label stays current. A Name edit is a pure `attribute_modified` and so is excluded
	 * from {@link structuralChange$}; here we react specifically to the Name attribute type (via
	 * `changedAttributeTypeIds`), and only when the changed artifact is one currently shown at this
	 * level, so an unrelated Name edit elsewhere on the branch does not refetch.
	 */
	/**
	 * Ids of the artifacts currently shown at this level. Maintained as a plain field (updated as a
	 * side effect of {@link children$}) so {@link nameChange$} can scope its refetch to visible
	 * nodes WITHOUT subscribing to `children$` — which would create a circular subscription, since
	 * `children$`'s own trigger merges `nameChange$`.
	 */
	private currentChildIds = new Set<string>();

	private nameChange$ = this.branchId$.pipe(
		filter((branch) => branch !== '' && branch !== '-1' && branch !== '0'),
		switchMap((branch) =>
			this.changeNotification.forChangedAttributeType(
				branch,
				ATTRIBUTETYPEIDENUM.NAME
			)
		),
		// Only refetch when the renamed artifact is one currently shown at this level, so an
		// unrelated Name edit elsewhere on the branch does not refetch this level.
		filter((inv) => this.currentChildIds.has(inv.artifactId)),
		map(() => true)
	);

	children$ = combineLatest([
		this._paths,
		this.branchId$,
		this.viewId$,
		merge(this.structuralChange$, this.nameChange$).pipe(startWith(true)),
	]).pipe(
		debounceTime(100),
		filter(
			([_, branch, view]) =>
				branch !== '-1' &&
				branch !== '0' &&
				branch !== '' &&
				this.artifactId() !== '0' &&
				view !== ''
		),
		switchMap(([_, branch, view]) =>
			this.artExpHttpService.getHierarchicalChildren(
				branch,
				this.artifactId(),
				view
			)
		),
		// Track the visible node ids so nameChange$ can scope its refetch without subscribing here.
		tap((children) => {
			this.currentChildIds = new Set(children.map((c) => c.id));
		}),
		shareReplay({ bufferSize: 1, refCount: true })
	);

	// Child artifacts with branch-aware editable flag

	artifacts = combineLatest([
		this.children$,
		this.editAccessService.branchEditable$,
	]).pipe(
		map(([children, editable]) =>
			children.map((artifact) => ({ ...artifact, editable }))
		),
		// Publish this level's ordered child ids so the selection service can build the tree's
		// flattened visible order for cross-level shift-range selection.
		tap((artifacts) =>
			this.selectionService.registerLevel(
				this.levelKey(),
				this.artifactId(),
				artifacts.map((a) => a.id)
			)
		),
		shareReplay({ bufferSize: 1, refCount: true })
	);

	// Paths filtered for this level and passed down to children hierarchy components

	latestPaths = combineLatest([this._paths, this.artifacts]).pipe(
		map(([paths, _arts]) => {
			// Filter to paths that pass through this artifact and trim this level
			return paths
				.filter((path) => path[path.length - 1] === this.artifactId())
				.map((path) => path.slice(0, -1));
		}),
		shareReplay({ bufferSize: 1, refCount: true })
	);

	addTab(artifact: artifactWithRelations) {
		this.tabService.addArtifactTab(artifact);
	}

	getIconClasses(icon: artifactTypeIcon) {
		return (
			this.artifactIconService.getIconClass(icon) +
			' ' +
			this.artifactIconService.getIconVariantClass(icon)
		);
	}

	matMenuTrigger = viewChild.required(MatMenuTrigger);
	private readonly contextMenu = viewChild.required(
		ArtifactOperationsContextMenuComponent
	);
	private readonly injector = inject(Injector);

	/** The artifact the context menu was opened for. */
	protected readonly contextMenuTarget = signal<{
		artifactId: `${number}`;
		operationTypes: operationType[];
	}>({ artifactId: '0', operationTypes: [] });
	protected readonly contextMenuParentId = computed(
		() => this.artifactId() as `${number}`
	);
	private readonly artifactList = toSignal(this.artifacts, {
		initialValue: [] as artifactWithRelations[],
	});
	protected readonly contextMenuSiblingId = computed(
		(): `${number}` =>
			this.artifactList().find(
				(artifact) =>
					artifact.id !== this.contextMenuTarget().artifactId
			)?.id ?? '0'
	);
	private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
	private readonly document = inject(DOCUMENT);

	menuPosition = {
		x: '0',
		y: '0',
	};

	openContextMenu(event: MouseEvent, artifact: artifactWithRelations) {
		event.preventDefault();
		const row = event.currentTarget as HTMLElement | null;
		// Shift+F10 / the Menu key report 0,0, so anchor a keyboard-opened menu to the row.
		const rect =
			event.clientX === 0 && event.clientY === 0
				? row?.getBoundingClientRect()
				: undefined;
		this.menuPosition.x = (rect ? rect.left : event.clientX) + 'px';
		this.menuPosition.y = (rect ? rect.bottom : event.clientY) + 'px';
		this.contextMenuTarget.set({
			artifactId: artifact.id,
			operationTypes: artifact.operationTypes,
		});
		const trigger = this.matMenuTrigger();
		trigger.menu = this.contextMenu().menu();
		// Open once the items have rendered for this artifact, so focus lands on the first item.
		afterNextRender(() => trigger.openMenu(), { injector: this.injector });
	}

	/**
	 * Returns focus to the row the menu was opened from; the trigger itself is hidden and not
	 * focusable. Runs after the close settles and looks the row up again, since the row can be
	 * re-rendered while the menu is open. Skipped when focus already moved on (e.g. into a dialog
	 * opened from a menu item), so it never steals focus.
	 */
	protected restoreContextMenuFocus() {
		const artifactId = this.contextMenuTarget().artifactId;
		const panelId = this.contextMenu().menu().panelId;
		afterNextRender(
			() => {
				const active = this.document.activeElement;
				const focusLost =
					!active ||
					active === this.document.body ||
					active.closest(`#${panelId}`) !== null;
				if (!focusLost) {
					return;
				}
				this.host.nativeElement
					.querySelector<HTMLElement>(
						`[data-artifact-row="${artifactId}"]`
					)
					?.focus();
			},
			{ injector: this.injector }
		);
	}

	DEFAULT_HIERARCHY_ROOT_ARTIFACT = DEFAULT_HIERARCHY_ROOT_ARTIFACT;
}
