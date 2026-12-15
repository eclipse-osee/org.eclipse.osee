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

type tableAttribute = attribute<string, ATTRIBUTETYPEID>;

/** Separator used to join the values of a multi-instance attribute into one cell. */
export const CELL_SEPARATOR = '; ';

/**
 * Display data for one attribute cell. `values` holds each non-blank instance value in
 * instance-id order. `text` is display-only; filter, badge count and tooltip use `values`
 * so a value that itself contains the separator is still one value.
 */
export type artifactTableCell = {
	text: string;
	values: string[];
	count: number;
};

/** Valid-but-empty cell. */
export const EMPTY_CELL: artifactTableCell = { text: '', values: [], count: 0 };

/** Compare attribute ids numerically as strings (ids can exceed Number.MAX_SAFE_INTEGER). */
export function compareAttributeIds(a: string, b: string): number {
	if (a.length !== b.length) {
		return a.length - b.length;
	}
	return a < b ? -1 : a > b ? 1 : 0;
}

/** Instances ordered by id (stable across refetches). Does not mutate the input. */
export function sortInstancesById<T extends { id: string }>(attrs: T[]): T[] {
	return [...attrs].sort((a, b) => compareAttributeIds(a.id, b.id));
}

/** Build a cell from the instances of one type (already in display order). */
export function buildCell(values: string[]): artifactTableCell {
	const kept = values.filter((value) => value.trim() !== '');
	if (kept.length === 0) {
		return EMPTY_CELL;
	}
	return {
		text: kept.join(CELL_SEPARATOR),
		values: kept,
		count: kept.length,
	};
}

/** True when ANY instance value contains the (already lowercased) filter. */
export function cellMatchesFilter(
	cell: artifactTableCell,
	lowerFilter: string
): boolean {
	return cell.values.some((value) =>
		value.toLowerCase().includes(lowerFilter)
	);
}

/** Tooltip text: one value per line. */
export function cellTooltip(cell: artifactTableCell): string {
	return cell.values.join('\n');
}

/** Fill in the metadata a loaded attribute may lack from the type's template. */
export function enrichAttributeInstance(
	instance: tableAttribute,
	template: tableAttribute | undefined
): tableAttribute {
	return {
		...instance,
		name: instance.name ?? template?.name,
		storeType: instance.storeType ?? template?.storeType,
		enumOptions: instance.enumOptions ?? template?.enumOptions,
		multiplicity: instance.multiplicity ?? template?.multiplicity,
	} as tableAttribute;
}

/**
 * Initial value for a new instance: the server-seeded default carried in the type token's
 * `value`, else a store-type default. Mirrors the explorer attributes panel.
 */
export function getSeededDefaultValue(template: tableAttribute): string {
	const seeded = `${template.value ?? ''}`;
	if (seeded !== '') {
		return seeded;
	}
	switch (template.storeType) {
		case 'Boolean':
			return 'false';
		case 'Integer':
		case 'Long':
			return '0';
		default:
			return '';
	}
}

/** A new (id '-1') instance of the template's type, seeded with its default value. */
export function createSeededAttribute(
	template: tableAttribute
): tableAttribute {
	return {
		id: '-1',
		gammaId: '-1',
		typeId: template.typeId,
		value: getSeededDefaultValue(template),
		name: template.name,
		storeType: template.storeType,
		enumOptions: template.enumOptions,
		multiplicity: template.multiplicity,
	};
}
