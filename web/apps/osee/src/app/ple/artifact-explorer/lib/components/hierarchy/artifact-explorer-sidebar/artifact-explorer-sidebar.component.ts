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
import { CdkDropList } from '@angular/cdk/drag-drop';
import { AsyncPipe } from '@angular/common';
import {
	Component,
	computed,
	inject,
	input,
	output,
	ViewEncapsulation,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
	BranchPickerComponent,
	CurrentViewSelectorComponent,
} from '@osee/shared/components';
import { CurrentBranchInfoService, UiService } from '@osee/shared/services';
import { ArtifactHierarchyPathService } from '../../../services/artifact-hierarchy-path.service';
import { MarkdownDropListRegistryService } from '../../../services/markdown-drop-list-registry.service';
import { RelationDropListRegistryService } from '../../../services/relation-drop-list-registry.service';
import { ArtifactHierarchySelectionService } from '../../../services/artifact-hierarchy-selection.service';
import { ArtifactHierarchyComponent } from '../artifact-hierarchy/artifact-hierarchy.component';
import { ArtifactSearchComponent } from '../artifact-search-panel/artifact-search/artifact-search.component';
import { BranchManagementComponent } from '../branch-management/branch-management.component';

export type HierarchySection = 'hierarchy' | 'search' | 'branch';

@Component({
	selector: 'osee-artifact-explorer-sidebar',
	imports: [
		AsyncPipe,
		BranchPickerComponent,
		ArtifactHierarchyComponent,
		CurrentViewSelectorComponent,
		ArtifactSearchComponent,
		CdkDropList,
		BranchManagementComponent,
	],
	templateUrl: './artifact-explorer-sidebar.component.html',
	styles: [
		`
			osee-artifact-explorer-sidebar {
				--mat-form-field-container-color: transparent;
				--mat-option-selected-state-label-text-color: var(
					--osee-primary-default
				);
				--mat-minimal-pseudo-checkbox-selected-checkmark-color: var(
					--osee-primary-default
				);
			}
		`,
	],
	encapsulation: ViewEncapsulation.None,
})
export class ArtifactExplorerSidebarComponent {
	private artHierPathService = inject(ArtifactHierarchyPathService);
	private uiService = inject(UiService);
	private dropListRegistry = inject(MarkdownDropListRegistryService);
	private relationDropListRegistry = inject(RelationDropListRegistryService);

	/**
	 * Drop targets the hierarchy drag connects to: every relation side list plus
	 * any markdown editors currently accepting artifact drops. Needed explicitly
	 * because those editor lists are nested under the tab group's own drop list and
	 * so are excluded from the shared `cdkDropListGroup`.
	 */
	protected readonly connectedDropLists = computed<(CdkDropList | string)[]>(
		() => [
			...this.relationDropListRegistry.lists(),
			...this.dropListRegistry.ids(),
		]
	);

	/** Active section driven by the parent activity bar. */
	activeSection = input.required<HierarchySection>();

	/** Emits when the search "Show in Hierarchy" action is used. */
	navigateToHierarchy = output<void>();

	protected branchType = toSignal(this.uiService.type, { initialValue: '' });
	protected branchId = toSignal(this.uiService.id, { initialValue: '' });

	protected paths = this.artHierPathService.getPaths();

	branchIdValid = computed(
		() =>
			this.branchId() !== '' &&
			this.branchId() !== '-1' &&
			this.branchId() !== '0'
	);

	private currBranchInfoService = inject(CurrentBranchInfoService);
	branchHasPleCategory = this.currBranchInfoService.branchHasPleCategory;

	private selectionService = inject(ArtifactHierarchySelectionService);

	/** Whether anything is currently selected in the hierarchy. */
	protected hasSelection = computed(() => this.selectionService.count() > 0);

	/** Esc clears the hierarchy multi-selection (only when something is selected). */
	clearSelection() {
		this.selectionService.clear();
	}
}
