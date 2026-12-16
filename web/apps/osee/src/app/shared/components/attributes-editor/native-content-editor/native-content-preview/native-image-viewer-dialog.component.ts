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
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	ElementRef,
	inject,
	Injector,
	signal,
	viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
	MAT_DIALOG_DATA,
	MatDialogClose,
	MatDialogConfig,
	MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { fromEvent } from 'rxjs';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatSlider, MatSliderThumb } from '@angular/material/slider';
import { MatTooltip } from '@angular/material/tooltip';
import { BytesPipe, createObjectUrl$ } from '@osee/shared/utils';
import {
	MAX_ZOOM,
	SLIDER_MAX,
	Size,
	clampZoom,
	computeFitScale,
	getMinZoom,
	isSameScale,
	normalizeWheelDelta,
	sliderPositionToZoom,
	stepZoom,
	wheelZoom,
	zoomToSliderPosition,
} from './image-zoom';

export type NativeImageViewerDialogData = {
	blob: Blob;
	fileName: string;
};

/** Near-fullscreen lightbox over a blurred backdrop. */
export const NATIVE_IMAGE_VIEWER_DIALOG_CONFIG: MatDialogConfig = {
	width: '95vw',
	maxWidth: '95vw',
	height: '95vh',
	maxHeight: '95vh',
	backdropClass: 'tw-backdrop-blur-sm',
	// Focus the image area so zoom keys and arrow-key panning work at once.
	autoFocus: '[role="region"]',
};

/** `'fit'` follows the viewport as it resizes; a number is a fixed scale. */
type ZoomMode = 'fit' | number;

type ClientPoint = { clientX: number; clientY: number };

type PanStart = ClientPoint & { scrollLeft: number; scrollTop: number };

