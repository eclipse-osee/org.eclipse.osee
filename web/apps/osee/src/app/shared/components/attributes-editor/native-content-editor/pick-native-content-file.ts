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
import { MatDialog } from '@angular/material/dialog';
import { Observable, filter, switchMap, take } from 'rxjs';
import {
	UpdateNativeContentDialogComponent,
	UpdateNativeContentDialogData,
} from '@osee/shared/dialogs';
import { MAX_FILE_SIZE_BYTES } from '@osee/shared/types';
import { readFileAsBase64 } from '@osee/shared/utils';
import { attribute } from '@osee/attributes/types';
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';

export type PickedNativeContentFile = { file: File; binaryContent: string };

/**
 * The Extension change implied by a new file: update the existing attribute if
 * the extension differs, add one if missing and the file has an extension, or
 * `null` when nothing changes.
 */
export function getExtensionChange(
	existing: attribute<string, ATTRIBUTETYPEID> | undefined,
	incomingExtension: string
): attribute<string, ATTRIBUTETYPEID> | null {
	if (existing) {
		return existing.value === incomingExtension
			? null
			: { ...existing, value: incomingExtension };
	}
	return incomingExtension
		? {
				// The -1 sentinels mark a new attribute for the transaction layer.
				id: '-1',
				name: 'Extension',
				value: incomingExtension,
				typeId: ATTRIBUTETYPEIDENUM.EXTENSION,
				gammaId: '-1',
				storeType: 'String',
			}
		: null;
}

/** Adding a first file, or replacing the current one. */
export type NativeContentFileRequest =
	| { mode: 'add'; attributeName?: string }
	| { mode: 'update'; currentFileName: string; attributeName?: string };

/**
 * Opens the file dialog (worded for adding or replacing) and emits the chosen
 * file with its base64 content once, or completes without emitting on Cancel.
 */
export function pickNativeContentFile(
	dialog: MatDialog,
	request: NativeContentFileRequest
): Observable<PickedNativeContentFile> {
	const shared = {
		attributeName: request.attributeName,
		maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
	};
	const data: UpdateNativeContentDialogData =
		request.mode === 'add'
			? { ...shared, mode: 'add' }
			: {
					...shared,
					mode: 'update',
					file: { fileName: request.currentFileName || 'unnamed' },
				};
	return dialog
		.open(UpdateNativeContentDialogComponent, { data })
		.afterClosed()
		.pipe(
			take(1),
			filter((file): file is File => !!file),
			switchMap((file) => readFileAsBase64(file))
		);
}
