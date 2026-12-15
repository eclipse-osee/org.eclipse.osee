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
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import {
	buildDefaultColumns,
	FIXED_COLUMNS,
	validAttributeType,
} from './artifact-table-column';

const attr = (
	typeId: string,
	name: string,
	value: string | string[] | null,
	id = '100'
) =>
	({
		id,
		gammaId: '1',
		typeId: typeId as ATTRIBUTETYPEID,
		name,
		value,
	}) as unknown as attribute<string, ATTRIBUTETYPEID>;

const artifact = (
	id: string,
	typeId: string,
	attributes: attribute<string, ATTRIBUTETYPEID>[]
): artifactWithRelations => ({
	...artifactWithRelationsMock,
	id: id as `${number}`,
	typeId: typeId as `${number}`,
	attributes,
});

const valid = (typeId: string, label: string): validAttributeType => ({
	typeId: typeId as `${number}`,
	label,
});

const keys = (columns: { key: string }[]) => columns.map((c) => c.key);

describe('buildDefaultColumns', () => {
	it('returns only the fixed columns for no artifacts', () => {
		expect(buildDefaultColumns([], new Map())).toEqual([...FIXED_COLUMNS]);
	});

	it('puts the three fixed columns first, in order', () => {
		const columns = buildDefaultColumns(
			[artifact('1', '10', [attr('5', 'Beta', 'x')])],
			new Map()
		);
		expect(keys(columns).slice(0, 3)).toEqual(['name', 'type', 'id']);
		expect(keys(columns)).toEqual(['name', 'type', 'id', '5']);
	});

	it('orders populated columns by population count desc, then label', () => {
		const columns = buildDefaultColumns(
			[
				artifact('1', '10', [
					attr('5', 'Beta', 'x'),
					attr('6', 'Alpha', 'x'),
					attr('7', 'Gamma', 'x'),
				]),
				artifact('2', '10', [attr('7', 'Gamma', 'y')]),
			],
			new Map()
		);
		expect(keys(columns).slice(3)).toEqual(['7', '6', '5']);
	});

	it('orders valid-but-empty columns by label after populated ones', () => {
		const columns = buildDefaultColumns(
			[artifact('1', '10', [attr('5', 'Beta', 'x')])],
			new Map([['10', [valid('9', 'Zed'), valid('8', 'Able')]]])
		);
		expect(keys(columns).slice(3)).toEqual(['5', '8', '9']);
		const populated = columns.filter(
			(c) => c.kind === 'attribute' && c.populated
		);
		expect(keys(populated)).toEqual(['5']);
	});

	it('lists a type valid for two artifact types once', () => {
		const columns = buildDefaultColumns(
			[artifact('1', '10', []), artifact('2', '11', [])],
			new Map([
				['10', [valid('8', 'Able')]],
				['11', [valid('8', 'Able')]],
			])
		);
		expect(keys(columns).filter((k) => k === '8')).toHaveLength(1);
	});

	it('does not list a populated type again as valid-but-empty', () => {
		const columns = buildDefaultColumns(
			[artifact('1', '10', [attr('5', 'Beta', 'x')])],
			new Map([['10', [valid('5', 'Beta')]]])
		);
		expect(keys(columns).filter((k) => k === '5')).toHaveLength(1);
		const column = columns.find((c) => c.key === '5');
		expect(column?.kind === 'attribute' && column.populated).toBe(true);
	});

	it('excludes the Name attribute from populated and valid sets', () => {
		const name = ATTRIBUTETYPEIDENUM.NAME;
		const columns = buildDefaultColumns(
			[artifact('1', '10', [attr(name, 'Name', 'abc')])],
			new Map([['10', [valid(name, 'Name')]]])
		);
		expect(keys(columns)).toEqual(['name', 'type', 'id']);
	});

	it('treats empty string, whitespace, null and empty array as not populated', () => {
		const columns = buildDefaultColumns(
			[
				artifact('1', '10', [
					attr('5', 'Empty', ''),
					attr('6', 'Blank', '   '),
					attr('7', 'Null', null),
					attr('8', 'List', []),
				]),
			],
			new Map()
		);
		expect(keys(columns)).toEqual(['name', 'type', 'id']);
	});

	it('treats a non-empty array as populated', () => {
		const columns = buildDefaultColumns(
			[artifact('1', '10', [attr('8', 'List', ['a'])])],
			new Map()
		);
		expect(keys(columns)).toContain('8');
	});

	it('falls back to the type id as label when no name is known', () => {
		const columns = buildDefaultColumns(
			[artifact('1', '10', [attr('5', '', 'x')])],
			new Map()
		);
		expect(columns.find((c) => c.key === '5')?.label).toBe('5');
	});

	it('counts a type once per artifact however many instances it has', () => {
		const columns = buildDefaultColumns(
			[
				artifact('1', '10', [
					attr('5', 'Multi', 'a', '1'),
					attr('5', 'Multi', 'b', '2'),
					attr('5', 'Multi', 'c', '3'),
				]),
				artifact('2', '10', [attr('6', 'Two', 'x')]),
				artifact('3', '10', [attr('6', 'Two', 'y')]),
			],
			new Map()
		);
		expect(keys(columns).slice(3)).toEqual(['6', '5']);
	});
});
