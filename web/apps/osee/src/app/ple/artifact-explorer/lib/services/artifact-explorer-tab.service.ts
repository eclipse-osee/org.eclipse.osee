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
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import {
	BranchChangeEventService,
	CurrentBranchInfoService,
	UiService,
} from '@osee/shared/services';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { artifactTab, tab } from '../types/artifact-explorer';
import { ArtifactIconService } from './artifact-icon.service';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import { map } from 'rxjs';

/** An artifact is identified by branch + artifact id; the id alone repeats across branches. */
const isArtifactTabFor = (
	t: tab,
	branchId: string,
	artifactId: string
): t is artifactTab =>
	t.tabType === 'Artifact' &&
	t.branchId === branchId &&
	t.artifact.id === artifactId;

@Injectable({
	providedIn: 'root',
})
export class ArtifactExplorerTabService {
	private branchChangeEvent = inject(BranchChangeEventService);
	private artifactIconService = inject(ArtifactIconService);
	private currentBranchService = inject(CurrentBranchInfoService);
	private destroyRef = inject(DestroyRef);

	private tabs = signal<tab[]>([]);
	private _selectedIndex = signal<number>(0);

	private uiService = inject(UiService);
	branchId = toSignal(this.uiService.id, { initialValue: '' });
	branchName = toSignal(
		this.currentBranchService.currentBranch.pipe(
			map((branch) => branch?.name)
		),
		{ initialValue: '' }
	);
	viewId = toSignal(this.uiService.viewId, { initialValue: '' });
	branchType = toSignal(this.uiService.type, { initialValue: 'baseline' });

	constructor() {
		this.branchChangeEvent.branchChanges$
			.pipe(takeUntilDestroyed(this.destroyRef))
			.subscribe((event) => {
				// Rebaseline (update-from-parent): the old branch is retired and its artifacts
				// live on the new working branch. Re-point open tabs to the new branch so they
				// reload against the live branch instead of a deleted one.
				if (event.changeType === 'rebaselined' && event.newBranchId) {
					this.repointTabsToBranch(event.branchId, event.newBranchId);
					return;
				}
				// Committed/deleted/purged: the branch is no longer a live working branch to edit
				// (gone, or its changes are now on the parent). Close any tabs opened on it.
				if (
					event.changeType === 'committed' ||
					event.changeType === 'deleted' ||
					event.changeType === 'purged'
				) {
					this.removeTabsByBranchId(event.branchId);
				}
			});
	}

	private removeTabsByBranchId(branchId: string) {
		this.tabs.update((rows) => rows.filter((t) => t.branchId !== branchId));
		if (this._selectedIndex() >= this.tabs().length) {
			this._selectedIndex.set(Math.max(0, this.tabs().length - 1));
		}
	}

	private repointTabsToBranch(oldBranchId: string, newBranchId: string) {
		this.tabs.update((rows) =>
			rows.map((t) =>
				t.branchId === oldBranchId ? { ...t, branchId: newBranchId } : t
			)
		);
	}

	generateTabId() {
		return (performance.now() * Math.random()).toString();
	}

	addTab(tab: tab) {
		this.tabs.update((rows) => [...rows, tab]);
		this.SelectedIndex = this.tabs().length - 1;
	}

	addArtifactTab(artifact: artifactWithRelations) {
		this.addArtifactTabOnBranch(artifact, this.branchId(), this.viewId());
	}

	addArtifactTabOnBranch(
		artifact: artifactWithRelations,
		branchId: string,
		viewId: string
	) {
		const currentIndex = this.tabs().findIndex((t) =>
			isArtifactTabFor(t, branchId, artifact.id)
		);
		if (currentIndex !== -1) {
			this.SelectedIndex = currentIndex;
			return;
		}

		this.addTab(
			this.buildArtifactTab(
				artifact,
				branchId,
				this.branchName() ?? '',
				viewId
			)
		);
	}

	buildArtifactTab(
		artifact: artifactWithRelations,
		branchId: string,
		branchName: string,
		viewId: string
	): artifactTab {
		return {
			tabId: this.generateTabId(),
			tabType: 'Artifact',
			tabTitle: artifact.name,
			artifact: artifact,
			branchId: branchId,
			branchName: branchName,
			viewId: viewId,
		};
	}

