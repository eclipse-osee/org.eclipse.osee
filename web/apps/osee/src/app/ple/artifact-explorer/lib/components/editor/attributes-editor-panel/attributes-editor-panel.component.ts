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
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	effect,
	inject,
	input,
	linkedSignal,
	signal,
	untracked,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { HttpResourceRef } from '@angular/common/http';
import { artifactTab } from '../../../types/artifact-explorer';
import { ArtifactExplorerHttpService } from '../../../services/artifact-explorer-http.service';
import { ArtifactExplorerEditAccessService } from '../../../services/artifact-explorer-edit-access.service';
import { ArtifactExplorerTabService } from '../../../services/artifact-explorer-tab.service';
import { attribute } from '@osee/attributes/types';
import {
	ATTRIBUTETYPEID,
	BASEATTRIBUTETYPEIDENUM,
	ATTRIBUTETYPEIDENUM,
	isAttributeInstanceDeletable,
} from '@osee/attributes/constants';
import { PersistedApplicabilityDropdownComponent } from '@osee/applicability/persisted-applicability-dropdown';
import { CurrentBranchInfoService, UiService } from '@osee/shared/services';
import { FormDirective } from '@osee/shared/directives';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import { provideOptionalControlContainerNgForm } from '@osee/shared/utils';
import { PersistedArtifactAttributeEditorComponent } from '../../../../../../shared/components/persisted-artifact-attribute-editor/persisted-artifact-attribute-editor.component';
import { AttributeGroupComponent } from './attribute-group/attribute-group.component';
import { AttributeDeleteButtonComponent } from '@osee/shared/components';
import {
	NativeContentEditorComponent,
	NativeEditorAttributes,
	NameAttribute,
	ExtensionAttribute,
	NativeContentAttribute,
	NativeContentSaveStatus,
	summarizeNativeChanges,
} from '../../../../../../shared/components/attributes-editor/native-content-editor/native-content-editor.component';
import {
	getExtensionChange,
	pickNativeContentFile,
} from '../../../../../../shared/components/attributes-editor/native-content-editor/pick-native-content-file';
import { getFileExtension } from '@osee/shared/utils';
import { CurrentTransactionService } from '@osee/transactions/services';
import { defaultIfEmpty, map, skip, take } from 'rxjs';
import {
	AddAttributeDialogComponent,
	addAttributeDialogData,
	addAttributeDialogResult,
} from './add-attribute-dialog/add-attribute-dialog.component';
import {
	ConflictResolutionService,
	EditorDirtyService,
	PendingAttributeValuesService,
	StagedAttributeService,
	conflictChangeNotification,
	resolutionOperations,
} from '@osee/shared/conflict-resolution';

@Component({
	selector: 'osee-attributes-editor-panel',
	imports: [
		FormsModule,
		PersistedApplicabilityDropdownComponent,
		FormDirective,
		PersistedArtifactAttributeEditorComponent,
		NativeContentEditorComponent,
		AttributeGroupComponent,
		AttributeDeleteButtonComponent,
	],
	viewProviders: [provideOptionalControlContainerNgForm()],
	providers: [PendingAttributeValuesService, StagedAttributeService],
	templateUrl: './attributes-editor-panel.component.html',
	changeDetection: ChangeDetectionStrategy.OnPush,
	styles: [
		`
			:host {
				--mat-select-enabled-trigger-text-color: inherit;
			}
		`,
	],
})
export class AttributesEditorPanelComponent {
	private currBranchInfoService = inject(CurrentBranchInfoService);
	private artExpHttpService = inject(ArtifactExplorerHttpService);
	private tabService = inject(ArtifactExplorerTabService);
	private currentTxService = inject(CurrentTransactionService);
	private uiService = inject(UiService);
	private dialog = inject(MatDialog);
	private dirtyService = inject(EditorDirtyService);
	private pendingValuesService = inject(PendingAttributeValuesService);
	private stagedAttributeService = inject(StagedAttributeService);
	private conflictResolution = inject(ConflictResolutionService);

	tab = input.required<artifactTab>();
	deleteMode = input(false);
	/** Incremented by parent when a remote change is detected. */
	remoteChangeCount = input(0);

