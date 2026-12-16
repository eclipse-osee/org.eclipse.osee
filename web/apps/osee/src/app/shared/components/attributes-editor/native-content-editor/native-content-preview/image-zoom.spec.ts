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
	MAX_ZOOM,
	SLIDER_MAX,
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

describe('image zoom', () => {
	describe('computeFitScale', () => {
		it('scales a large image down to the limiting dimension', () => {
			expect(
				computeFitScale(
					{ width: 2000, height: 1000 },
					{ width: 1000, height: 1000 }
				)
			).toBe(0.5);
			expect(
				computeFitScale(
					{ width: 1536, height: 1536 },
					{ width: 1600, height: 768 }
				)
			).toBe(0.5);
		});

		it('never upscales a small image', () => {
			expect(
				computeFitScale(
					{ width: 10, height: 10 },
					{ width: 1000, height: 1000 }
				)
			).toBe(1);
		});

		it('falls back to 1 for unknown sizes', () => {
			expect(
				computeFitScale(
					{ width: 0, height: 0 },
					{ width: 10, height: 10 }
				)
			).toBe(1);
			expect(
				computeFitScale(
					{ width: 10, height: 10 },
					{ width: 0, height: 0 }
				)
			).toBe(1);
		});
	});

	describe('stepZoom', () => {
		it('moves to the adjacent step', () => {
			expect(stepZoom(1, 1, 0.1)).toBe(1.25);
			expect(stepZoom(1, -1, 0.1)).toBe(0.75);
		});

		it('snaps from an off-step scale to the next step', () => {
			expect(stepZoom(0.42, 1, 0.1)).toBe(0.5);
			expect(stepZoom(0.42, -1, 0.1)).toBe(0.33);
		});

		it('clamps at the bounds', () => {
			expect(stepZoom(MAX_ZOOM, 1, 0.1)).toBe(MAX_ZOOM);
			expect(stepZoom(0.1, -1, 0.1)).toBe(0.1);
		});

		it('can step below the smallest preset down to a lower fit scale', () => {
			expect(stepZoom(0.1, -1, 0.05)).toBe(0.05);
		});
	});

	describe('wheelZoom', () => {
		it('zooms in on negative delta and out on positive delta', () => {
			expect(wheelZoom(1, -100, 0.1)).toBeGreaterThan(1);
			expect(wheelZoom(1, 100, 0.1)).toBeLessThan(1);
		});

		it('stays within bounds', () => {
			expect(wheelZoom(MAX_ZOOM, -10000, 0.1)).toBe(MAX_ZOOM);
			expect(wheelZoom(0.1, 10000, 0.1)).toBe(0.1);
		});
	});

	describe('normalizeWheelDelta', () => {
		it('passes pixel deltas through and scales lines and pages', () => {
			expect(normalizeWheelDelta(100, 0)).toBe(100);
			expect(normalizeWheelDelta(3, 1)).toBe(48);
			expect(normalizeWheelDelta(1, 2)).toBe(800);
		});
	});

	describe('slider mapping', () => {
		it('maps the ends of the slider to the zoom bounds', () => {
			expect(sliderPositionToZoom(0, 0.1)).toBeCloseTo(0.1);
			expect(sliderPositionToZoom(SLIDER_MAX, 0.1)).toBeCloseTo(MAX_ZOOM);
			expect(zoomToSliderPosition(0.1, 0.1)).toBe(0);
			expect(zoomToSliderPosition(MAX_ZOOM, 0.1)).toBe(SLIDER_MAX);
		});

		it('is logarithmic: equal steps give equal zoom ratios', () => {
			const a = sliderPositionToZoom(SLIDER_MAX * 0.2, 0.1);
			const b = sliderPositionToZoom(SLIDER_MAX * 0.4, 0.1);
			const c = sliderPositionToZoom(SLIDER_MAX * 0.6, 0.1);
			expect(b / a).toBeCloseTo(c / b);
		});

		it('round-trips within slider precision', () => {
			for (const scale of [0.1, 0.25, 0.5, 1, 2, 8]) {
				const position = zoomToSliderPosition(scale, 0.1);
				expect(sliderPositionToZoom(position, 0.1)).toBeCloseTo(
					scale,
					1
				);
			}
		});

		it('clamps out-of-range input', () => {
			expect(sliderPositionToZoom(-5, 0.1)).toBeCloseTo(0.1);
			expect(sliderPositionToZoom(SLIDER_MAX * 5, 0.1)).toBeCloseTo(
				MAX_ZOOM
			);
			expect(zoomToSliderPosition(100, 0.1)).toBe(SLIDER_MAX);
		});
	});

	it('getMinZoom lowers the floor only for very large images', () => {
		expect(getMinZoom(0.5)).toBe(0.1);
		expect(getMinZoom(0.02)).toBe(0.02);
	});

	it('clampZoom and isSameScale', () => {
		expect(clampZoom(100, 0.1)).toBe(MAX_ZOOM);
		expect(clampZoom(0, 0.1)).toBe(0.1);
		expect(isSameScale(1, 1.0001)).toBe(true);
		expect(isSameScale(1, 1.01)).toBe(false);
	});
});
