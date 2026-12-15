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
	DestroyRef,
	effect,
	inject,
	Signal,
	signal,
	untracked,
	viewChildren,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
	MAT_DIALOG_DATA,
	MatDialogActions,
	MatDialogContent,
	MatDialogRef,
	MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { applic } from '@osee/applicability/types';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import {
	ATTRIBUTETYPEID,
	canAddAttributeInstance,
	isAttributeInstanceDeletable,
	isUnlimitedMultiplicity,
} from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import { PendingAttributeValuesService } from '@osee/shared/conflict-resolution';
import { UiService } from '@osee/shared/services';
import { CurrentTransactionService } from '@osee/transactions/services';
import { take } from 'rxjs';
// Relative (not the @osee/shared/components barrel): this file lives in that barrel's tree.
import { AttributeDeleteButtonComponent } from '../../attributes-editor/attribute-delete-button/attribute-delete-button.component';
import { AttributeFieldGroupComponent } from '../../attributes-editor/attribute-field-group/attribute-field-group.component';
import { PersistedArtifactAttributeEditorComponent } from '../../persisted-artifact-attribute-editor/persisted-artifact-attribute-editor.component';
import {
	createSeededAttribute,
	enrichAttributeInstance,
	sortInstancesById,
} from '../artifact-table-cells';

export type attributeEditDialogData = {
	artifactId: `${number}`;
	artifactName: string;
	applicability: applic;
	/** Attribute type being edited. */
	typeId: `${number}`;
	/** Type template (store type, enum options, multiplicity, seeded default value). */
	template: attribute<string, ATTRIBUTETYPEID>;
	/** Live row; instances are derived from it so the dialog tracks adds, deletes and SSE. */
	row: Signal<artifactWithRelations | undefined>;
	/** Branch to persist against (the table's bound branch). */
	branchId: string;
};

/** Longest time add/delete stay disabled waiting for the row to refresh. */
const BUSY_FALLBACK_MS = 3000;

/**
 * Dialog opened by ctrl-clicking a cell in the artifact table. Lists every instance of the
 * attribute type on the artifact with the shared persisted editor, and adds or deletes
 * instances where the type's multiplicity allows. A dialog (not a menu) is used so the rich
 * editor widgets (markdown, enum, etc.) theme correctly and size to their content.
 *
 * `PendingAttributeValuesService` is editor-scoped (not root), so it is provided here for the
 * hosted editors.
 */
@Component({
	selector: 'osee-attribute-edit-dialog',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		MatDialogTitle,
		MatDialogContent,
		MatDialogActions,
		MatButton,
		MatIcon,
		MatTooltip,
		AttributeFieldGroupComponent,
		AttributeDeleteButtonComponent,
		PersistedArtifactAttributeEditorComponent,
	],
	providers: [PendingAttributeValuesService],
	template: `
		<h1 mat-dialog-title>
			<div
				class="tw-flex tw-min-w-0 tw-flex-row tw-items-center tw-gap-2">
				<mat-icon class="tw-shrink-0">edit</mat-icon>
				<span class="tw-shrink-0 tw-whitespace-nowrap tw-font-medium">
					{{ data.template.name ?? 'Attribute' }}
				</span>
				<span
					class="tw-min-w-0 tw-truncate tw-text-base tw-opacity-60"
					[title]="artifactName()">
					{{ artifactName() }}
				</span>
			</div>
		</h1>
		<mat-dialog-content class="tw-pt-4">
			@if (instances().length === 0) {
				<div class="tw-p-4 tw-text-sm tw-opacity-50">No values.</div>
			} @else if (grouped()) {
				<osee-attribute-field-group
					[name]="data.template.name ?? 'Attribute'"
					[count]="instances().length">
					@for (attr of instances(); track attr.id) {
						<div class="tw-flex tw-items-start tw-gap-2">
							<osee-persisted-artifact-attribute-editor
								class="tw-min-w-0 tw-flex-1"
								[attr]="attr"
								[showLabel]="false"
								[artifactId]="data.artifactId"
								[artifactApplicability]="applicability()"
								[branchId]="data.branchId" />
							<osee-attribute-delete-button
								[deletable]="isDeletable(attr) && !busy()"
								[disabledReason]="deleteReason(attr)"
								(delete)="deleteInstance(attr)" />
						</div>
					}
				</osee-attribute-field-group>
			} @else {
				@for (attr of instances(); track attr.id) {
					<div class="tw-flex tw-items-start tw-gap-2">
						<osee-persisted-artifact-attribute-editor
							class="tw-min-w-0 tw-flex-1"
							[attr]="attr"
							[artifactId]="data.artifactId"
							[artifactApplicability]="applicability()"
							[branchId]="data.branchId" />
						<osee-attribute-delete-button
							[deletable]="isDeletable(attr) && !busy()"
							[disabledReason]="deleteReason(attr)"
							(delete)="deleteInstance(attr)" />
					</div>
				}
			}
			@if (canAdd()) {
				<div class="tw-pt-2">
					<span [matTooltip]="busy() ? 'Saving...' : ''">
						<button
							mat-stroked-button
							class="tw-text-foreground-text"
							[disabled]="busy()"
							(click)="addInstance()">
							<mat-icon>add</mat-icon>
							Add Value
						</button>
					</span>
				</div>
			}
		</mat-dialog-content>
		<div
			mat-dialog-actions
			align="end"
			class="tw-gap-2">
			<button
				mat-stroked-button
				class="tw-text-foreground-text"
				(click)="done()">
				Done
			</button>
		</div>
	`,
})
export class AttributeEditDialogComponent {
	protected data = inject<attributeEditDialogData>(MAT_DIALOG_DATA);
	private dialogRef =
		inject<MatDialogRef<AttributeEditDialogComponent>>(MatDialogRef);
	private currentTx = inject(CurrentTransactionService);
	private uiService = inject(UiService);
	private editors = viewChildren(PersistedArtifactAttributeEditorComponent);