	/**
	 * Remote-change stream fed to the conflict dialog so it re-derives against fresh
	 * server state while open. Each parent increment of {@link remoteChangeCount} maps to
	 * an `attribute_modified` notification; the initial value is skipped so only genuine
	 * new remote changes trigger a live re-fetch. The dialog re-fetches on each emission.
	 */
	private readonly remoteChanges$ = toObservable(this.remoteChangeCount).pipe(
		skip(1),
		map(
			(): conflictChangeNotification => ({
				changeTypes: ['attribute_modified'],
				isLocal: false,
			})
		)
	);
	/** Shared artifact resource from parent (includes relations). */
	artifactResource =
		input.required<HttpResourceRef<artifactWithRelations | undefined>>();

	branchHasPleCategory = this.currBranchInfoService.branchHasPleCategory;

	/**
	 * Whether this artifact has been changed remotely while the user has
	 * unsaved local edits. When true, the template should show a warning banner.
	 */
	readonly remoteChangeWhileDirty = signal(false);

	/** True while the conflict dialog is fetching the latest server state. */
	readonly resolvingConflict = signal(false);

	// Derived signals for the resource
	private branchId = computed(() => this.tab().branchId);
	private _artifactId = computed(() => this.tab().artifact.id);
	private viewId = computed(() => this.tab().viewId);

	/** Track last seen remote change count to detect only NEW remote events. */
	private lastSeenRemoteCount = 0;

	/**
	 * Detects when a new remote change arrives while editors are dirty.
	 * Only fires on actual remoteChangeCount increments — not on re-evaluations
	 * caused by unrelated signal changes (like dirty state clearing during save).
	 *
	 * When dirty, the parent skips reloading the shared resource so the user's
	 * in-progress edits are preserved. We simply flag the conflict here; the
	 * latest server state is fetched on demand when the resolution dialog opens.
	 */
	private _flagRemoteConflict = effect(() => {
		const count = this.remoteChangeCount();
		if (count > this.lastSeenRemoteCount) {
			this.lastSeenRemoteCount = count;
			// Check dirty state without tracking it — we only want this effect
			// to re-run when remoteChangeCount changes, not when dirty state changes.
			const isDirty = untracked(() =>
				this.dirtyService.hasDirtyEditors()
			);
			if (isDirty) {
				this.remoteChangeWhileDirty.set(true);
			}
		}
	});

	/**
	 * Id the conflict flag was last published under. Clearing the old id on a change
	 * avoids orphaning a stale conflicted entry; a panel is pinned to one artifact in
	 * practice, this just doesn't rely on that silently.
	 */
	private _publishedConflictId: `${number}` | null = null;

	/**
	 * Mirror this artifact's conflict state into the root dirty service so close
	 * flows (tab X, browser unload) can tell "dirty but auto-saving" (close freely)
	 * from "blocked by an unresolved conflict" (must warn — the edit can't be saved
	 * until resolved). The panel owns the truth; this just publishes it.
	 */
	private _publishConflictState = effect(() => {
		const id = this.artifactId();
		const conflicted = this.remoteChangeWhileDirty();
		if (
			this._publishedConflictId !== null &&
			this._publishedConflictId !== id
		) {
			this.dirtyService.setConflicted(this._publishedConflictId, false);
		}
		this._publishedConflictId = id;
		this.dirtyService.setConflicted(id, conflicted);
	});

	/** Clear this artifact's published conflict flag when the panel is destroyed. */
	private _clearConflictOnDestroy = inject(DestroyRef).onDestroy(() => {
		this.dirtyService.setConflicted(this.artifactId(), false);
	});

	/**
	 * Dismisses the remote-change warning and forces a refresh,
	 * discarding any local unsaved edits.
	 */
	dismissAndRefresh() {
		this.dirtyService.clearAll();
		this.pendingValuesService.clear();
		this.stagedAttributeService.clear();
		this.clearPendingNativeContent();
		this.remoteChangeWhileDirty.set(false);
		this.artifactResource().reload();
	}

