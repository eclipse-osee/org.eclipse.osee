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
import { Injectable, computed, inject, signal } from '@angular/core';
import { ArtifactHierarchyArtifactsExpandedService } from './artifact-hierarchy-artifacts-expanded.service';

/** Artifact id of the (hidden) hierarchy root the tree is rendered under. */
const HIERARCHY_ROOT_ID = '197818';
type hierarchyLevel = { parentId: string; childIds: string[] };

/**
 * Shared multi-selection state for the artifact hierarchy tree.
 *
 * The hierarchy renders as one recursive `ArtifactHierarchyComponent` per level, so the
 * selection cannot live in any single component instance. This root-provided service holds
 * the one selection set every level reads from and writes to.
 *
 * It also owns the tree's **flattened visible order** so shift-range selection can span the
 * whole tree (parents, children, siblings) rather than one level. Each hierarchy level
 * registers its ordered child ids via {@link registerLevel}, keyed by a path key
 * (`/<rootId>/<childId>/...`) rather than the bare parent id, because the same artifact can be
 * rendered at more than one place (e.g. a hierarchy and a relation side) and two live levels
 * must not overwrite each other. {@link visibleOrder} walks the registry depth-first from the
 * root key, descending into a parent only when it is expanded. Selection itself stays keyed
 * by artifact id, so an artifact shown twice is highlighted in both places.
 *
 * Supported gestures:
 * - ctrl/cmd-click -> {@link toggle} a single id in/out of the selection.
 * - shift-click    -> {@link selectRange} from the anchor to the clicked id across the
 *                     flattened visible order.
 * - plain click    -> callers keep the existing single-tab-open behavior and do not change
 *                     the selection; use {@link selectSingle} if a reset-to-one is desired.
 */
@Injectable({
	providedIn: 'root',
})
export class ArtifactHierarchySelectionService {
	private expandedService = inject(ArtifactHierarchyArtifactsExpandedService);

	private _selected = signal<Set<string>>(new Set());

	/** level path key -> that level's parent id and ordered child ids, as currently rendered. */
	private _levels = signal<Map<string, hierarchyLevel>>(new Map());

	/** The id used as the start point for the next shift-click range select. */
	private _anchorId = signal<string | undefined>(undefined);

	/** Read-only view of the selected ids. */
	readonly selected = this._selected.asReadonly();

	/** Selected ids as an array, in insertion order. */
	readonly selectedIds = computed(() => [...this._selected()]);

	readonly count = computed(() => this._selected().size);

	isSelected(id: string): boolean {
		return this._selected().has(id);
	}

	/**
	 * Register (or update) the ordered child ids rendered directly under `parentId`, for the
	 * level identified by `levelKey` (the path of artifact ids from the root). Called by each
	 * hierarchy level whenever its visible children change, so {@link visibleOrder} can
	 * reconstruct the full top-to-bottom order of the tree.
	 */
	registerLevel(levelKey: string, parentId: string, childIds: string[]) {
		this._levels.update((prev) => {
			const existing = prev.get(levelKey);
			if (
				existing &&
				existing.parentId === parentId &&
				existing.childIds.length === childIds.length &&
				existing.childIds.every((id, i) => id === childIds[i])
			) {
				return prev; // no change; avoid needless signal churn
			}
			const next = new Map(prev);
			next.set(levelKey, { parentId, childIds: [...childIds] });
			return next;
		});
	}

	/** Drop a level's registration when that hierarchy component is destroyed. */
	unregisterLevel(levelKey: string) {
		this._levels.update((prev) => {
			if (!prev.has(levelKey)) {
				return prev;
			}
			const next = new Map(prev);
			next.delete(levelKey);
			return next;
		});
	}

	/**
	 * The tree's flattened visible order (top to bottom): a depth-first walk from the root that
	 * descends into a parent's children only when that parent is expanded, mirroring what the
	 * user actually sees. Used to resolve shift-range selection across levels.
	 */
	readonly visibleOrder = computed(() => {
		const levels = this._levels();
		const order: string[] = [];
		const walk = (levelKey: string) => {
			const level = levels.get(levelKey);
			if (!level) {
				return;
			}
			for (const childId of level.childIds) {
				order.push(childId);
				// Only descend if this child is expanded under its parent AND we have its level.
				const childKey = `${levelKey}/${childId}`;
				if (
					this.expandedService.isExpanded(level.parentId, childId) &&
					levels.has(childKey)
				) {
					walk(childKey);
				}
			}
		};
		walk(`/${HIERARCHY_ROOT_ID}`);
		return order;
	});

	/** ctrl/cmd-click: add or remove a single id, and make it the new range anchor. */
	toggle(id: string) {
		this._selected.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});
		this._anchorId.set(id);
	}

	/** Replace the selection with a single id and set it as the range anchor. */
	selectSingle(id: string) {
		this._selected.set(new Set([id]));
		this._anchorId.set(id);
	}

	/**
	 * shift-click: select every id from the current anchor to {@link id}, inclusive, across the
	 * whole tree's flattened {@link visibleOrder} (so a range can span parents, children, and
	 * siblings). With no prior anchor, or if either endpoint is not currently visible, falls
	 * back to selecting just the clicked id. The anchor is left unchanged so successive
	 * shift-clicks all extend from the same origin (matching file-explorer behavior).
	 */
	selectRange(id: string) {
		const anchor = this._anchorId();
		if (anchor === undefined) {
			this.selectSingle(id);
			return;
		}
		const order = this.visibleOrder();
		const start = order.indexOf(anchor);
		const end = order.indexOf(id);
		if (start === -1 || end === -1) {
			// Anchor or target is not currently visible; degrade to a single select.
			this.selectSingle(id);
			return;
		}
		const [lo, hi] = start <= end ? [start, end] : [end, start];
		this._selected.set(new Set(order.slice(lo, hi + 1)));
	}

	clear() {
		this._selected.set(new Set());
		this._anchorId.set(undefined);
	}
}
