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
import { ArtifactLoaderService } from '@osee/artifact-with-relations/services';
import {
	ConflictResolutionBannerComponent,
	ConflictResolutionService,
	EditorDirtyService,
	PendingAttributeValuesService,
	resolutionOperations,
} from '@osee/shared/conflict-resolution';
import {
	ArtifactChangeNotificationService,
	UiService,
} from '@osee/shared/services';
import { CurrentTransactionService } from '@osee/transactions/services';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, map, switchMap, take, tap } from 'rxjs';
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
	/**
	 * Branch to persist against: the table's live bound branch, so a tab repointed while the
	 * dialog is open (rebaseline) moves the dialog's writes with it.
	 */
	branchId: Signal<string>;
	/** The table's live view, used to fetch server state when resolving a conflict. */
	viewId: Signal<string>;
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
		ConflictResolutionBannerComponent,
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
			@if (conflict.conflicted()) {
				<div class="tw-pb-4">
					<osee-conflict-resolution-banner
						message="Another user changed this attribute while you were editing. Resolve the differences or discard your changes to continue."
						[resolving]="conflict.resolving()"
						(resolve)="conflict.resolve()"
						(discard)="conflict.discard()" />
				</div>
			}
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
								[branchId]="data.branchId()"
								[conflicted]="conflict.conflicted()" />
							<osee-attribute-delete-button
								[deletable]="isDeletable(attr) && !blocked()"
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
							[branchId]="data.branchId()"
							[conflicted]="conflict.conflicted()" />
						<osee-attribute-delete-button
							[deletable]="isDeletable(attr) && !blocked()"
							[disabledReason]="deleteReason(attr)"
							(delete)="deleteInstance(attr)" />
					</div>
				}
			}
			@if (canAdd()) {
				<div class="tw-pt-2">
					<span [matTooltip]="blockedReason()">
						<button
							mat-stroked-button
							class="tw-text-foreground-text"
							[disabled]="blocked()"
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
			<span
				[matTooltip]="
					conflict.conflicted()
						? 'Resolve or discard the conflict first.'
						: ''
				">
				<button
					mat-stroked-button
					class="tw-text-foreground-text"
					[disabled]="conflict.conflicted()"
					(click)="done()">
					Done
				</button>
			</span>
		</div>
	`,
})
export class AttributeEditDialogComponent {
	protected data = inject<attributeEditDialogData>(MAT_DIALOG_DATA);
	private dialogRef =
		inject<MatDialogRef<AttributeEditDialogComponent>>(MatDialogRef);
	private currentTx = inject(CurrentTransactionService);
	private uiService = inject(UiService);
	private dirtyService = inject(EditorDirtyService);
	private pendingValues = inject(PendingAttributeValuesService);
	private artifactLoader = inject(ArtifactLoaderService);
	private changeNotification = inject(ArtifactChangeNotificationService);
	private editors = viewChildren(PersistedArtifactAttributeEditorComponent);

	/**
	 * The row as it was when another user's change landed on an unsaved edit. While set, the
	 * editors keep showing the user's input over this base instead of the refreshed row, so the
	 * conflict can be resolved against what the user started from. Cleared on resolve/discard.
	 */
	private conflictBaseRow = signal<artifactWithRelations | undefined>(
		undefined
	);

	/** Instances of this type on the shown row, in id order, with type metadata filled in. */
	protected instances = computed(() =>
		this.instancesOf(this.conflictBaseRow() ?? this.data.row())
	);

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

	/**
	 * Another user's change to this attribute type on this artifact (remote: another tab, browser
	 * or user; this tab's own saves arrive as `isLocal` and are ignored by the controller).
	 * Before the controller sees an event, the shown row is frozen when the user has unsaved
	 * edits, ahead of the table's own refetch (which waits for its 100ms batch window).
	 */
	private remoteChanges = toObservable(this.data.branchId).pipe(
		switchMap((branchId) =>
			this.changeNotification.forArtifact(branchId, this.data.artifactId)
		),
		filter(
			(inv) =>
				inv.changedAttributeTypeIds.length === 0 ||
				inv.changedAttributeTypeIds.includes(this.data.typeId)
		),
		tap((inv) => {
			if (
				!inv.isLocal &&
				this.conflictBaseRow() === undefined &&
				this.hasUnsavedEdits()
			) {
				this.conflictBaseRow.set(this.data.row());
			}
		})
	);

	/**
	 * Shared conflict handling (same flow as the artifact editor): flags a conflict when a remote
	 * change lands on an unsaved edit, blocks saves while flagged, and resolves through the
	 * shared resolution dialog.
	 */
	protected conflict = inject(ConflictResolutionService).controller(
		{
			changes: this.remoteChanges,
			hasUnsavedChanges: () => this.hasUnsavedEdits(),
			entityName: () => this.artifactName(),
			entityId: () => this.data.artifactId,
			baseAttrs: () => this.instances(),
			fetchServerAttrs: () =>
				this.artifactLoader
					.getArtifact(
						this.data.branchId(),
						this.data.artifactId,
						this.data.viewId()
					)
					.pipe(map((row) => this.instancesOf(row))),
			pendingValues: () => this.pendingValues.getAll(),
			commit: (ops) =>
				this.currentTx
					.modifyArtifactAndMutate(
						`Resolving ${this.data.template.name ?? 'attribute'} conflict`,
						this.data.artifactId,
						this.applicability(),
						this.toAttrConfig(ops),
						this.data.branchId()
					)
					.pipe(
						map((result) => ({
							staleGammas: result.failedGammas ?? [],
						}))
					),
			// The table refetches the row on the resolution's own local change event; release the
			// frozen base so the editors follow the live row again.
			refresh: () => this.conflictBaseRow.set(undefined),
			clearLocalState: () => {
				for (const attr of this.instances()) {
					this.dirtyService.markClean(this.editorKey(attr));
				}
				this.pendingValues.clear();
				this.conflictBaseRow.set(undefined);
			},
			onError: (message) => (this.uiService.ErrorText = message),
		},
		inject(DestroyRef)
	);

	/** Add, delete and Done wait while saving or while a conflict is unresolved. */
	protected blocked = computed(
		() => this.busy() || this.conflict.conflicted()
	);
	protected blockedReason = computed(() =>
		this.conflict.conflicted()
			? 'Resolve or discard the conflict first.'
			: this.busy()
				? 'Saving...'
				: ''
	);

	constructor() {
		// The text input / markdown editor commit on a ~500ms debounced blur. Closing the
		// dialog would destroy the editors before that fires, losing the edit. Flush any pending
		// edit on every close path (Done button, backdrop click, Escape) before teardown.
		this.dialogRef.beforeClosed().subscribe(() => this.flush());

		inject(DestroyRef).onDestroy(() => clearTimeout(this.busyTimer));
		// While a conflict is unresolved the editors hold the user's input but cannot save, so a
		// backdrop click or Escape would silently drop it. Keep the dialog open until resolved.
		effect(() => {
			this.dialogRef.disableClose = this.conflict.conflicted();
		});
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
		if (this.blocked()) {
			return this.blockedReason();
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
		if (this.blocked()) {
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
				this.data.branchId()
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

	/** Close; the `beforeClosed` hook flushes pending edits once for every close path. */
	protected done() {
		this.dialogRef.close();
	}

	/** Instances of this dialog's type on a row, in id order, with type metadata filled in. */
	private instancesOf(
		row: artifactWithRelations | undefined
	): attribute<string, ATTRIBUTETYPEID>[] {
		if (!row) {
			return [];
		}
		return sortInstancesById(
			row.attributes.filter((a) => a.typeId === this.data.typeId)
		).map((attr) => enrichAttributeInstance(attr, this.data.template));
	}

	/** Same key the persisted editor uses for dirty tracking. */
	private editorKey(attr: attribute<string, ATTRIBUTETYPEID>): string {
		return `${this.data.artifactId}-${attr.id}`;
	}

	private hasUnsavedEdits(): boolean {
		return this.instances().some((attr) =>
			this.dirtyService.isDirty(this.editorKey(attr))
		);
	}

	private toAttrConfig(ops: resolutionOperations): {
		set?: attribute<string, ATTRIBUTETYPEID>[];
		add?: attribute<string, ATTRIBUTETYPEID>[];
	} {
		return {
			...(ops.set.length > 0 ? { set: ops.set } : {}),
			...(ops.add.length > 0 ? { add: ops.add } : {}),
		};
	}
}