@Component({
	selector: 'osee-native-image-viewer-dialog',
	imports: [
		MatDialogTitle,
		MatDialogClose,
		MatButton,
		MatIcon,
		MatIconButton,
		MatMenu,
		MatMenuItem,
		MatMenuTrigger,
		MatSlider,
		MatSliderThumb,
		MatTooltip,
		BytesPipe,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './native-image-viewer-dialog.component.html',
})
export class NativeImageViewerDialogComponent {
	protected readonly data =
		inject<NativeImageViewerDialogData>(MAT_DIALOG_DATA);
	private readonly injector = inject(Injector);
	private readonly destroyRef = inject(DestroyRef);

	private readonly viewport =
		viewChild.required<ElementRef<HTMLElement>>('viewport');
	private readonly image = viewChild<ElementRef<HTMLImageElement>>('image');

	protected readonly menuZoomLevels = [0.5, 1, 2, 4] as const;

	// Sources
	// Owns its object URL so the image survives the opener being destroyed.
	protected readonly objectUrl = toSignal(createObjectUrl$(this.data.blob), {
		initialValue: null,
	});
	protected readonly naturalSize = signal<Size | null>(null);
	private readonly viewportSize = signal<Size>({ width: 0, height: 0 });
	protected readonly mode = signal<ZoomMode>('fit');
	private readonly panStart = signal<PanStart | null>(null);

	// Derived
	private readonly fitScale = computed(() => {
		const natural = this.naturalSize();
		return natural ? computeFitScale(natural, this.viewportSize()) : 1;
	});
	protected readonly minZoom = computed(() => getMinZoom(this.fitScale()));
	// A fixed zoom is re-clamped because a viewport resize can raise the minimum.
	protected readonly scale = computed(() => {
		const mode = this.mode();
		return mode === 'fit'
			? this.fitScale()
			: clampZoom(mode, this.minZoom());
	});
	protected readonly sliderMax = SLIDER_MAX;
	protected readonly sliderPosition = computed(() =>
		zoomToSliderPosition(this.scale(), this.minZoom())
	);
	/** Material sets the thumb's aria-valuetext from this, so it reads as zoom. */
	protected readonly formatSliderValue = (position: number): string =>
		`${Math.round(sliderPositionToZoom(position, this.minZoom()) * 100)}%`;
	protected readonly zoomPercent = computed(
		() => `${Math.round(this.scale() * 100)}%`
	);
	protected readonly isFit = computed(() => this.mode() === 'fit');
	protected readonly canZoomIn = computed(
		() => !isSameScale(this.scale(), MAX_ZOOM)
	);
	protected readonly canZoomOut = computed(
		() => !isSameScale(this.scale(), this.minZoom())
	);
	protected readonly renderedSize = computed<Size | null>(() => {
		const natural = this.naturalSize();
		const scale = this.scale();
		return natural
			? {
					width: Math.round(natural.width * scale),
					height: Math.round(natural.height * scale),
				}
			: null;
	});
	protected readonly canPan = computed(() => {
		const rendered = this.renderedSize();
		const viewport = this.viewportSize();
		return (
			!!rendered &&
			(rendered.width > viewport.width ||
				rendered.height > viewport.height)
		);
	});
	protected readonly isPanning = computed(() => this.panStart() !== null);
	/** Double-click target: fitted and shrunk, so 100% would show more detail. */
	protected readonly canExpandToActual = computed(
		() => this.isFit() && !isSameScale(this.fitScale(), 1)
	);

	// ResizeObserver is a non-Angular API, so it is wired after first render.
	private readonly observeViewport = afterNextRender(() => {
		const observer = new ResizeObserver(([entry]) =>
			this.viewportSize.set({
				width: entry.contentRect.width,
				height: entry.contentRect.height,
			})
		);
		observer.observe(this.viewport().nativeElement);
		this.destroyRef.onDestroy(() => observer.disconnect());
	});

	// Keys bubbling from anywhere in the viewer. Not dialogRef.keydownEvents():
	// the CDK sends overlay keydowns only to the topmost overlay with listeners,
	// which is any attached tooltip, so shortcuts would stop while one shows.
	private readonly keyboardShortcuts = fromEvent<KeyboardEvent>(
		inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
		'keydown'
	)
		.pipe(takeUntilDestroyed())
		.subscribe((event) => this.onKeydown(event));

	protected onImageLoad(event: Event): void {
		const image = event.target as HTMLImageElement;
		this.naturalSize.set({
			width: image.naturalWidth,
			height: image.naturalHeight,
		});
	}

	protected zoomIn(anchor?: ClientPoint): void {
		this.setZoom(stepZoom(this.scale(), 1, this.minZoom()), anchor);
	}

	protected zoomOut(anchor?: ClientPoint): void {
		this.setZoom(stepZoom(this.scale(), -1, this.minZoom()), anchor);
	}

	protected fitToScreen(): void {
		this.mode.set('fit');
	}

	protected setZoom(scale: number, anchor?: ClientPoint): void {
		const point = anchor ?? this.viewportCenter();
		const before = this.image()?.nativeElement.getBoundingClientRect();
		this.mode.set(clampZoom(scale, this.minZoom()));
		if (before && before.width > 0 && before.height > 0) {
			this.keepPointUnderCursor(point, {
				x: (point.clientX - before.left) / before.width,
				y: (point.clientY - before.top) / before.height,
			});
		}
	}

	// The wheel (and trackpad pinch, which reports as ctrl+wheel) zooms at the
	// cursor. preventDefault also stops the browser zooming the whole page.
	protected onWheel(event: WheelEvent): void {
		if (!event.deltaY) return;
		event.preventDefault();
		const deltaY = normalizeWheelDelta(event.deltaY, event.deltaMode);
		this.setZoom(wheelZoom(this.scale(), deltaY, this.minZoom()), event);
	}

	protected onSliderInput(position: number): void {
		this.setZoom(sliderPositionToZoom(position, this.minZoom()));
	}

	protected onDoubleClick(event: MouseEvent): void {
		if (this.canExpandToActual()) {
			this.setZoom(1, event);
		} else {
			this.fitToScreen();
		}
	}

	protected onPointerDown(event: PointerEvent): void {
		if (event.button !== 0 || !this.canPan()) return;
		const viewport = this.viewport().nativeElement;
		viewport.setPointerCapture(event.pointerId);
		this.panStart.set({
			clientX: event.clientX,
			clientY: event.clientY,
			scrollLeft: viewport.scrollLeft,
			scrollTop: viewport.scrollTop,
		});
	}

	protected onPointerMove(event: PointerEvent): void {
		const start = this.panStart();
		if (!start) return;
		const viewport = this.viewport().nativeElement;
		viewport.scrollLeft =
			start.scrollLeft - (event.clientX - start.clientX);
		viewport.scrollTop = start.scrollTop - (event.clientY - start.clientY);
	}

	protected onPointerUp(): void {
		this.panStart.set(null);
	}

	private onKeydown(event: KeyboardEvent): void {
		// Leave browser zoom (Ctrl/Cmd + key) alone.
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const actions: Record<string, () => void> = {
			'+': () => this.zoomIn(),
			'=': () => this.zoomIn(),
			'-': () => this.zoomOut(),
			_: () => this.zoomOut(),
			'0': () => this.fitToScreen(),
			'1': () => this.setZoom(1),
		};
		const action = actions[event.key];
		if (!action) return;
		event.preventDefault();
		action();
	}

	private viewportCenter(): ClientPoint {
		const rect = this.viewport().nativeElement.getBoundingClientRect();
		return {
			clientX: rect.left + rect.width / 2,
			clientY: rect.top + rect.height / 2,
		};
	}

	/** After re-render, scrolls so the same image point is back under `point`. */
	private keepPointUnderCursor(
		point: ClientPoint,
		fraction: { x: number; y: number }
	): void {
		afterNextRender(
			{
				write: () => {
					const image = this.image()?.nativeElement;
					if (!image) return;
					const after = image.getBoundingClientRect();
					const viewport = this.viewport().nativeElement;
					viewport.scrollLeft +=
						after.left + fraction.x * after.width - point.clientX;
					viewport.scrollTop +=
						after.top + fraction.y * after.height - point.clientY;
				},
			},
			{ injector: this.injector }
		);
	}
}
