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
	linkedSignal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { of, switchMap } from 'rxjs';
import {
	BytesPipe,
	base64ToBlob,
	createObjectUrl$,
	retypeBlob,
} from '@osee/shared/utils';
import { NativeContentDownloadService } from '../native-content-download.service';
import { getNativePreviewKind } from './native-content-preview-kind';
import {
	NATIVE_IMAGE_VIEWER_DIALOG_CONFIG,
	NativeImageViewerDialogComponent,
	NativeImageViewerDialogData,
} from './native-image-viewer-dialog.component';

type ImageSize = { width: number; height: number };

type BlobSource = {
	key: string;
	pending: string | null;
	stored: Blob | undefined;
	loading: boolean;
	extension: string;
};

/**
 * Inline preview of an artifact's native content. Shows the pending (unsaved)
 * upload when provided, otherwise the stored content. Renders nothing for
 * file types without a preview kind.
 */
@Component({
	selector: 'osee-native-content-preview',
	imports: [MatIcon, MatIconButton, MatTooltip, BytesPipe],
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './native-content-preview.component.html',
})
export class NativeContentPreviewComponent {
	branchId = input<string>('');
	artifactId = input<string>('');
	extension = input<string>('');
	/** Display name, used as the image's accessible name. */
	fileName = input<string>('');
	/** Changes when stored content changes (e.g. the attribute's gamma id). */
	revision = input<string>('');
	/** Base64 of an unsaved upload that supersedes the stored content. */
	pendingContent = input<string | null>(null);

	protected readonly kind = computed(() =>
		getNativePreviewKind(this.extension())
	);

	private readonly dialog = inject(MatDialog);

	// Source: stored content. Deliberately independent of `pendingContent`:
	// toggling the request on pending would cancel in-flight downloads (logged by
	// the server as a failed write) and refetch unchanged content after a save.
	private readonly storedContent = inject(
		NativeContentDownloadService
	).createNativeContentResource(() => {
		const revision = this.revision();
		const branchId = this.branchId();
		const artifactId = this.artifactId();
		return this.kind() && branchId && artifactId
			? { branchId, artifactId, revision }
			: undefined;
	});

	// Sinks
	/**
	 * The file to show. While the same artifact's stored file reloads (e.g. after
	 * a save clears the pending upload), the previous image stays up instead of
	 * flashing the loading skeleton. Unchanged inputs reuse the previous blob so
	 * the image is not re-decoded.
	 */
	private readonly blob = linkedSignal<BlobSource, Blob | null>({
		source: () => ({
			key: `${this.branchId()}|${this.artifactId()}`,
			pending: this.pendingContent(),
			stored: this.storedContent.hasValue()
				? this.storedContent.value()
				: undefined,
			loading: this.storedContent.isLoading(),
			extension: this.extension(),
		}),
		computation: (source, previous) => {
			const prev =
				previous &&
				previous.source.key === source.key &&
				previous.source.extension === source.extension
					? previous
					: undefined;
			if (source.pending) {
				return prev?.source.pending === source.pending
					? prev.value
					: base64ToBlob(source.pending, source.extension);
			}
			// Mid-reload, keep whatever is shown (often the just-saved upload)
			// rather than the skeleton or the pre-save stored file.
			if (source.loading && prev?.value) {
				return prev.value;
			}
			if (source.stored) {
				// Reuse only a blob that came from this same stored file, not one
				// shown for a pending upload (e.g. after Discard).
				return !prev?.source.pending &&
					prev?.source.stored === source.stored
					? prev.value
					: retypeBlob(source.stored, source.extension);
			}
			return null;
		},
	});

	// Revokes each object URL when the blob changes or the component is destroyed.
	protected readonly objectUrl = toSignal(
		toObservable(this.blob).pipe(
			switchMap((blob) => (blob ? createObjectUrl$(blob) : of(null)))
		),
		{ initialValue: null }
	);

	// The skeleton only covers the first load; reloads keep the current image.
	protected readonly isLoading = computed(
		() => !this.blob() && this.storedContent.isLoading()
	);
	protected readonly isEmpty = computed(() => this.blob()?.size === 0);
	protected readonly hasLoadError = computed(
		() => !this.pendingContent() && !!this.storedContent.error()
	);

	// Per-image UI state resets whenever a new image is shown.
	protected readonly imageFailed = linkedSignal<string | null, boolean>({
		source: this.objectUrl,
		computation: () => false,
	});
	// Kept until the new image loads, so the caption doesn't blink on a swap.
	protected readonly imageSize = linkedSignal<
		string | null,
		ImageSize | null
	>({
		source: this.objectUrl,
		computation: (_url, previous) => previous?.value ?? null,
	});

	protected readonly byteSize = computed(() => this.blob()?.size ?? 0);

	protected onImageLoad(event: Event): void {
		const image = event.target as HTMLImageElement;
		this.imageSize.set({
			width: image.naturalWidth,
			height: image.naturalHeight,
		});
	}

	protected openViewer(): void {
		const blob = this.blob();
		if (!blob) return;
		this.dialog.open<
			NativeImageViewerDialogComponent,
			NativeImageViewerDialogData
		>(NativeImageViewerDialogComponent, {
			...NATIVE_IMAGE_VIEWER_DIALOG_CONFIG,
			data: { blob, fileName: this.fileName() },
		});
	}

	protected retry(): void {
		this.storedContent.reload();
	}
}
