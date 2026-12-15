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
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
	UpdateNativeContentDialogComponent,
	UpdateNativeContentDialogData,
} from './update-native-content-dialog.component';
import { MAX_FILE_SIZE_BYTES } from '@osee/shared/types';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MockInstance, vi } from 'vitest';

describe('UpdateNativeContentDialogComponent', () => {
	let fixture: ComponentFixture<UpdateNativeContentDialogComponent>;
	let revokeObjectUrl: MockInstance<typeof URL.revokeObjectURL>;
	const close = vi.fn();
	const data: UpdateNativeContentDialogData = {
		mode: 'update',
		file: {
			fileName: 'Name',
			sizeBytes: 123,
		},
		maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
	};

	const el = () => fixture.nativeElement as HTMLElement;
	const button = (text: string) =>
		Array.from(el().querySelectorAll('button')).find(
			(b) => b.textContent?.trim() === text
		);
	/** Selects a file the same way the drag-and-drop child reports it. */
	const select = (file: File) => {
		fixture.debugElement
			.query((d) => d.name === 'osee-drag-and-drop-upload')
			.triggerEventHandler('filesSelected', [file]);
		fixture.detectChanges();
	};
	const png = new File(['png-bytes'], 'diagram.png', { type: 'image/png' });
	const txt = new File(['text'], 'notes.txt', { type: 'text/plain' });

	beforeEach(async () => {
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:dialog-url');
		revokeObjectUrl = vi
			.spyOn(URL, 'revokeObjectURL')
			.mockReturnValue(undefined);
		close.mockReset();
		await TestBed.configureTestingModule({
			imports: [UpdateNativeContentDialogComponent],
			providers: [
				{ provide: MatDialogRef, useValue: { close } },
				{
					provide: MAT_DIALOG_DATA,
					useValue: data,
				},
			],
		}).compileComponents();
		fixture = TestBed.createComponent(UpdateNativeContentDialogComponent);
		fixture.detectChanges();
	});

	afterEach(() => vi.restoreAllMocks());

	it('shows the current file and disables Update until a file is chosen', () => {
		expect(el().textContent).toContain('Current file:');
		expect(el().textContent).toContain('Name');
		expect(button('Update')?.disabled).toBe(true);
	});

	it('previews a selected image', () => {
		select(png);
		const img = el().querySelector('img');
		expect(img?.getAttribute('src')).toBe('blob:dialog-url');
		expect(img?.getAttribute('alt')).toBe('diagram.png preview');
		expect(el().textContent).toContain('diagram.png');
		expect(button('Update')?.disabled).toBe(false);
	});

	it('shows a file icon instead of a preview for non-images', () => {
		select(txt);
		expect(el().querySelector('img')).toBeNull();
		expect(el().textContent).toContain('notes.txt');
		expect(URL.createObjectURL).not.toHaveBeenCalled();
	});

	it('revokes the preview when the file is removed', () => {
		select(png);
		el()
			.querySelector<HTMLButtonElement>(
				'button[aria-label="Remove File"]'
			)!
			.click();
		fixture.detectChanges();

		expect(revokeObjectUrl).toHaveBeenCalledWith('blob:dialog-url');
		expect(el().querySelector('img')).toBeNull();
		expect(el().querySelector('osee-drag-and-drop-upload')).not.toBeNull();
	});

	it('revokes the preview when the dialog closes', () => {
		select(png);
		fixture.destroy();
		expect(revokeObjectUrl).toHaveBeenCalledWith('blob:dialog-url');
	});

	it('rejects files over the size limit', () => {
		const huge = new File(['x'], 'huge.png', { type: 'image/png' });
		Object.defineProperty(huge, 'size', { value: MAX_FILE_SIZE_BYTES + 1 });
		select(huge);
		expect(el().querySelector('img')).toBeNull();
		expect(button('Update')?.disabled).toBe(true);
	});

	it('returns the selected file on Update and nothing on Cancel', () => {
		select(png);
		button('Update')?.click();
		expect(close).toHaveBeenCalledWith(png);

		button('Cancel')?.click();
		expect(close).toHaveBeenLastCalledWith(undefined);
	});

	it('explains that a replacement renames the artifact', () => {
		expect(el().querySelector('h1')?.textContent).toContain('Update File');
		expect(el().textContent).toContain(
			"The artifact takes the new file's name and extension."
		);
		expect(el().textContent).toContain('Drag & drop a replacement file');
	});
});

describe('UpdateNativeContentDialogComponent (add mode)', () => {
	let fixture: ComponentFixture<UpdateNativeContentDialogComponent>;
	const close = vi.fn();
	const el = () => fixture.nativeElement as HTMLElement;
	const button = (text: string) =>
		Array.from(el().querySelectorAll('button')).find(
			(b) => b.textContent?.trim() === text
		);

	beforeEach(async () => {
		close.mockReset();
		await TestBed.configureTestingModule({
			imports: [UpdateNativeContentDialogComponent],
			providers: [
				{ provide: MatDialogRef, useValue: { close } },
				{
					provide: MAT_DIALOG_DATA,
					useValue: {
						mode: 'add',
						attributeName: 'Native Content',
						maxFileSizeBytes: 1024 * 1024,
					} satisfies UpdateNativeContentDialogData,
				},
			],
		}).compileComponents();
		fixture = TestBed.createComponent(UpdateNativeContentDialogComponent);
		fixture.detectChanges();
	});

	it('is worded for adding a first file, not replacing one', () => {
		const text = el().textContent ?? '';
		expect(el().querySelector('h1')?.textContent).toContain('Add File');
		expect(text).toContain(
			'Native Content stores a file on this artifact.'
		);
		expect(text).toContain('Drag & drop a file here');
		expect(text).not.toContain('Current file');
		expect(text).not.toContain('replace');
		expect(button('Update')).toBeUndefined();
		expect(button('Add File')?.disabled).toBe(true);
	});

	it('shows the size limit', () => {
		expect(el().textContent).toContain('Maximum size: 1 MB');
	});

	it('returns the chosen file from Add File', () => {
		const file = new File(['x'], 'plan.pdf', { type: 'application/pdf' });
		fixture.debugElement
			.query((d) => d.name === 'osee-drag-and-drop-upload')
			.triggerEventHandler('filesSelected', [file]);
		fixture.detectChanges();

		button('Add File')?.click();
		expect(close).toHaveBeenCalledWith(file);
	});
});
