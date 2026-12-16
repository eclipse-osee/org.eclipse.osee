/*********************************************************************
 * Copyright (c) 2025 Boeing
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
import { vi } from 'vitest';
import {
	createObjectUrl$,
	getFileExtension,
	getFileNameWithoutExtension,
	retypeBlob,
} from './fileUtils';

describe('file name parts', () => {
	it.each([
		['diagram.png', 'diagram', 'png'],
		['archive.tar.gz', 'archive.tar', 'gz'],
		['README', 'README', ''],
		['.gitignore', '.gitignore', ''],
		['notes.', 'notes', ''],
		['', '', ''],
	])('splits %s into %s + %s', (fileName, base, extension) => {
		expect(getFileNameWithoutExtension(fileName)).toBe(base);
		expect(getFileExtension(fileName)).toBe(extension);
	});
});

describe('retypeBlob', () => {
	it('assigns the MIME type inferred from the extension', async () => {
		const blob = new Blob(['<svg/>'], { type: 'application/octet-stream' });
		const typed = retypeBlob(blob, 'svg');
		expect(typed.type).toBe('image/svg+xml');
		expect(await typed.text()).toBe('<svg/>');
	});

	it('returns the same blob when the type already matches', () => {
		const blob = new Blob(['x'], { type: 'image/png' });
		expect(retypeBlob(blob, 'PNG')).toBe(blob);
	});
});

describe('createObjectUrl$', () => {
	it('emits an object URL and revokes it on unsubscribe', () => {
		const create = vi
			.spyOn(URL, 'createObjectURL')
			.mockReturnValue('blob:test');
		const revoke = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
		const blob = new Blob(['x']);
		const received: string[] = [];

		const subscription = createObjectUrl$(blob).subscribe((url) =>
			received.push(url)
		);
		expect(create).toHaveBeenCalledWith(blob);
		expect(received).toEqual(['blob:test']);
		expect(revoke).not.toHaveBeenCalled();

		subscription.unsubscribe();
		expect(revoke).toHaveBeenCalledWith('blob:test');
		vi.restoreAllMocks();
	});
});
