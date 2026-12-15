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
import { vi } from 'vitest';
import { throwError } from 'rxjs';
import { UiService } from '@osee/shared/services';
import { NativeContentDownloadService } from './native-content-download.service';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import {
	NativeContentEditorComponent,
	NativeEditorAttributes,
	summarizeNativeChanges,
} from './native-content-editor.component';
import {
	BASEATTRIBUTETYPEIDENUM,
	ATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';

const buildAttrs = (name: string, ext?: string): NativeEditorAttributes => ({
	name: {
		id: '1',
		name: 'Name',
		value: name,
		typeId: BASEATTRIBUTETYPEIDENUM.NAME,
		gammaId: '-1',
		storeType: 'String',
	},
	nativeContent: {
		id: '2',
		name: 'Native Content',
		value: '',
		typeId: ATTRIBUTETYPEIDENUM.NATIVE_CONTENT,
		gammaId: '77',
		storeType: 'Input Stream',
	},
	extension:
		ext === undefined
			? undefined
			: {
					id: '3',
					name: 'Extension',
					value: ext,
					typeId: ATTRIBUTETYPEIDENUM.EXTENSION,
					gammaId: '-1',
					storeType: 'String',
				},
});

describe('NativeContentEditorComponent', () => {
	let fixture: ComponentFixture<NativeContentEditorComponent>;
	const el = () => fixture.nativeElement as HTMLElement;
	const setInputs = (inputs: Record<string, unknown>) => {
		Object.entries(inputs).forEach(([key, value]) =>
			fixture.componentRef.setInput(key, value)
		);
		fixture.detectChanges();
	};
	// By accessible name: aria-label for icon buttons, text otherwise.
	const button = (name: string) =>
		Array.from(el().querySelectorAll('button')).find((b) =>
			(b.getAttribute('aria-label') ?? b.textContent ?? '').includes(name)
		);

	beforeEach(async () => {
		await TestBed.configureTestingModule({
			imports: [NativeContentEditorComponent],
			providers: [provideHttpClient(), provideHttpClientTesting()],
		}).compileComponents();
		fixture = TestBed.createComponent(NativeContentEditorComponent);
		setInputs({
			nativeEditorAttributes: buildAttrs('test-file', 'txt'),
			branchId: '10',
			artifactId: '99',
		});
	});

	it('labels the control with the attribute name', () => {
		expect(el().querySelector('legend')?.textContent?.trim()).toBe(
			'Native Content'
		);
	});

	it('shows the full file name', () => {
		expect(el().textContent).toContain('test-file.txt');
	});

	it('falls back to a placeholder for unnamed files', () => {
		setInputs({ nativeEditorAttributes: buildAttrs('') });
		expect(el().textContent).toContain('Unnamed file');
	});

	it('prefers pending name and extension for display', () => {
		setInputs({ pendingName: 'renamed', pendingExtension: 'md' });
		expect(el().textContent).toContain('renamed.md');
	});

	it('shows no preview for file types without one', () => {
		expect(el().querySelector('osee-native-content-preview')).toBeNull();
	});

	it('shows a preview for images, using the stored revision', () => {
		setInputs({ nativeEditorAttributes: buildAttrs('logo', 'png') });
		expect(
			el().querySelector('osee-native-content-preview')
		).not.toBeNull();
	});

	it('shows a preview when a pending extension makes it an image', () => {
		setInputs({ pendingExtension: 'png' });
		expect(
			el().querySelector('osee-native-content-preview')
		).not.toBeNull();
	});

	describe('download', () => {
		it('is enabled with context and no unsaved changes', () => {
			expect(button('Download')?.disabled).toBe(false);
		});

		it('reports a failed download instead of failing silently', () => {
			vi.spyOn(
				TestBed.inject(NativeContentDownloadService),
				'downloadNativeContent'
			).mockReturnValue(throwError(() => new Error('offline')));
			const errorText = vi.spyOn(
				TestBed.inject(UiService),
				'ErrorText',
				'set'
			);

			button('Download')?.click();

			expect(errorText).toHaveBeenCalledWith(
				'Failed to download the file: offline'
			);
		});

		it('is disabled while changes are unsaved', () => {
			setInputs({ hasUnsavedChanges: true });
			expect(button('Download')?.disabled).toBe(true);
			expect(el().textContent).toContain('Unsaved changes');
		});

		it('is disabled without artifact context', () => {
			setInputs({ artifactId: '' });
			expect(button('Download')?.disabled).toBe(true);
		});
	});

	it('disables Update when not editable', () => {
		setInputs({ editable: false });
		expect(button('Update')?.disabled).toBe(true);
	});

	describe('auto-save status', () => {
		it('shows no status or recovery actions when idle', () => {
			expect(el().textContent).not.toContain('Saving');
			expect(button('Retry')).toBeUndefined();
			expect(button('Discard')).toBeUndefined();
		});

		it('shows saving and blocks another update or download meanwhile', () => {
			setInputs({ saveStatus: 'saving', hasUnsavedChanges: true });
			expect(el().textContent).toContain('Saving…');
			expect(el().textContent).not.toContain('Unsaved changes');
			expect(button('Update')?.disabled).toBe(true);
			expect(button('Download')?.disabled).toBe(true);
		});

		it('offers retry and discard after a failed save', () => {
			setInputs({ saveStatus: 'error', hasUnsavedChanges: true });
			expect(el().textContent).toContain('Save failed.');
			expect(button('Update')?.disabled).toBe(false);

			const retried = vi.fn();
			const discarded = vi.fn();
			fixture.componentInstance.retryRequested.subscribe(retried);
			fixture.componentInstance.discardRequested.subscribe(discarded);
			button('Retry')?.click();
			button('Discard')?.click();

			expect(retried).toHaveBeenCalledOnce();
			expect(discarded).toHaveBeenCalledOnce();
		});

		it('blocks update and retry while the artifact is conflicted', () => {
			setInputs({ conflicted: true });
			expect(button('Update')?.disabled).toBe(true);
			setInputs({ saveStatus: 'error', hasUnsavedChanges: true });
			expect(button('Retry')?.disabled).toBe(true);
			// Discarding is always allowed.
			expect(button('Discard')?.disabled).toBe(false);
		});

		it('reads as unsaved for parents that save later (no status)', () => {
			setInputs({ hasUnsavedChanges: true });
			expect(el().textContent).toContain('Unsaved changes');
			expect(button('Retry')).toBeUndefined();
		});
	});
});

describe('summarizeNativeChanges', () => {
	const attrs = buildAttrs('new-name', 'png');

	it('reports no changes for an empty list', () => {
		expect(summarizeNativeChanges([])).toEqual({
			name: null,
			extension: null,
			content: null,
			hasChanges: false,
		});
	});

	it('extracts name, extension and content from changes', () => {
		expect(
			summarizeNativeChanges([
				attrs.name,
				attrs.extension!,
				{ ...attrs.nativeContent, value: 'QUJD' },
			])
		).toEqual({
			name: 'new-name',
			extension: 'png',
			content: 'QUJD',
			hasChanges: true,
		});
	});

	it('leaves unchanged fields null', () => {
		const summary = summarizeNativeChanges([
			{ ...attrs.nativeContent, value: 'QUJD' },
		]);
		expect(summary.name).toBeNull();
		expect(summary.extension).toBeNull();
		expect(summary.hasChanges).toBe(true);
	});
});
