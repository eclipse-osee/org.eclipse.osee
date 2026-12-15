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
	inject,
	signal,
} from '@angular/core';
import {
	MAT_DIALOG_DATA,
	MatDialogActions,
	MatDialogContent,
	MatDialogRef,
	MatDialogTitle,
} from '@angular/material/dialog';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { of, switchMap } from 'rxjs';
import {
	BytesPipe,
	createObjectUrl$,
	isSupportedImageFile,
} from '@osee/shared/utils';
import { DragAndDropUploadComponent } from '../../components/drag-and-drop-upload/drag-and-drop-upload.component';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';

/**
 * `add` attaches a first file (e.g. after adding the Native Content attribute);
 * `update` replaces the current one.
 */
export type UpdateNativeContentDialogData = (
	| { mode: 'add' }
	| {
			mode: 'update';
			file: {
				fileName: string;
				sizeBytes?: number;
			};
	  }
) & {
	/** Attribute shown in the explanation, e.g. "Native Content". */
	attributeName?: string;
	maxFileSizeBytes?: number;
	accept?: string;
};

type DialogCopy = {
	icon: string;
	title: string;
	dropTitle: string;
	submitLabel: string;
};

const COPY: Record<UpdateNativeContentDialogData['mode'], DialogCopy> = {
	add: {
		icon: 'note_add',
		title: 'Add File',
		dropTitle: 'Drag & drop a file here',
		submitLabel: 'Add File',
	},
	update: {
		icon: 'upload_file',
		title: 'Update File',
		dropTitle: 'Drag & drop a replacement file here',
		submitLabel: 'Update',
	},
};

@Component({
	selector: 'osee-update-native-content-dialog',
	imports: [
		MatDialogTitle,
		MatDialogContent,
		MatDialogActions,
		MatButton,
		BytesPipe,
		DragAndDropUploadComponent,
		MatIcon,
		MatIconButton,
		MatTooltip,
	],
	providers: [BytesPipe],
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './update-native-content-dialog.component.html',
})
export class UpdateNativeContentDialogComponent {
	private readonly dialogRef =
		inject<
			MatDialogRef<UpdateNativeContentDialogComponent, File | undefined>
		>(MatDialogRef);
	protected readonly data =
		inject<UpdateNativeContentDialogData>(MAT_DIALOG_DATA);
	private readonly bytesPipe = inject(BytesPipe);
	private readonly snackBar = inject(MatSnackBar);

	protected readonly copy = COPY[this.data.mode];
	protected readonly attributeName =
		this.data.attributeName || 'Native Content';
	protected readonly currentFile =
		this.data.mode === 'update' ? this.data.file : null;

	// Local state: selected file
	protected readonly file = signal<File | null>(null);

	// Images preview before confirming. Each URL is revoked when the file
	// changes or the dialog closes.
	protected readonly previewUrl = toSignal(
		toObservable(this.file).pipe(
			switchMap((file) =>
				file && isSupportedImageFile(file)
					? createObjectUrl$(file)
					: of(null)
			)
		),
		{ initialValue: null }
	);

	// Receive files from the shared component, pick the first (single-file update)
	onFileSelected(files: File[]) {
		const total = files?.length ?? 0;
		const maxBytes = this.data?.maxFileSizeBytes ?? null;

		// Candidate is at most the first file.
		const candidate = total > 0 ? files[0] : null;

		// Validate size for the candidate.
		if (candidate && maxBytes != null && candidate.size > maxBytes) {
			const maxLabel = this.bytesPipe.transform(maxBytes, 0);

			this.snackBar.open(
				`Selected file exceeds ${maxLabel}.`,
				'Dismiss',
				{
					duration: 4000,
				}
			);

			// If rejected, ensure no file is set to prevent accidental updates.
			this.file.set(null);
		} else if (candidate) {
			this.file.set(candidate);
		}
	}

	removeFile() {
		this.file.set(null);
	}

	// Close the dialog returning the selected file (or undefined on cancel)
	submit() {
		this.dialogRef.close(this.file() ?? undefined);
	}

	cancel() {
		this.dialogRef.close(undefined);
	}
}
