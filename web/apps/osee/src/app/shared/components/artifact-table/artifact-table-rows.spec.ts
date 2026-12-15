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
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import { artifactWithRelationsMock } from '@osee/artifact-with-relations/testing';
import { computeRowWindow, mergeRefetchedRows } from './artifact-table-rows';

const row = (id: string, name = id): artifactWithRelations => ({
	...artifactWithRelationsMock,
	id: id as `${number}`,
	name,
});

describe('mergeRefetchedRows', () => {
	it('returns rows in ids order', () => {
		const result = mergeRefetchedRows(
			['3', '1', '2'],
			[row('1'), row('2'), row('3')],
			[]
		);
		expect(result.map((r) => r.id)).toEqual(['3', '1', '2']);
	});

	it('lets a fetched row replace the current row', () => {
		const result = mergeRefetchedRows(
			['1', '2'],
			[row('1', 'old'), row('2')],
			[row('1', 'new')]
		);
		expect(result.find((r) => r.id === '1')?.name).toBe('new');
		expect(result).toHaveLength(2);
	});

	it('drops ids with no row in either list', () => {
		const result = mergeRefetchedRows(['1', '2'], [row('1')], []);
		expect(result.map((r) => r.id)).toEqual(['1']);
	});

	it('ignores rows that are not in ids', () => {
		const result = mergeRefetchedRows(
			['1'],
			[row('1'), row('9')],
			[row('8')]
		);
		expect(result.map((r) => r.id)).toEqual(['1']);
	});

	it('adds a fetched row that was missing from current', () => {
		const result = mergeRefetchedRows(['1', '2'], [row('1')], [row('2')]);
		expect(result.map((r) => r.id)).toEqual(['1', '2']);
	});
});

describe('computeRowWindow', () => {
	const base = {
		scrollTop: 0,
		viewportHeight: 320,
		rowCount: 1000,
		rowHeight: 32,
		overscan: 5,
	};

	it('windows the top of the list with no top pad', () => {
		const result = computeRowWindow(base);
		expect(result).toEqual({
			start: 0,
			end: 15,
			topPad: 0,
			bottomPad: (1000 - 15) * 32,
		});
	});

	it('windows the middle with overscan on both sides', () => {
		const result = computeRowWindow({ ...base, scrollTop: 3200 });
		expect(result.start).toBe(95);
		expect(result.end).toBe(115);
		expect(result.topPad).toBe(95 * 32);
		expect(result.bottomPad).toBe((1000 - 115) * 32);
	});

	it('clamps at the bottom with no bottom pad', () => {
		const result = computeRowWindow({ ...base, scrollTop: 31680 });
		expect(result.end).toBe(1000);
		expect(result.bottomPad).toBe(0);
	});

	it('clamps a scrollTop past the end', () => {
		const result = computeRowWindow({ ...base, scrollTop: 10_000_000 });
		expect(result.start).toBe(1000);
		expect(result.end).toBe(1000);
		expect(result.topPad).toBe(1000 * 32);
		expect(result.bottomPad).toBe(0);
	});

	it('treats a negative scrollTop as zero', () => {
		expect(computeRowWindow({ ...base, scrollTop: -50 }).start).toBe(0);
	});

	it('renders every row when there are fewer than a viewport', () => {
		const result = computeRowWindow({ ...base, rowCount: 4 });
		expect(result).toEqual({ start: 0, end: 4, topPad: 0, bottomPad: 0 });
	});

	it('returns an empty window for zero rows', () => {
		expect(computeRowWindow({ ...base, rowCount: 0 })).toEqual({
			start: 0,
			end: 0,
			topPad: 0,
			bottomPad: 0,
		});
	});

	it('keeps the total height equal to rowCount * rowHeight', () => {
		const result = computeRowWindow({ ...base, scrollTop: 1234 });
		const rendered = (result.end - result.start) * 32;
		expect(result.topPad + rendered + result.bottomPad).toBe(1000 * 32);
	});
});