	/**
	 * Records a dirty attribute value so it can be used in conflict resolution.
	 * Called by child editors when they have pending unsaved changes.
	 */
	trackDirtyValue(attrId: string, value: string) {
		this.pendingValuesService.set(attrId, value);
	}

	/**
	 * Removes a tracked dirty value (e.g., after a successful save).
	 */
	clearDirtyValue(attrId: string) {
		this.pendingValuesService.remove(attrId);
	}

	/**
	 * Opens the conflict resolution dialog. Fetches the latest server state
	 * on demand (the shared resource was intentionally NOT reloaded so local
	 * edits are preserved), then compares each dirty attribute against the
	 * server value to build the set of true conflicts.
	 */
	openConflictResolutionDialog() {
		this.conflictResolution.resolve({
			entityName:
				this.artifactResource().value()?.name ??
				this.tab().artifact.name,
			entityId: this.artifactId(),
			// Base set for conflict detection is the real server-backed attributes
			// only. Staged adds are reconciled through their own channel below;
			// including them here would corrupt base-vs-server instance counts.
			baseAttrs: this.serverBackedAttributes(),
			fetchServerAttrs: () =>
				this.artExpHttpService
					.getartifactWithRelations(
						this.branchId(),
						this._artifactId(),
						this.viewId(),
						false
					)
					.pipe(map((a) => a.attributes)),
			pendingValues: this.pendingValuesService.getAll(),
			stagedAdds: this.stagedAddsForResolution(),
			// Keep an open dialog live: each new remote change re-fetches + re-categorizes
			// so the user never resolves against a stale server value.
			changes: this.remoteChanges$,
			commit: (ops) =>
				this.currentTxService
					.modifyArtifactAndMutate(
						'Resolving attribute conflicts',
						this.artifactId(),
						this.applicability(),
						this.toAttrConfig(ops)
					)
					.pipe(
						// Surface optimistic-concurrency rejections to the shared flow so a
						// stale write (someone changed the attr while the dialog was open) is
						// re-resolved against the latest value rather than silently reported
						// as applied.
						map((result) => ({
							staleGammas: result.failedGammas ?? [],
						}))
					),
			refresh: () => this.artifactResource().reload(),
			clearLocalState: () => {
				this.dirtyService.clearAll();
				this.pendingValuesService.clear();
				this.stagedAttributeService.clear();
				// A failed file upload is not a dialog candidate (binary content);
				// resolving reconciles to the server's file.
				this.clearPendingNativeContent();
				this.remoteChangeWhileDirty.set(false);
			},
			onError: (message) => (this.uiService.ErrorText = message),
			setResolving: (resolving) => this.resolvingConflict.set(resolving),
		});
	}

	/**
	 * Builds the staged-add inputs for conflict resolution, overlaying each staged
	 * instance with its latest pending value (a staged add edited in place before
	 * resolving records the newest value under its stagedKey, not on the stored
	 * instance). Keyed by stagedKey so the shared logic can echo it back on any
	 * resulting collision conflict.
	 */
	private stagedAddsForResolution() {
		return this.stagedAttributeService
			.getAll()
			.map(({ stagedKey, attr }) => {
				const pending = this.pendingValuesService.get(stagedKey);
				return {
					key: stagedKey,
					attr:
						pending !== undefined
							? { ...attr, value: pending }
							: attr,
				};
			});
	}

	/** Maps resolution operations to the transaction attr-config shape. */
	private toAttrConfig(ops: resolutionOperations): {
		set?: attribute<string, ATTRIBUTETYPEID>[];
		add?: attribute<string, ATTRIBUTETYPEID>[];
	} {
		const attrConfig: {
			set?: attribute<string, ATTRIBUTETYPEID>[];
			add?: attribute<string, ATTRIBUTETYPEID>[];
		} = {};
		if (ops.set.length > 0) attrConfig.set = ops.set;
		if (ops.add.length > 0) attrConfig.add = ops.add;
		return attrConfig;
	}