	/** Replaces all tabs at once, e.g. when restoring state from the URL. */
	restoreTabs(tabs: tab[], selectedIndex: number) {
		this.tabs.set(tabs);
		this._selectedIndex.set(
			Math.min(Math.max(0, selectedIndex), Math.max(0, tabs.length - 1))
		);
	}

	/**
	 * Opens (or focuses) a table tab showing the given artifacts on the current branch/view.
	 * `editable` defaults to the branch being a working branch. Dedupes against an existing
	 * table tab for the same id set (order-insensitive) on the same branch.
	 */
	addArtifactTableTab(artifactIds: string[]) {
		if (artifactIds.length === 0) {
			return;
		}
		const branchId = this.branchId();
		const editable = this.branchType() === 'working';

		const key = (ids: string[]) => [...ids].sort().join(',');
		const targetKey = key(artifactIds);
		const existingIndex = this.tabs().findIndex(
			(t) =>
				t.tabType === 'ArtifactTable' &&
				t.branchId === branchId &&
				key(t.artifactIds) === targetKey
		);
		if (existingIndex !== -1) {
			this.SelectedIndex = existingIndex;
			return;
		}

		this.addTab({
			tabId: this.generateTabId(),
			tabType: 'ArtifactTable',
			tabTitle: `Table (${artifactIds.length} artifact${artifactIds.length === 1 ? '' : 's'})`,
			artifactIds: artifactIds,
			editable: editable,
			branchId: branchId,
			branchName: this.branchName(),
			viewId: this.viewId(),
		});
	}

	/**
	 * Clamp the selected index into range after a removal, so it never points past
	 * the end of the (now shorter) tab list. Shared by every remover.
	 */
	private clampSelectedIndex() {
		if (this._selectedIndex() >= this.tabs().length) {
			this._selectedIndex.set(Math.max(0, this.tabs().length - 1));
		}
	}

	/** Whether this artifact is open on this branch (ids repeat across branches). */
	isArtifactOpen(branchId: string, artifactId: string): boolean {
		return this.tabs().some((t) =>
			isArtifactTabFor(t, branchId, artifactId)
		);
	}

	/** Closes the artifact's tab on this branch only, e.g. after it is deleted there. */
	removeArtifactTab(branchId: string, artifactId: string) {
		this.tabs.update((rows) =>
			rows.filter((t) => !isArtifactTabFor(t, branchId, artifactId))
		);
		this.clampSelectedIndex();
	}

	/**
	 * Removes a single tab by its stable {@link tab.tabId}. Preferred over removing
	 * by index when a close is deferred (e.g. awaiting an auto-save), since the
	 * index can shift if tabs are reordered or another tab closes meanwhile.
	 */
	removeTabByTabId(tabId: string) {
		this.tabs.update((rows) => rows.filter((t) => t.tabId !== tabId));
		this.clampSelectedIndex();
	}

	updateTabTitle(branchId: string, artifactId: string, newTitle: string) {
		this.tabs.update((rows) =>
			rows.map((t) =>
				isArtifactTabFor(t, branchId, artifactId)
					? {
							...t,
							tabTitle: newTitle,
							artifact: { ...t.artifact, name: newTitle },
						}
					: t
			)
		);
	}

	getTabIcon(tab: tab) {
		switch (tab.tabType) {
			case 'Artifact':
				return tab.artifact.icon.icon;
			case 'ArtifactTable':
				return 'table_chart';
			default:
				return '';
		}
	}

	get Tabs() {
		return this.tabs;
	}

	get selectedIndex() {
		return this._selectedIndex;
	}

	set SelectedIndex(index: number) {
		this._selectedIndex.set(index);
	}

	getTabIconClass(tab: tab) {
		if (tab.tabType === 'Artifact') {
			return this.artifactIconService.getIconClass(tab.artifact.icon);
		}
		return '';
	}

	getTabIconVariantClass(tab: tab) {
		if (tab.tabType === 'Artifact') {
			return this.artifactIconService.getIconVariantClass(
				tab.artifact.icon
			);
		}
		return '';
	}

	onTabDropped(event: CdkDragDrop<unknown[]>) {
		this.tabs.update((tabs) => {
			const copy = [...tabs];
			moveItemInArray(copy, event.previousIndex, event.currentIndex);
			return copy;
		});
		if (this.selectedIndex() === event.previousIndex) {
			this.selectedIndex.set(event.currentIndex);
		}
	}
}
