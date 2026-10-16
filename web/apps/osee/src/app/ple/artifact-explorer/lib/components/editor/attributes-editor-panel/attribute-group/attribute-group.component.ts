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
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	output,
	signal,
} from '@angular/core';
import { attribute } from '@osee/attributes/types';
import {
	ATTRIBUTETYPEID,
	isAttributeInstanceDeletable,
} from '@osee/attributes/constants';
import { applic } from '@osee/applicability/types';
import { PersistedArtifactAttributeEditorComponent } from '../../../../../../../shared/components/persisted-artifact-attribute-editor/persisted-artifact-attribute-editor.component';
import {
	AttributeFieldGroupComponent,
	AttributeDeleteButtonComponent,
} from '@osee/shared/components';

/** Maximum instances shown before collapsing. */
const COLLAPSE_LIMIT = 5;

@Component({
	selector: 'osee-attribute-group',
	imports: [
		PersistedArtifactAttributeEditorComponent,
		AttributeFieldGroupComponent,
		AttributeDeleteButtonComponent,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<!--
			In delete mode the box leaves a delete-button column outside it, like a
			single field's row, so every delete button on the page shares one
			column. The hidden placeholder sizes that column from the real button.
			Each row pins its button into the column: 13px = the box's p-2 (8px)
			+ border (1px) + the row gap-1 (4px).
		-->
		<div class="tw-flex tw-items-start tw-gap-1">
			<osee-attribute-field-group
				class="tw-min-w-0 tw-flex-1"
				[name]="name()"
				[count]="attrs().length">
				@for (attr of visibleAttrs(); track attr.id) {
					<div class="tw-relative tw-min-w-0">
						<osee-persisted-artifact-attribute-editor
							[attr]="attr"
							[artifactId]="artifactId()"
							[artifactApplicability]="artifactApplicability()"
							[branchId]="branchId()"
							[viewId]="viewId()"
							[disabled]="disabled()"
							[conflicted]="conflicted()"
							[showLabel]="false" />
						@if (deleteMode()) {
							<osee-attribute-delete-button
								class="tw-absolute tw-left-full tw-top-1/2 tw-ml-[13px] -tw-translate-y-1/2"
								[deletable]="isDeletable(attr)"
								disabledReason="Minimum required count reached."
								(delete)="deleteAttribute.emit(attr)" />
						}
					</div>
				}
				@if (attrs().length > collapseLimit) {
					<button
						class="tw-mt-2 tw-cursor-pointer tw-border-none tw-bg-transparent tw-p-0 tw-text-xs tw-text-primary"
						(click)="toggleExpanded()">
						@if (expanded()) {
							Show less
						} @else {
							Show
							{{ attrs().length - collapseLimit }}
							more...
						}
					</button>
				}
			</osee-attribute-field-group>
			@if (deleteMode()) {
				<osee-attribute-delete-button
					class="tw-invisible"
					aria-hidden="true"
					[deletable]="false" />
			}
		</div>
	`,
})
export class AttributeGroupComponent {
	/** Group name (attribute type name). */
	name = input.required<string>();
	/** All attribute instances in this group. */
	attrs = input.required<attribute<string, ATTRIBUTETYPEID>[]>();
	/** Artifact ID for the persisted editors. */
	artifactId = input.required<`${number}`>();
	/** Artifact applicability. */
	artifactApplicability = input.required<applic>();
	/** Branch of the owning artifact, so grouped editors write to the tab's branch. */
	branchId = input<string>('');
	/** View of the owning artifact, passed through to the editors. */
	viewId = input<string>('');
	/** Whether editing is disabled. */
	disabled = input(false);
	/** Whether a remote conflict exists (blocks auto-save). */
	conflicted = input(false);
	/** Whether delete mode is active. */
	deleteMode = input(false);
	/** All attributes on the artifact (needed for multiplicity checks). */
	allAttributes = input.required<attribute<string, ATTRIBUTETYPEID>[]>();

	/** Emitted when user clicks delete on an instance. */
	deleteAttribute = output<attribute<string, ATTRIBUTETYPEID>>();

	protected readonly collapseLimit = COLLAPSE_LIMIT;
	protected readonly expanded = signal(false);

	protected readonly visibleAttrs = computed(() => {
		if (this.expanded() || this.attrs().length <= COLLAPSE_LIMIT) {
			return this.attrs();
		}
		return this.attrs().slice(0, COLLAPSE_LIMIT);
	});

	protected toggleExpanded() {
		this.expanded.update((v) => !v);
	}

	protected isDeletable(attr: attribute<string, ATTRIBUTETYPEID>): boolean {
		// Shared min-count rule (name excluded; required type needs >1 instance).
		return isAttributeInstanceDeletable(attr, this.allAttributes());
	}
}