	/** Sync artifact name back to tab title when resource refreshes with a new name. */
	private _nameSyncEffect = effect(() => {
		const name = this.artifactResource().value()?.name;
		if (name && name !== this.tab().artifact.name) {
			this.tabService.updateTabTitle(
				this.tab().branchId,
				this.tab().artifact.id,
				name
			);
		}
	});

	/**
	 * The artifact's real, server-backed attributes (sorted), WITHOUT any locally
	 * staged additions. This is the base set for conflict detection: staged adds are
	 * reconciled separately, so mixing them in here would corrupt base-vs-server
	 * comparisons (e.g. inflating per-type instance counts used to detect a
	 * server-side add of the same type).
	 *
	 * Caches the last known good value in `_lastAttributes` so the UI does not flash
	 * empty while the resource is refetching.
	 */
	protected serverBackedAttributes = computed<
		attribute<string, ATTRIBUTETYPEID>[]
	>(() => {
		const resourceAttrs = this.artifactResource().value()?.attributes;
		if (resourceAttrs) {
			this._lastAttributes = [...resourceAttrs].sort(this.byTypeThenId);
		}
		return (
			this._lastAttributes ??
			[...this.tab().artifact.attributes].sort(this.byTypeThenId)
		);
	});

	/**
	 * The attributes rendered in the editor: the server-backed set plus any
	 * locally-staged additions (created while conflicted, not yet persisted) so
	 * they render and can be edited in place. Staged instances keep their
	 * server-add sentinel gamma but expose the stable stagedKey as `id` so each
	 * stages/rings/resolves independently; the child editor keys dirty/pending
	 * state by `id`, and its persist path is a no-op while conflicted, so these
	 * never hit the transaction layer until resolution.
	 */
	protected attributes = computed<attribute<string, ATTRIBUTETYPEID>[]>(
		() => {
			const serverAttrs = this.serverBackedAttributes();
			const staged = this.stagedAttributesForDisplay();
			if (staged.length === 0) {
				return serverAttrs;
			}
			return [...serverAttrs, ...staged].sort(this.byTypeThenId);
		}
	);

	/** Stable attribute ordering: by type, then by instance id. */
	private byTypeThenId = (
		a: attribute<string, ATTRIBUTETYPEID>,
		b: attribute<string, ATTRIBUTETYPEID>
	) => {
		const typeCompare = a.typeId.localeCompare(b.typeId);
		if (typeCompare !== 0) return typeCompare;
		return a.id.localeCompare(b.id);
	};

	private _lastAttributes: attribute<string, ATTRIBUTETYPEID>[] | null = null;

	/**
	 * Staged additions shaped for display: the stable {@link stagedKey} is exposed
	 * as the instance `id` so dirty flags, pending values, and the amber ring key
	 * uniquely per staged instance (all share the `-1` add sentinel otherwise). The
	 * cast is deliberate and local to this panel, which owns the temp-key
	 * convention; the child editor treats `id` opaquely for keying and never
	 * persists these while conflicted.
	 */
	private stagedAttributesForDisplay = computed<
		attribute<string, ATTRIBUTETYPEID>[]
	>(() =>
		this.stagedAttributeService.stagedAdds().map(
			({ stagedKey, attr }) =>
				({
					...attr,
					id: stagedKey,
				}) as unknown as attribute<string, ATTRIBUTETYPEID>
		)
	);

	/** The Name attribute (always shown first). */
	protected nameAttr = computed(() =>
		this.attributes().find((a) => a.name?.toLowerCase() === 'name')
	);

	/** All attributes except Name and native-content-related ones (shown after applicability). */
	protected otherAttrs = computed(() =>
		this.attributes().filter(
			(a) =>
				a.name?.toLowerCase() !== 'name' &&
				a.typeId !== ATTRIBUTETYPEIDENUM.NATIVE_CONTENT &&
				a.typeId !== ATTRIBUTETYPEIDENUM.EXTENSION
		)
	);