	/** Instances of this type on the live row, in id order, with type metadata filled in. */
	protected instances = computed(() => {
		const row = this.data.row();
		if (!row) {
			return [];
		}
		return sortInstancesById(
			row.attributes.filter((a) => a.typeId === this.data.typeId)
		).map((attr) => enrichAttributeInstance(attr, this.data.template));
	});

	protected artifactName = computed(
		() => this.data.row()?.name ?? this.data.artifactName
	);
	protected applicability = computed(
		() => this.data.row()?.applicability ?? this.data.applicability
	);

	/** Grouped list for multi-valued types, or when legacy data holds several instances. */
	protected grouped = computed(
		() =>
			isUnlimitedMultiplicity(this.data.template) ||
			this.instances().length > 1
	);
	protected canAdd = computed(() =>
		canAddAttributeInstance(this.data.template, this.instances().length)
	);

	/**
	 * True from an add/delete until the row reflects it (instance count changes), so a second
	 * click cannot act on a stale count (e.g. exceed a max-one multiplicity).
	 */
	protected busy = signal(false);
	private busyFromCount = 0;
	private busyTimer: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		// The text input / markdown editor commit on a ~500ms debounced blur. Closing the
		// dialog would destroy the editors before that fires, losing the edit. Flush any pending
		// edit on every close path (Done button, backdrop click, Escape) before teardown.
		this.dialogRef.beforeClosed().subscribe(() => this.flush());

		inject(DestroyRef).onDestroy(() => clearTimeout(this.busyTimer));
		effect(() => {
			const count = this.instances().length;
			untracked(() => {
				if (this.busy() && count !== this.busyFromCount) {
					this.endBusy();
				}
			});
		});
	}

	protected isDeletable(attr: attribute<string, ATTRIBUTETYPEID>): boolean {
		return isAttributeInstanceDeletable(attr, this.instances());
	}

	protected deleteReason(attr: attribute<string, ATTRIBUTETYPEID>): string {
		if (this.busy()) {
			return 'Saving...';
		}
		return attr.name?.toLowerCase() === 'name'
			? 'The Name attribute cannot be deleted.'
			: 'At least one instance of this attribute is required.';
	}

	protected addInstance() {
		this.mutate('Adding', {
			add: [createSeededAttribute(this.data.template)],
		});
	}

	protected deleteInstance(attr: attribute<string, ATTRIBUTETYPEID>) {
		this.mutate('Deleting', { delete: [attr] });
	}

	private mutate(
		verb: string,
		attrConfig: {
			add?: attribute<string, ATTRIBUTETYPEID>[];
			delete?: attribute<string, ATTRIBUTETYPEID>[];
		}
	) {
		if (this.busy()) {
			return;
		}
		this.busy.set(true);
		this.busyFromCount = this.instances().length;
		this.busyTimer = setTimeout(() => this.endBusy(), BUSY_FALLBACK_MS);
		this.currentTx
			.modifyArtifactAndMutate(
				`${verb} ${this.data.template.name ?? 'attribute'}`,
				this.data.artifactId,
				this.applicability(),
				attrConfig,
				this.data.branchId
			)
			.pipe(take(1))
			.subscribe({
				error: (err) => {
					this.endBusy();
					this.uiService.ErrorText = `${verb} attribute failed: ${err?.message ?? 'Unknown error'}`;
				},
			});
	}

	private endBusy() {
		clearTimeout(this.busyTimer);
		this.busy.set(false);
	}

	/** Flush every instance editor's pending (debounced) edit. */
	private flush() {
		for (const editor of this.editors()) {
			editor.saveNow();
		}
	}

	protected done() {
		this.flush();
		this.dialogRef.close();
	}
}
