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
import { ATTRIBUTETYPEID } from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import {
	buildCell,
	cellMatchesFilter,
	cellTooltip,
	compareAttributeIds,
	createSeededAttribute,
	EMPTY_CELL,
	enrichAttributeInstance,
	getSeededDefaultValue,
	sortInstancesById,
} from './artifact-table-cells';

const tpl = (
	partial: Partial<attribute<string, ATTRIBUTETYPEID>> = {}
): attribute<string, ATTRIBUTETYPEID> =>
	({
		id: '-1',
		gammaId: '-1',
		typeId: '5' as ATTRIBUTETYPEID,
		value: '',
		name: 'Description',
		...partial,
	}) as attribute<string, ATTRIBUTETYPEID>;

describe('artifact-table-cells', () => {
	describe('buildCell', () => {
		it('joins values with "; " and counts them', () => {
			expect(buildCell(['a', 'b', 'c'])).toEqual({
				text: 'a; b; c',
				values: ['a', 'b', 'c'],
				count: 3,
			});
		});
		it('drops blank and whitespace-only values', () => {
			const cell = buildCell(['a', '', '  ', 'b']);
			expect(cell.values).toEqual(['a', 'b']);
			expect(cell.count).toBe(2);
		});
		it('returns the empty cell when nothing is left', () => {
			expect(buildCell(['', ' '])).toBe(EMPTY_CELL);
			expect(buildCell([])).toBe(EMPTY_CELL);
		});
		it('keeps a value containing the separator as one value', () => {
			const cell = buildCell(['a; b']);
			expect(cell.count).toBe(1);
			expect(cell.values).toEqual(['a; b']);
		});
	});

	describe('instance ordering', () => {
		it('orders ids numerically, including ids beyond 2^53', () => {
			const ids = ['9007199254740993', '9', '10', '9007199254740992'];
			expect(sortInstancesById(ids.map((id) => ({ id })))).toEqual([
				{ id: '9' },
				{ id: '10' },
				{ id: '9007199254740992' },
				{ id: '9007199254740993' },
			]);
			expect(compareAttributeIds('2', '2')).toBe(0);
		});
	});

	describe('cellMatchesFilter', () => {
		it('matches any instance but never across a boundary', () => {
			const cell = buildCell(['alpha', 'beta']);
			expect(cellMatchesFilter(cell, 'beta')).toBe(true);
			expect(cellMatchesFilter(cell, 'a; b')).toBe(false);
		});
		it('matches inside a value that contains the separator', () => {
			expect(cellMatchesFilter(buildCell(['a; b']), 'a; b')).toBe(true);
		});
		it('does not match the empty cell', () => {
			expect(cellMatchesFilter(EMPTY_CELL, 'x')).toBe(false);
		});
	});

	describe('cellTooltip', () => {
		it('lists each value on its own line', () => {
			expect(cellTooltip(buildCell(['a', 'b']))).toBe('a\nb');
		});
		it('is the single value for one instance', () => {
			expect(cellTooltip(buildCell(['a']))).toBe('a');
		});
	});

	describe('enrichAttributeInstance', () => {
		it('fills missing metadata from the template and keeps existing', () => {
			const enriched = enrichAttributeInstance(
				tpl({ id: '7', gammaId: '1', name: undefined, value: 'v' }),
				tpl({
					storeType: 'String',
					enumOptions: ['x'],
					name: 'From Template',
				})
			);
			expect(enriched.name).toBe('From Template');
			expect(enriched.storeType).toBe('String');
			expect(enriched.enumOptions).toEqual(['x']);
			expect(enriched.value).toBe('v');
			expect(enriched.id).toBe('7');
		});
	});

	describe('seeded defaults', () => {
		it('uses the token value when present', () => {
			expect(getSeededDefaultValue(tpl({ value: 'md' }))).toBe('md');
		});
		it('falls back by store type', () => {
			expect(getSeededDefaultValue(tpl({ storeType: 'String' }))).toBe(
				''
			);
			expect(getSeededDefaultValue(tpl({ storeType: 'Boolean' }))).toBe(
				'false'
			);
			expect(getSeededDefaultValue(tpl({ storeType: 'Integer' }))).toBe(
				'0'
			);
			expect(getSeededDefaultValue(tpl({ storeType: 'Long' }))).toBe('0');
		});
		it('creates a new -1 instance carrying the type metadata', () => {
			const created = createSeededAttribute(
				tpl({
					storeType: 'Boolean',
					multiplicity: { id: '1', name: 'Any' },
				})
			);
			expect(created).toEqual({
				id: '-1',
				gammaId: '-1',
				typeId: '5',
				value: 'false',
				name: 'Description',
				storeType: 'Boolean',
				enumOptions: undefined,
				multiplicity: { id: '1', name: 'Any' },
			});
		});
	});
});