	/** Attributes grouped by typeId for rendering. Single-instance types are solo, multi-instance are grouped. */
	protected groupedAttrs = computed(() => {
		const attrs = this.otherAttrs();
		const groups = new Map<
			string,
			{ name: string; attrs: attribute<string, ATTRIBUTETYPEID>[] }
		>();

		for (const attr of attrs) {
			const key = attr.typeId;
			if (!groups.has(key)) {
				groups.set(key, { name: attr.name ?? key, attrs: [] });
			}
			groups.get(key)!.attrs.push(attr);
		}

		return [...groups.values()];
	});

	/** Detect if this artifact has native content (Name + Extension + Native Content). */
	protected nativeEditorAttrs = computed<NativeEditorAttributes | null>(
		() => {
			const attrs = this.attributes();
			const name = attrs.find(
				(a) => a.typeId === BASEATTRIBUTETYPEIDENUM.NAME
			) as NameAttribute | undefined;
			const ext = attrs.find(
				(a) => a.typeId === ATTRIBUTETYPEIDENUM.EXTENSION
			) as ExtensionAttribute | undefined;
			const native = attrs.find(
				(a) => a.typeId === ATTRIBUTETYPEIDENUM.NATIVE_CONTENT
			) as NativeContentAttribute | undefined;
			return name && native
				? { name, extension: ext, nativeContent: native }
				: null;
		}
	);

	/** Changes whenever any stored file attribute changes (e.g. after a save reloads). */
	private readonly nativeRevision = computed(() => {
		const attrs = this.nativeEditorAttrs();
		return attrs
			? `${attrs.name.gammaId}|${attrs.extension?.gammaId ?? ''}|${attrs.nativeContent.gammaId}`
			: '';
	});

	// Pending changes and save status stay until the saved revision arrives, so
	// the editor keeps showing the new file instead of flashing the old one
	// between the transaction finishing and the artifact reloading.
	private readonly pendingNativeChanges = linkedSignal<
		string,
		attribute<string, ATTRIBUTETYPEID>[]
	>({ source: this.nativeRevision, computation: () => [] });
	protected readonly nativeSaveStatus = linkedSignal<
		string,
		NativeContentSaveStatus
	>({ source: this.nativeRevision, computation: () => null });
	protected readonly pendingNative = computed(() =>
		summarizeNativeChanges(this.pendingNativeChanges())
	);

	/** Native content auto-saves as soon as a replacement file is chosen. */
	protected handleNativeContentChanges(
		changes: attribute<string, ATTRIBUTETYPEID>[]
	) {
		this.pendingNativeChanges.set(changes);
		this.saveNativeContent();
	}

	/** Same `${artifactId}-${attributeId}` key format the persisted editors use. */
	private readonly nativeDirtyKey = computed(() => {
		const attrs = this.nativeEditorAttrs();
		return attrs ? `${this.artifactId()}-${attrs.nativeContent.id}` : null;
	});
	private publishedNativeDirtyKey: string | null = null;

	/**
	 * A file that is saving, or failed to save, is an unsaved edit like any other
	 * field: publishing it to the dirty service makes tab close await or prompt,
	 * browser unload prompt, and a remote change flag a conflict instead of
	 * reloading over it.
	 */
	private readonly _publishNativeDirty = effect(() => {
		const key = this.nativeDirtyKey();
		const dirty = this.nativeSaveStatus() !== null;
		untracked(() => {
			if (
				this.publishedNativeDirtyKey &&
				this.publishedNativeDirtyKey !== key
			) {
				this.dirtyService.markClean(this.publishedNativeDirtyKey);
			}
			this.publishedNativeDirtyKey = key;
			if (!key) return;
			if (dirty) {
				this.dirtyService.markDirty(key);
			} else {
				this.dirtyService.markClean(key);
			}
		});
	});
	private readonly _cleanNativeDirtyOnDestroy = inject(DestroyRef).onDestroy(
		() => {
			if (this.publishedNativeDirtyKey) {
				this.dirtyService.markClean(this.publishedNativeDirtyKey);
			}
		}
	);

	protected clearPendingNativeContent() {
		this.pendingNativeChanges.set([]);
		this.nativeSaveStatus.set(null);
	}

