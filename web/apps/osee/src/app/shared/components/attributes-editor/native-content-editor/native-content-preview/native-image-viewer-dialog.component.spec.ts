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
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MockInstance, vi } from 'vitest';
import {
	NATIVE_IMAGE_VIEWER_DIALOG_CONFIG,
	NativeImageViewerDialogComponent,
	NativeImageViewerDialogData,
} from './native-image-viewer-dialog.component';
import { SLIDER_MAX } from './image-zoom';

const VIEWPORT = { width: 500, height: 500 };

let resizeViewport: (size: { width: number; height: number }) => void = () => {
	throw new Error('Viewport is not observed yet.');
};

/** Reports a 500x500 viewport when observed; `resizeViewport` reports more. */
class FixedSizeResizeObserver {
	constructor(private readonly callback: ResizeObserverCallback) {}
	observe(): void {
		resizeViewport = (size) =>
			this.callback(
				[{ contentRect: size } as ResizeObserverEntry],
				this as unknown as ResizeObserver
			);
		resizeViewport(VIEWPORT);
	}
	disconnect(): void {
		// Nothing to release.
	}
}

describe('NativeImageViewerDialogComponent', () => {
	let fixture: ComponentFixture<NativeImageViewerDialogComponent>;
	let revokeObjectUrl: MockInstance<typeof URL.revokeObjectURL>;
	const data: NativeImageViewerDialogData = {
		blob: new Blob(['x'.repeat(2048)], { type: 'image/png' }),
		fileName: 'logo.png',
	};

	const el = () => fixture.nativeElement as HTMLElement;
	const img = () => el().querySelector('img')!;
	const viewport = () => el().querySelector<HTMLElement>('[role="region"]')!;
	const button = (label: string) =>
		el().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
	const zoomLevelButton = () =>
		el().querySelector<HTMLButtonElement>(
			'button[aria-label^="Zoom Level"]'
		)!;
	const zoomText = () => zoomLevelButton().textContent?.trim() ?? '';
	const settle = async () => {
		fixture.detectChanges();
		await fixture.whenStable();
		fixture.detectChanges();
	};
	const press = async (key: string, init: KeyboardEventInit = {}) => {
		// Dispatched from inside the viewer, where focus is; it bubbles to the host.
		viewport().dispatchEvent(
			new KeyboardEvent('keydown', { key, bubbles: true, ...init })
		);
		await settle();
	};
	/** Simulates the browser decoding an image of the given natural size. */
	const loadImage = async (width: number, height: number) => {
		Object.defineProperty(img(), 'naturalWidth', { value: width });
		Object.defineProperty(img(), 'naturalHeight', { value: height });
		img().dispatchEvent(new Event('load'));
		await settle();
	};

	beforeEach(async () => {
		vi.stubGlobal('ResizeObserver', FixedSizeResizeObserver);
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:viewer-url');
		revokeObjectUrl = vi
			.spyOn(URL, 'revokeObjectURL')
			.mockReturnValue(undefined);
		TestBed.configureTestingModule({
			imports: [NativeImageViewerDialogComponent],
			providers: [
				{ provide: MAT_DIALOG_DATA, useValue: data },
				{
					provide: MatDialogRef,
					useValue: {
						close: vi.fn(),
					},
				},
			],
		});
		fixture = TestBed.createComponent(NativeImageViewerDialogComponent);
		await settle();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('shows the image, file name, dimensions and size', async () => {
		await loadImage(2000, 1000);
		expect(img().getAttribute('src')).toBe('blob:viewer-url');
		expect(img().getAttribute('alt')).toBe('logo.png');
		expect(el().textContent).toContain('logo.png');
		expect(el().textContent).toContain('2000 × 1000');
		expect(el().textContent).toContain('2.0 KB');
	});

	it('hides the image until its size is known', () => {
		expect(img().className).toContain('tw-invisible');
	});

	it('names the zoom level button with its visible percentage', async () => {
		await loadImage(2000, 1000);
		expect(zoomLevelButton().getAttribute('aria-label')).toBe(
			'Zoom Level 25%'
		);
	});

	it('re-clamps a fixed zoom when a resize raises the minimum', async () => {
		// Fit is 500 / 10000 = 5%, which is also the minimum zoom.
		await loadImage(10000, 5000);
		await press('-');
		expect(zoomText()).toContain('5%');
		expect(zoomLevelButton().getAttribute('aria-label')).toBe(
			'Zoom Level 5%'
		);

		// A larger viewport lifts the minimum back to 10%.
		resizeViewport({ width: 1000, height: 1000 });
		await settle();
		expect(zoomText()).toContain('10%');
		expect(img().style.width).toBe('1000px');
	});

	it('fits a large image to the viewport by default', async () => {
		await loadImage(2000, 1000);
		expect(zoomText()).toContain('25%');
		expect(img().style.width).toBe('500px');
		expect(img().style.height).toBe('250px');
		expect(button('Fit To Screen').getAttribute('aria-pressed')).toBe(
			'true'
		);
	});

	it('does not upscale a small image when fitting', async () => {
		await loadImage(100, 50);
		expect(zoomText()).toContain('100%');
		expect(img().style.width).toBe('100px');
	});

	it('steps zoom with the toolbar buttons', async () => {
		await loadImage(2000, 1000);
		button('Zoom In').click();
		await settle();
		expect(zoomText()).toContain('33%');
		expect(button('Fit To Screen').getAttribute('aria-pressed')).toBe(
			'false'
		);

		button('Zoom Out').click();
		await settle();
		button('Zoom Out').click();
		await settle();
		expect(zoomText()).toContain('10%');
		expect(button('Zoom Out').disabled).toBe(true);

		button('Fit To Screen').click();
		await settle();
		expect(zoomText()).toContain('25%');
	});

	it('disables zoom in at the maximum', async () => {
		await loadImage(2000, 1000);
		for (let i = 0; i < 20; i++) {
			await press('+');
		}
		expect(zoomText()).toContain('800%');
		expect(button('Zoom In').disabled).toBe(true);
	});

	it('supports keyboard shortcuts', async () => {
		await loadImage(2000, 1000);
		await press('1');
		expect(zoomText()).toContain('100%');
		expect(img().style.width).toBe('2000px');

		await press('-');
		expect(zoomText()).toContain('75%');

		await press('=');
		expect(zoomText()).toContain('100%');

		await press('0');
		expect(zoomText()).toContain('25%');
	});

	it('handles shortcuts from any focused control, e.g. a toolbar button', async () => {
		// Keys come from the viewer's own DOM, not the overlay keydown stream an
		// attached tooltip would take over.
		await loadImage(2000, 1000);
		button('Zoom In').dispatchEvent(
			new KeyboardEvent('keydown', { key: '1', bubbles: true })
		);
		await settle();
		expect(zoomText()).toContain('100%');
	});

	it('focuses the image area when opened', () => {
		const target = NATIVE_IMAGE_VIEWER_DIALOG_CONFIG.autoFocus as string;
		expect(el().querySelector(target)).toBe(viewport());
		expect(viewport().getAttribute('tabindex')).toBe('0');
	});

	it('leaves Ctrl/Cmd shortcuts to the browser', async () => {
		await loadImage(2000, 1000);
		await press('+', { ctrlKey: true });
		await press('+', { metaKey: true });
		expect(zoomText()).toContain('25%');
	});

	it('toggles between fit and actual size on double-click', async () => {
		await loadImage(2000, 1000);
		viewport().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		await settle();
		expect(zoomText()).toContain('100%');

		viewport().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		await settle();
		expect(zoomText()).toContain('25%');
	});

	const wheel = async (init: WheelEventInit) => {
		const event = new WheelEvent('wheel', {
			bubbles: true,
			cancelable: true,
			...init,
		});
		viewport().dispatchEvent(event);
		await settle();
		return event;
	};

	it('zooms in and out with the wheel and blocks page scroll/zoom', async () => {
		await loadImage(2000, 1000);
		const zoomIn = await wheel({ deltaY: -100 });
		expect(zoomIn.defaultPrevented).toBe(true);
		expect(zoomText()).toContain('31%');

		// 0.3054 × e^(-0.4) ≈ 0.205
		await wheel({ deltaY: 200 });
		expect(zoomText()).toContain('20%');
	});

	it('zooms on trackpad pinch (reported as Ctrl + wheel)', async () => {
		await loadImage(2000, 1000);
		await wheel({ deltaY: -100, ctrlKey: true });
		expect(zoomText()).toContain('31%');
	});

	it('normalizes line-based wheel deltas', async () => {
		await loadImage(2000, 1000);
		// 3 lines = 48px, so the same zoom as deltaY -48 in pixels.
		await wheel({ deltaY: -3, deltaMode: 1 });
		expect(zoomText()).toContain('28%');
	});

	it('ignores horizontal-only wheel input', async () => {
		await loadImage(2000, 1000);
		const event = await wheel({ deltaX: 100 });
		expect(event.defaultPrevented).toBe(false);
		expect(zoomText()).toContain('25%');
	});

	describe('slider', () => {
		const thumb = () =>
			el().querySelector<HTMLInputElement>('input[matSliderThumb]')!;
		const slideTo = async (position: number) => {
			thumb().value = String(position);
			thumb().dispatchEvent(new Event('input', { bubbles: true }));
			await settle();
		};

		it('zooms to the ends of the range', async () => {
			await loadImage(2000, 1000);
			await slideTo(SLIDER_MAX);
			expect(zoomText()).toContain('800%');
			await slideTo(0);
			expect(zoomText()).toContain('10%');
		});

		it('leaves fit mode when dragged', async () => {
			await loadImage(2000, 1000);
			await slideTo(SLIDER_MAX / 2);
			expect(button('Fit To Screen').getAttribute('aria-pressed')).toBe(
				'false'
			);
			// Midpoint of a 10%–800% log scale is sqrt(0.1 × 8) ≈ 89%.
			expect(zoomText()).toContain('89%');
		});

		it('announces the zoom percentage to assistive tech', async () => {
			await loadImage(2000, 1000);
			expect(thumb().getAttribute('aria-valuetext')).toBe('25%');
		});
	});

	it('shows a grab cursor only when the image overflows', async () => {
		await loadImage(2000, 1000);
		expect(viewport().className).not.toContain('tw-cursor-grab');
		await press('1');
		expect(viewport().className).toContain('tw-cursor-grab');
	});

	it('revokes its own object URL when closed', () => {
		fixture.destroy();
		expect(revokeObjectUrl).toHaveBeenCalledWith('blob:viewer-url');
	});
});
