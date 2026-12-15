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
export type Size = { width: number; height: number };

/** Discrete levels the zoom buttons and keys step through. */
export const ZOOM_STEPS: readonly number[] = [
	0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8,
];
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

// Tolerance so a scale that is "on" a step does not re-select that step.
const EPSILON = 1e-3;

/** Largest scale that shows the whole image without upscaling past 100%. */
export function computeFitScale(natural: Size, viewport: Size): number {
	if (
		natural.width <= 0 ||
		natural.height <= 0 ||
		viewport.width <= 0 ||
		viewport.height <= 0
	) {
		return 1;
	}
	return Math.min(
		1,
		viewport.width / natural.width,
		viewport.height / natural.height
	);
}

/** Lower bound, lowered further when fitting a very large image needs it. */
export function getMinZoom(fitScale: number): number {
	return Math.min(MIN_ZOOM, fitScale);
}

export function clampZoom(scale: number, minZoom: number): number {
	return Math.min(MAX_ZOOM, Math.max(minZoom, scale));
}

/** Next step above (`1`) or below (`-1`) the current scale, clamped. */
export function stepZoom(
	current: number,
	direction: 1 | -1,
	minZoom: number
): number {
	const next =
		direction > 0
			? ZOOM_STEPS.find((step) => step > current + EPSILON)
			: [...ZOOM_STEPS]
					.reverse()
					.find((step) => step < current - EPSILON);
	return clampZoom(next ?? (direction > 0 ? MAX_ZOOM : minZoom), minZoom);
}

/** Smooth zoom for wheel and pinch input, proportional to the scroll delta. */
export function wheelZoom(
	current: number,
	deltaY: number,
	minZoom: number
): number {
	return clampZoom(current * Math.exp(-deltaY * 0.002), minZoom);
}

// Firefox can report wheel deltas in lines or pages instead of pixels.
const PIXELS_PER_LINE = 16;
const PIXELS_PER_PAGE = 800;

/** Converts a wheel `deltaY` to pixels for any `WheelEvent.deltaMode`. */
export function normalizeWheelDelta(deltaY: number, deltaMode: number): number {
	if (deltaMode === 1) return deltaY * PIXELS_PER_LINE;
	if (deltaMode === 2) return deltaY * PIXELS_PER_PAGE;
	return deltaY;
}

/**
 * Slider positions span 0–SLIDER_MAX. The slider runs continuous (step 0), so
 * the native input steps by 1; 1000 positions keep each step under 0.5% zoom.
 */
export const SLIDER_MAX = 1000;

// The slider is logarithmic so equal drags give equal zoom ratios
// (10%→20% feels like 200%→400%), matching how zoom is perceived.
export function zoomToSliderPosition(scale: number, minZoom: number): number {
	const position =
		(SLIDER_MAX * Math.log(clampZoom(scale, minZoom) / minZoom)) /
		Math.log(MAX_ZOOM / minZoom);
	// Whole positions match the native input's step of 1.
	return Math.round(position);
}

export function sliderPositionToZoom(
	position: number,
	minZoom: number
): number {
	const ratio = Math.min(SLIDER_MAX, Math.max(0, position)) / SLIDER_MAX;
	return clampZoom(minZoom * Math.pow(MAX_ZOOM / minZoom, ratio), minZoom);
}

export function isSameScale(a: number, b: number): boolean {
	return Math.abs(a - b) < EPSILON;
}