	protected saveNativeContent() {
		const changes = this.pendingNativeChanges();
		if (changes.length === 0) return;
		// Like the other editors, never write over an unresolved conflict.
		if (this.remoteChangeWhileDirty()) return;
		this.nativeSaveStatus.set('saving');

		// Build a single modifyArtifact call with all changes
		const setAttrs = changes.filter(
			(a) => !(a.id === '-1' && a.gammaId === '-1')
		);
		const addAttrs = changes.filter(
			(a) => a.id === '-1' && a.gammaId === '-1'
		);

		this.currentTxService
			.modifyArtifactAndMutate(
				'Updating native content',
				this.artifactId(),
				this.applicability(),
				{
					...(setAttrs.length > 0 ? { set: setAttrs } : {}),
					...(addAttrs.length > 0 ? { add: addAttrs } : {}),
				}
			)
			.pipe(take(1))
			// On success, the reload's new revision resets pending + status.
			.subscribe({
				next: (result) => {
					// A stale gamma (changed by someone else) is rejected without an
					// error or a reload, so fetch the latest file; its new revision
					// replaces this upload.
					if ((result.failedGammas?.length ?? 0) > 0) {
						this.nativeSaveStatus.set('error');
						this.uiService.ErrorText =
							'The file was changed by someone else, so yours was not saved. Showing the latest version.';
						this.artifactResource().reload();
					}
				},
				error: () => this.nativeSaveStatus.set('error'),
			});
	}

	/** Live: follows this tab's branch access, so an access change applies without reopening the tab. */
	protected readonly editable = inject(
		ArtifactExplorerEditAccessService
	).editableFor(computed(() => this.tab().branchId));

	protected artifactId = computed<`${number}`>(
		() =>
			(this.artifactResource().value()?.id ??
				this.tab().artifact.id) as `${number}`
	);

	protected applicability = computed(
		() =>
			this.artifactResource().value()?.applicability ??
			this.tab().artifact.applicability
	);

	/** The artifact type ID (used to fetch valid attribute types). */
	private artifactTypeId = computed<`${number}`>(
		() =>
			(this.artifactResource().value()?.typeId ??
				this.tab().artifact.typeId) as `${number}`
	);

	/** Opens the Add Attribute dialog. */
	openAddAttributeDialog() {
		this.artExpHttpService
			.getArtifactTypeAttributes(this.artifactTypeId())
			.pipe(take(1))
			.subscribe((allTypes) => {
				const dialogData: addAttributeDialogData = {
					// Extension is set from the file (adding Native Content picks one),
					// and the panel never renders it as its own field.
					allAttributeTypes: allTypes.filter(
						(type) => type.typeId !== ATTRIBUTETYPEIDENUM.EXTENSION
					),
					existingAttributes: this.attributes(),
				};
				const dialogRef = this.dialog.open(
					AddAttributeDialogComponent,
					{
						data: dialogData,
						width: '480px',
						restoreFocus: false,
					}
				);
				dialogRef
					.afterClosed()
					.pipe(take(1))
					.subscribe(
						(result: addAttributeDialogResult | undefined) => {
							if (result && result.selectedTypes.length > 0) {
								this.addAttributes(result.selectedTypes);
							}
						}
					);
			});
	}

	/**
	 * Adds new attribute instances via the transaction service.
	 * Creates new attributes with default empty values for the selected types.
	 */
	private addAttributes(selectedTypes: attribute<string, ATTRIBUTETYPEID>[]) {
		const nativeType = selectedTypes.find(
			(type) => type.typeId === ATTRIBUTETYPEIDENUM.NATIVE_CONTENT
		);
		const types = selectedTypes.filter((type) => type !== nativeType);
		const newAttrs: attribute<string, ATTRIBUTETYPEID>[] = types.map(
			(type) => ({
				id: '-1' as const,
				typeId: type.typeId,
				gammaId: '-1' as const,
				// Prefer the server-seeded default (carried in the token's value,
				// e.g. Extension -> "md"); fall back to a store-type default.
				value: this.getSeededDefaultValue(type),
				name: type.name,
				storeType: type.storeType,
				multiplicity: type.multiplicity,
			})
		);

		// While a conflict is pending, do NOT commit new attributes to the server:
		// that would bypass resolution and immediately apply changes made in a
		// conflict state. Stage them locally instead (amber ring, editable in place),
		// to be reconciled and applied through the resolution dialog.
		if (this.remoteChangeWhileDirty()) {
			// A file is binary content the resolution dialog can't reconcile.
			if (nativeType) {
				this.uiService.ErrorText =
					'Resolve the pending conflict before adding a file.';
			}
			this.stageAttributes(newAttrs);
			return;
		}

		if (nativeType) {
			this.addNativeContentFromFile(nativeType, newAttrs);
		} else if (newAttrs.length > 0) {
			this.commitAddedAttributes({ add: newAttrs });
		}
	}

