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
	inject,
	input,
	output,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTooltip } from '@angular/material/tooltip';
import { take, tap } from 'rxjs/operators';
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
	BASEATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';
import {
	getFileExtension,
	getFileNameWithoutExtension,
} from '@osee/shared/utils';
import { attribute } from '@osee/attributes/types';
import { UiService } from '@osee/shared/services';
import { NativeContentDownloadService } from './native-content-download.service';
import {
	getExtensionChange,
	pickNativeContentFile,
} from './pick-native-content-file';
import { NativeContentPreviewComponent } from './native-content-preview/native-content-preview.component';
import {
	getNativeFileIcon,
	getNativePreviewKind,
} from './native-content-preview/native-content-preview-kind';

/**
 * Stricter attribute subtypes to guarantee identity and storeType.
 */
export type NameAttribute = attribute<string, ATTRIBUTETYPEID> & {
	typeId: typeof BASEATTRIBUTETYPEIDENUM.NAME;
	storeType: 'String';
};

export type ExtensionAttribute = attribute<string, ATTRIBUTETYPEID> & {
	typeId: typeof ATTRIBUTETYPEIDENUM.EXTENSION;
	storeType: 'String';
};

export type NativeContentAttribute = attribute<string, ATTRIBUTETYPEID> & {
	typeId: typeof ATTRIBUTETYPEIDENUM.NATIVE_CONTENT;
	storeType: 'Input Stream';
};

/**
 * Input containing required attributes and optional extension.
 */
export type NativeEditorAttributes = {
	name: NameAttribute;
	nativeContent: NativeContentAttribute;
	extension?: ExtensionAttribute;
};

/** Display values of not-yet-saved native content changes. */
export type PendingNativeContent = {
	name: string | null;
	extension: string | null;
	/** Base64 of the replacement file. */
	content: string | null;
	hasChanges: boolean;
};

/** Auto-save lifecycle; `null` when idle or when a parent form saves later. */
export type NativeContentSaveStatus = 'saving' | 'error' | null;

export const NO_PENDING_NATIVE_CONTENT: PendingNativeContent = {
	name: null,
	extension: null,
	content: null,
	hasChanges: false,
};

/** Derives the editor's pending display values from its emitted changes. */
export function summarizeNativeChanges(
	changes: attribute<string, ATTRIBUTETYPEID>[]
): PendingNativeContent {
	const valueOf = (typeId: string) =>
		changes.find((a) => a.typeId === typeId)?.value ?? null;
	return {
		name: valueOf(BASEATTRIBUTETYPEIDENUM.NAME),
		extension: valueOf(ATTRIBUTETYPEIDENUM.EXTENSION),
		content: valueOf(ATTRIBUTETYPEIDENUM.NATIVE_CONTENT),
		hasChanges: changes.length > 0,
	};
}

