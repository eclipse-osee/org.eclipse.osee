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
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MockInstance, vi } from 'vitest';
import { NativeContentPreviewComponent } from './native-content-preview.component';
import { nativeContentUrl } from '../native-content-download.service';
import { MatDialog } from '@angular/material/dialog';
import {
	NativeImageViewerDialogComponent,
	NativeImageViewerDialogData,
} from './native-image-viewer-dialog.component';

// 1x1 transparent PNG
const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

describe('NativeContentPreviewComponent', () => {
	let fixture: ComponentFixture<NativeContentPreviewComponent>;
	let http: HttpTestingController;
	let revokeObjectUrl: MockInstance<typeof URL.revokeObjectURL>;
	const url = nativeContentUrl('10', '99');

	// Not whenStable(): it waits for the in-flight httpResource request that
	// the tests have yet to flush. Run effects, let the response land, re-render.
	const settle = async () => {
		fixture.detectChanges();
		TestBed.tick();
		await new Promise((resolve) => setTimeout(resolve));
		fixture.detectChanges();
	};
	const setInputs = (inputs: Record<string, unknown>) =>
		Object.entries(inputs).forEach(([key, value]) =>
			fixture.componentRef.setInput(key, value)
		);
	const el = () => fixture.nativeElement as HTMLElement;

	beforeEach(() => {
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
		revokeObjectUrl = vi
			.spyOn(URL, 'revokeObjectURL')
			.mockReturnValue(undefined);
		TestBed.configureTestingModule({
			imports: [NativeContentPreviewComponent],
			providers: [provideHttpClient(), provideHttpClientTesting()],
		});
		http = TestBed.inject(HttpTestingController);
		fixture = TestBed.createComponent(NativeContentPreviewComponent);
		setInputs({
			branchId: '10',
			artifactId: '99',
			extension: 'png',
			fileName: 'logo.png',
			revision: '1',
		});
	});

	afterEach(() => {
		http.verify();
		vi.restoreAllMocks();
	});

	it('fetches stored content and renders it as an image', async () => {
		await settle();
		http.expectOne(url).flush(
			new Blob(['x'.repeat(2048)], { type: 'application/octet-stream' })
		);
		await settle();

		const img = el().querySelector('img');
		expect(img?.getAttribute('src')).toBe('blob:mock-url');
		expect(img?.getAttribute('alt')).toBe('logo.png preview');
		expect(el().textContent).toContain('2.0 KB');
		// The blob handed to the image is re-typed from the extension.
		const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
		expect(blob.type).toBe('image/png');
	});

	it('shows a loading indicator while the request is in flight', async () => {
		await settle();
		const status = el().querySelector('[role="status"]');
		expect(status?.getAttribute('aria-label')).toBe('Loading preview');
		http.expectOne(url).flush(new Blob(['x']));
	});

	it('does not request content for file types without a preview', async () => {
		setInputs({ extension: 'txt' });
		await settle();
		http.expectNone(url);
		expect(el().querySelector('img')).toBeNull();
	});

	it('does not request content without artifact context', async () => {
		setInputs({ artifactId: '' });
		await settle();
		http.expectNone(url);
	});

	it('previews pending content over the stored content', async () => {
		await settle();
		const stored = http.expectOne(url);
		setInputs({ pendingContent: PNG_BASE64 });
		await settle();

		// The pending upload is shown at once, even before stored content arrives.
		expect(el().querySelector('img')?.getAttribute('src')).toBe(
			'blob:mock-url'
		);
		const lastBlob = () =>
			vi.mocked(URL.createObjectURL).mock.lastCall?.[0] as Blob;
		expect(lastBlob().size).toBe(atob(PNG_BASE64).length);

		stored.flush(new Blob(['stored']));
		await settle();
		expect(lastBlob().size).toBe(atob(PNG_BASE64).length);
	});

	it('keeps the saved upload on screen while the new revision loads', async () => {
		await settle();
		http.expectOne(url).flush(new Blob(['old']));
		await settle();
		setInputs({ pendingContent: PNG_BASE64 });
		await settle();
		const createObjectUrl = vi.mocked(URL.createObjectURL);
		const urlsBeforeSave = createObjectUrl.mock.calls.length;

		// A save lands: the pending upload clears as the new revision arrives.
		setInputs({ pendingContent: null, revision: '2' });
		await settle();
		const reload = http.expectOne(url);

		// No skeleton and no re-decode: the same image stays up.
		expect(el().querySelector('[role="status"]')).toBeNull();
		expect(el().querySelector('img')).not.toBeNull();
		expect(createObjectUrl.mock.calls.length).toBe(urlsBeforeSave);

		// The refetched file then replaces it once.
		reload.flush(new Blob(['new']));
		await settle();
		expect(createObjectUrl.mock.calls.length).toBe(urlsBeforeSave + 1);
		expect(el().querySelector('[role="status"]')).toBeNull();
	});

	it('returns to the stored file when a pending upload is discarded', async () => {
		await settle();
		http.expectOne(url).flush(new Blob(['stored-bytes']));
		await settle();
		setInputs({ pendingContent: PNG_BASE64 });
		await settle();

		// Discard: the pending upload clears and the revision is unchanged.
		setInputs({ pendingContent: null });
		await settle();

		const shown = vi.mocked(URL.createObjectURL).mock.lastCall?.[0] as Blob;
		expect(shown.size).toBe('stored-bytes'.length);
		http.expectNone(url);
	});

	it('still shows the skeleton on the first load of another artifact', async () => {
		await settle();
		http.expectOne(url).flush(new Blob(['a']));
		await settle();

		setInputs({ artifactId: '100' });
		await settle();
		expect(el().querySelector('[role="status"]')).not.toBeNull();
		http.expectOne(nativeContentUrl('10', '100')).flush(new Blob(['b']));
	});

	it('does not cancel or repeat the stored request when pending changes', async () => {
		await settle();
		const stored = http.expectOne(url);

		setInputs({ pendingContent: PNG_BASE64 });
		await settle();
		setInputs({ pendingContent: null });
		await settle();

		// A cancelled request would be the server's "Problem writing the data".
		expect(stored.cancelled).toBe(false);
		stored.flush(new Blob(['stored']));
		await settle();
		http.expectNone(url);
	});

	it('refetches when the revision changes', async () => {
		await settle();
		http.expectOne(url).flush(new Blob(['a']));
		await settle();

		setInputs({ revision: '2' });
		await settle();
		http.expectOne(url).flush(new Blob(['b']));
	});

	it('shows an error with a working retry when the request fails', async () => {
		await settle();
		// Blob requests take a Blob body even for errors.
		http.expectOne(url).flush(new Blob(['boom']), {
			status: 500,
			statusText: 'Server Error',
		});
		await settle();

		expect(el().textContent).toContain('Preview unavailable.');
		const retry = el().querySelector<HTMLButtonElement>(
			'button[aria-label="Retry Preview"]'
		);
		expect(retry).not.toBeNull();
		retry?.click();
		await settle();
		http.expectOne(url).flush(new Blob(['ok']));
	});

	it('shows a message for empty content', async () => {
		await settle();
		http.expectOne(url).flush(new Blob([]));
		await settle();

		expect(el().textContent).toContain('No content to preview.');
		expect(el().querySelector('img')).toBeNull();
	});

	it('shows an error when the image cannot be decoded', async () => {
		await settle();
		http.expectOne(url).flush(new Blob(['not an image']));
		await settle();

		el().querySelector('img')?.dispatchEvent(new Event('error'));
		await settle();
		expect(el().textContent).toContain('Preview unavailable.');
	});

	it('opens the full-size viewer with the shown blob on click', async () => {
		await settle();
		http.expectOne(url).flush(new Blob(['x']));
		await settle();

		// The return value is unused; stubbing avoids rendering a real overlay.
		const open = vi
			.spyOn(TestBed.inject(MatDialog), 'open')
			.mockReturnValue(undefined as never);
		el()
			.querySelector<HTMLButtonElement>(
				'button[aria-label="Open Image Viewer"]'
			)
			?.click();

		expect(open).toHaveBeenCalledOnce();
		const [component, config] = open.mock.calls[0];
		expect(component).toBe(NativeImageViewerDialogComponent);
		const data = config?.data as NativeImageViewerDialogData;
		expect(data.fileName).toBe('logo.png');
		expect(data.blob.type).toBe('image/png');
		expect(config?.backdropClass).toBe('tw-backdrop-blur-sm');
	});

	it('revokes the object URL when destroyed', async () => {
		await settle();
		http.expectOne(url).flush(new Blob(['x']));
		await settle();

		fixture.destroy();
		expect(revokeObjectUrl).toHaveBeenCalledWith('blob:mock-url');
	});
});