	/** One transaction for everything chosen in a single add, so writes never race. */
	private commitAddedAttributes(config: {
		add: attribute<string, ATTRIBUTETYPEID>[];
		set?: attribute<string, ATTRIBUTETYPEID>[];
	}) {
		const count = config.add.length + (config.set?.length ?? 0);
		this.currentTxService
			.modifyArtifactAndMutate(
				`Adding attribute${count > 1 ? 's' : ''} to artifact`,
				this.artifactId(),
				this.applicability(),
				config
			)
			.pipe(take(1))
			.subscribe({
				error: (err) => {
					this.uiService.ErrorText = `Failed to add attribute: ${err?.message ?? 'Unknown error'}`;
				},
			});
	}

	/**
	 * Stages new attribute instances locally instead of persisting them, used while
	 * the artifact is conflicted. Each staged instance gets a stable client key so
	 * it is dirty-tracked, ringed, and resolved independently (all share the `-1`
	 * add sentinel otherwise). The pending value is recorded under the same key so
	 * an in-place edit before resolution is carried into the dialog.
	 */
	private stageAttributes(newAttrs: attribute<string, ATTRIBUTETYPEID>[]) {
		for (const attr of newAttrs) {
			const stagedKey = this.stagedAttributeService.nextKey();
			this.stagedAttributeService.add(stagedKey, attr);
			this.pendingValuesService.set(stagedKey, `${attr.value}`);
			this.dirtyService.markDirty(`${this.artifactId()}-${stagedKey}`);
		}
	}

	/**
	 * Checks whether a specific attribute instance can be deleted
	 * based on multiplicity minimums. Shared with the create dialog so the rule
	 * stays consistent.
	 */
	protected isDeletable(attr: attribute<string, ATTRIBUTETYPEID>): boolean {
		return isAttributeInstanceDeletable(attr, this.attributes());
	}

	/**
	 * Deletes a single attribute instance inline from the editor.
	 * Checks multiplicity minimum before allowing deletion.
	 */
	protected deleteInlineAttribute(attr: attribute<string, ATTRIBUTETYPEID>) {
		if (!isAttributeInstanceDeletable(attr, this.attributes())) {
			this.uiService.ErrorText =
				'Cannot delete: at least one instance of this attribute is required.';
			return;
		}

		// A staged instance was never persisted, so "deleting" it is purely local: drop
		// it from the staged store. Issuing a delete mutation would round-trip the server
		// mid-conflict, shift the base, and drop the pending conflict.
		if (this.stagedAttributeService.has(attr.id)) {
			this.discardStagedAttribute(attr.id);
			return;
		}

		// Deleting a persisted instance while conflicted would immediately commit and
		// bypass resolution (the same class of bug staging fixes for adds). Hold it
		// until the user resolves, matching how value edits are blocked while conflicted.
		if (this.remoteChangeWhileDirty()) {
			this.uiService.ErrorText =
				'Resolve the pending conflict before deleting this attribute.';
			return;
		}

		this.deleteAttributes([attr]);
	}

	/**
	 * Deletes the file: its Native Content plus the Extension, which only
	 * describes that content and would otherwise linger hidden.
	 */
	protected deleteNativeContent(attrs: NativeEditorAttributes) {
		if (!this.isDeletable(attrs.nativeContent)) {
			this.uiService.ErrorText =
				'Cannot delete: this artifact type requires its file.';
			return;
		}
		if (this.remoteChangeWhileDirty()) {
			this.uiService.ErrorText =
				'Resolve the pending conflict before deleting the file.';
			return;
		}
		const extension =
			attrs.extension && this.isDeletable(attrs.extension)
				? [attrs.extension]
				: [];
		this.deleteAttributes([attrs.nativeContent, ...extension]);
	}