@Component({
	selector: 'osee-native-content-editor',
	imports: [
		MatButton,
		MatIconButton,
		MatIcon,
		MatProgressSpinner,
		MatTooltip,
		NativeContentPreviewComponent,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './native-content-editor.component.html',
})
export class NativeContentEditorComponent {
	// Strict input: requires name and nativeContent; extension optional
	nativeEditorAttributes = input.required<NativeEditorAttributes>();
	// Parent controls editability
	editable = input<boolean>(true);
	// Required for URL-based download and preview
	branchId = input<string>('');
	artifactId = input<string>('');
	// Whether there are unsaved native content changes (controlled by parent)
	hasUnsavedChanges = input<boolean>(false);
	// Pending display values (controlled by parent)
	pendingName = input<string | null>(null);
	pendingExtension = input<string | null>(null);
	pendingContent = input<string | null>(null);
	/**
	 * Set by parents that auto-save. While `'saving'` the file can't be changed
	 * again; `'error'` offers Retry / Discard. Leave `null` when a parent form
	 * saves later (pending changes then read as "Unsaved changes").
	 */
	saveStatus = input<NativeContentSaveStatus>(null);
	/**
	 * True while the artifact has an unresolved remote-change conflict. Like the
	 * other persisted editors, the file can't be written until it is resolved.
	 */
	conflicted = input<boolean>(false);

	// Outputs
	readonly updatedAttributes = output<attribute<string, ATTRIBUTETYPEID>[]>();
	readonly retryRequested = output<void>();
	readonly discardRequested = output<void>();

	// DI
	private readonly dialog = inject(MatDialog);
	private readonly downloadService = inject(NativeContentDownloadService);
	private readonly uiService = inject(UiService);

	// Derived values for display — prefer pending values over input values
	protected readonly label = computed<string>(
		() =>
			this.nativeEditorAttributes().nativeContent.name || 'Native Content'
	);

	protected readonly fileBaseName = computed<string>(() => {
		const pending = this.pendingName();
		if (pending !== null) return pending;
		return this.nativeEditorAttributes().name.value ?? '';
	});

	protected readonly fileExtension = computed<string>(() => {
		const pending = this.pendingExtension();
		if (pending !== null) return pending;
		const ext = this.nativeEditorAttributes().extension;
		return ext ? (ext.value ?? '') : '';
	});

	protected readonly fullFileName = computed<string>(() => {
		const base = this.fileBaseName();
		const ext = this.fileExtension();
		return ext ? `${base}.${ext}` : base;
	});

	protected readonly previewKind = computed(() =>
		getNativePreviewKind(this.fileExtension())
	);

	protected readonly fileIcon = computed(() =>
		getNativeFileIcon(this.previewKind())
	);

	protected readonly isSaving = computed(
		() => this.saveStatus() === 'saving'
	);

	protected readonly canDownload = computed<boolean>(
		() =>
			!!this.branchId() &&
			!!this.artifactId() &&
			!this.hasUnsavedChanges()
	);

	protected readonly downloadTooltip = computed<string>(() => {
		if (this.canDownload()) return 'Download This File';
		if (this.isSaving()) return 'Download is available once saved.';
		return this.hasUnsavedChanges()
			? 'Save changes before downloading.'
			: 'Download is unavailable: missing artifact context.';
	});

	protected readonly canUpdate = computed(
		() => this.editable() && !this.isSaving() && !this.conflicted()
	);

	protected readonly updateTooltip = computed<string>(() => {
		if (!this.editable()) {
			return 'Updates are disabled: artifact is not editable.';
		}
		if (this.conflicted()) {
			return 'Resolve the pending conflict before updating the file.';
		}
		return this.isSaving()
			? 'Wait for the current save to finish.'
			: 'Update This File';
	});

	protected readonly retryTooltip = computed(() =>
		this.conflicted()
			? 'Resolve the pending conflict before retrying.'
			: 'Retry Saving'
	);

	protected onClickDownload(): void {
		const branch = this.branchId();
		const artifact = this.artifactId();
		if (!branch || !artifact) return;
		this.downloadService
			.downloadNativeContent(
				branch,
				artifact,
				this.fullFileName() || 'download'
			)
			.pipe(take(1))
			.subscribe({
				error: (err) => {
					this.uiService.ErrorText = `Failed to download the file: ${err?.message ?? 'Unknown error'}`;
				},
			});
	}

	// Emit only the attributes the chosen file changes; the parent saves them.
	protected onClickOpenUpdate(): void {
		if (!this.canUpdate()) return;
		pickNativeContentFile(this.dialog, {
			mode: 'update',
			currentFileName: this.fullFileName(),
			attributeName: this.label(),
		})
			.pipe(
				tap(({ file, binaryContent }) => {
					const current = this.nativeEditorAttributes();
					const changes: attribute<string, ATTRIBUTETYPEID>[] = [];
					const incomingName = getFileNameWithoutExtension(file.name);
					if (incomingName !== current.name.value) {
						changes.push({ ...current.name, value: incomingName });
					}
					if (binaryContent !== current.nativeContent.value) {
						changes.push({
							...current.nativeContent,
							value: binaryContent,
						});
					}
					const extensionChange = getExtensionChange(
						current.extension,
						getFileExtension(file.name)
					);
					if (extensionChange) {
						changes.push(extensionChange);
					}
					if (changes.length > 0) {
						this.updatedAttributes.emit(changes);
					}
				})
			)
			.subscribe();
	}
}
