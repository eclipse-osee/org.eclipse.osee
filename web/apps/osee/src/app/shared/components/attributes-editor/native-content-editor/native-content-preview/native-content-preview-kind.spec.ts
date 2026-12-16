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
	getNativeFileIcon,
	getNativePreviewKind,
} from './native-content-preview-kind';

describe('native content preview kind', () => {
	it.each(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg'])(
		'treats .%s as an image',
		(ext) => {
			expect(getNativePreviewKind(ext)).toBe('image');
		}
	);

	it('matches extensions case-insensitively', () => {
		expect(getNativePreviewKind('PNG')).toBe('image');
	});

	it.each(['txt', 'docx', 'pdf', '', null, undefined])(
		'has no preview for %s',
		(ext) => {
			expect(getNativePreviewKind(ext)).toBeNull();
		}
	);

	it('maps kinds to icons with a generic fallback', () => {
		expect(getNativeFileIcon('image')).toBe('image');
		expect(getNativeFileIcon(null)).toBe('description');
	});
});