	/**
	 * Adding Native Content means adding a file, so it opens the file picker
	 * instead of creating an empty attribute. The file, its Extension and the
	 * other attributes chosen in the same add go in one transaction. Cancelling
	 * the picker still adds the others.
	 */
	private addNativeContentFromFile(
		nativeType: attribute<string, ATTRIBUTETYPEID>,
		otherNewAttrs: attribute<string, ATTRIBUTETYPEID>[]
	) {
		const extension = this.attributes().find(
			(a) => a.typeId === ATTRIBUTETYPEIDENUM.EXTENSION
		);
		pickNativeContentFile(this.dialog, {
			mode: 'add',
			attributeName: nativeType.name,
		})
			.pipe(defaultIfEmpty(null), take(1))
			.subscribe({
				next: (picked) => {
					if (!picked) {
						if (otherNewAttrs.length > 0) {
							this.commitAddedAttributes({ add: otherNewAttrs });
						}
						return;
					}
					const nativeContent: attribute<string, ATTRIBUTETYPEID> = {
						id: '-1',
						gammaId: '-1',
						typeId: nativeType.typeId,
						name: nativeType.name,
						storeType: nativeType.storeType,
						multiplicity: nativeType.multiplicity,
						value: picked.binaryContent,
					};
					const extensionChange = getExtensionChange(
						extension,
						getFileExtension(picked.file.name)
					);
					const extensionIsNew = extensionChange?.id === '-1';
					this.commitAddedAttributes({
						add: [
							nativeContent,
							...(extensionChange && extensionIsNew
								? [extensionChange]
								: []),
							...otherNewAttrs,
						],
						...(extensionChange && !extensionIsNew
							? { set: [extensionChange] }
							: {}),
					});
				},
				error: (err) => {
					this.uiService.ErrorText = `Failed to read the file: ${err?.message ?? 'Unknown error'}`;
				},
			});
	}

	/**
	 * Discards a locally-staged addition: removes it from the staged store and clears
	 * the dirty flag and pending value tracked under its client key.
	 */
	private discardStagedAttribute(stagedKey: string) {
		this.stagedAttributeService.remove(stagedKey);
		this.pendingValuesService.remove(stagedKey);
		this.dirtyService.markClean(`${this.artifactId()}-${stagedKey}`);
	}

	/**
	 * Deletes attribute instances via the transaction service using gammas.
	 */
	private deleteAttributes(attrs: attribute<string, ATTRIBUTETYPEID>[]) {
		this.currentTxService
			.modifyArtifactAndMutate(
				`Deleting attribute${attrs.length > 1 ? 's' : ''} from artifact`,
				this.artifactId(),
				this.applicability(),
				{ delete: attrs }
			)
			.pipe(take(1))
			.subscribe({
				error: (err) => {
					this.uiService.ErrorText = `Failed to delete attribute: ${err?.message ?? 'Unknown error'}`;
				},
			});
	}

	/**
	 * Returns the initial value for a newly added attribute. Prefers the
	 * server-seeded default carried in the attribute type token's `value`
	 * (from GET /orcs/types/artifact/{id}/attributes, e.g. Extension -> "md"),
	 * falling back to a store-type default when the type has no default.
	 */
	private getSeededDefaultValue(
		type: attribute<string, ATTRIBUTETYPEID>
	): string {
		const seeded = `${type.value ?? ''}`;
		if (seeded !== '') {
			return seeded;
		}
		return this.getStoreTypeDefault(type);
	}

	/** Returns an appropriate default value for a new attribute based on store type. */
	private getStoreTypeDefault(
		type: attribute<string, ATTRIBUTETYPEID>
	): string {
		switch (type.storeType) {
			case 'Boolean':
				return 'false';
			case 'Integer':
			case 'Long':
				return '0';
			default:
				return '';
		}
	}
}
