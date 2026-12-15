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
import { SUPPORTED_IMAGE_EXTENSIONS } from '@osee/shared/types/constants';

/** Kinds of native content that can be previewed inline. Add new kinds here. */
export type NativePreviewKind = 'image';

type NativePreviewKindDefinition = {
	extensions: readonly string[];
	icon: string;
};

const PREVIEW_KINDS: Record<NativePreviewKind, NativePreviewKindDefinition> = {
	image: { extensions: SUPPORTED_IMAGE_EXTENSIONS, icon: 'image' },
};

const KIND_BY_EXTENSION = new Map<string, NativePreviewKind>(
	(
		Object.entries(PREVIEW_KINDS) as [
			NativePreviewKind,
			NativePreviewKindDefinition,
		][]
	).flatMap(([kind, { extensions }]) =>
		extensions.map((ext) => [ext, kind] as const)
	)
);

/** Preview kind for a file extension (case-insensitive), or null if none. */
export function getNativePreviewKind(
	extension: string | null | undefined
): NativePreviewKind | null {
	return KIND_BY_EXTENSION.get((extension ?? '').toLowerCase()) ?? null;
}

/** Material icon representing the file's kind. */
export function getNativeFileIcon(kind: NativePreviewKind | null): string {
	return kind ? PREVIEW_KINDS[kind].icon : 'description';
}
