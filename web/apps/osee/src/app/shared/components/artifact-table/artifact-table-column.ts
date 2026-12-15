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
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';
import { attribute, isValidAttr } from '@osee/attributes/types';

/**
 * Attribute type ids already represented by a fixed field column, so they must not also
 * appear as an attribute column. The Name attribute is the fixed "Name" column.
 */
const FIELD_ATTRIBUTE_TYPE_IDS = new Set<string>([ATTRIBUTETYPEIDENUM.NAME]);

/** A built-in, top-level artifact field rendered as a fixed leading column. */
export type artifactTableFieldKey = 'name' | 'type' | 'id';

/**
 * A table column. `kind` distinguishes the fixed top-level field columns (Name / Type / Id)
 * from attribute-backed columns keyed by attribute type id.
 */
export type artifactTableColumn =
	| {
			kind: 'field';
			key: artifactTableFieldKey;
			label: string;
	  }
	| {
			kind: 'attribute';
			/** Attribute type id; also the column key. */
			key: `${number}`;
			label: string;
			/** True when at least one selected artifact has a non-empty value for this type. */
			populated: boolean;
	  };

/** The three fixed leading columns, in order. */
export const FIXED_COLUMNS: readonly artifactTableColumn[] = [
	{ kind: 'field', key: 'name', label: 'Name' },
	{ kind: 'field', key: 'type', label: 'Artifact Type' },
	{ kind: 'field', key: 'id', label: 'Artifact Id' },
] as const;

/** A valid attribute type for an artifact type, as returned by getArtifactTypeAttributes. */
export type validAttributeType = {
	typeId: `${number}`;
	label: string;
	/**
	 * The type's attribute template from `getArtifactTypeAttributes` — carries `storeType`,
	 * `enumOptions`, and `multiplicity`, which the loaded artifact attributes may not include.
	 * Used to render the correct editor widget when editing a cell inline.
	 */
	template?: attribute<string, ATTRIBUTETYPEID>;
};

/** Whether an attribute value should count as "populated". */
function hasValue(value: unknown): boolean {
	if (value === null || value === undefined) {
		return false;
	}
	if (typeof value === 'string') {
		return value.trim() !== '';
	}
	if (Array.isArray(value)) {
		return value.length > 0;
	}
	return true;
}

/**
 * Build the default column model for a set of loaded artifacts.
 *
 * Order: Name, Artifact Type, Artifact Id, then populated attribute columns (by population
 * count desc, then label), then valid-but-empty attribute columns (by label). An attribute
 * type appears in exactly one group. See docs/ai/web/artifact-table.md "Default column model".
 *
 * @param artifacts the loaded rows
 * @param validTypesByArtifactType valid attribute types per artifact *type* id, used to
 *        surface valid-but-empty columns; pass an empty map to show only populated columns
 *        (e.g. before the type metadata resolves).
 */
export function buildDefaultColumns(
	artifacts: artifactWithRelations[],
	validTypesByArtifactType: Map<string, validAttributeType[]>
): artifactTableColumn[] {
	// Count how many artifacts populate each attribute type, and capture a label per type.
	const populationCount = new Map<`${number}`, number>();
	const labels = new Map<`${number}`, string>();

	for (const artifact of artifacts) {
		// Count each type once per artifact, however many instances it has.
		const populatedHere = new Set<`${number}`>();
		for (const attr of artifact.attributes) {
			const typeId = attr.typeId as `${number}`;
			// Skip types already shown as a fixed field column (e.g. Name).
			if (FIELD_ATTRIBUTE_TYPE_IDS.has(typeId)) {
				continue;
			}
			if (attr.name && !labels.has(typeId)) {
				labels.set(typeId, attr.name);
			}
			if (
				isValidAttr(attr) &&
				hasValue(attr.value) &&
				!populatedHere.has(typeId)
			) {
				populatedHere.add(typeId);
				populationCount.set(
					typeId,
					(populationCount.get(typeId) ?? 0) + 1
				);
			}
		}
	}

	// Valid attribute types across all artifact types present in the selection.
	const validTypeIds = new Set<`${number}`>();
	const presentArtifactTypeIds = new Set(artifacts.map((a) => a.typeId));
	for (const artifactTypeId of presentArtifactTypeIds) {
		const validTypes = validTypesByArtifactType.get(artifactTypeId) ?? [];
		for (const vt of validTypes) {
			if (FIELD_ATTRIBUTE_TYPE_IDS.has(vt.typeId)) {
				continue;
			}
			validTypeIds.add(vt.typeId);
			if (!labels.has(vt.typeId)) {
				labels.set(vt.typeId, vt.label);
			}
		}
	}

	const labelFor = (typeId: `${number}`) => labels.get(typeId) ?? typeId;

	// Populated group: any type with a population count > 0.
	const populated = [...populationCount.keys()]
		.filter((typeId) => (populationCount.get(typeId) ?? 0) > 0)
		.sort((a, b) => {
			const countDiff =
				(populationCount.get(b) ?? 0) - (populationCount.get(a) ?? 0);
			if (countDiff !== 0) {
				return countDiff;
			}
			return labelFor(a).localeCompare(labelFor(b));
		})
		.map(
			(typeId): artifactTableColumn => ({
				kind: 'attribute',
				key: typeId,
				label: labelFor(typeId),
				populated: true,
			})
		);

	const populatedKeys = new Set(populated.map((c) => c.key));

	// Valid-but-empty group: valid types not already in the populated group.
	const validEmpty = [...validTypeIds]
		.filter((typeId) => !populatedKeys.has(typeId))
		.sort((a, b) => labelFor(a).localeCompare(labelFor(b)))
		.map(
			(typeId): artifactTableColumn => ({
				kind: 'attribute',
				key: typeId,
				label: labelFor(typeId),
				populated: false,
			})
		);

	return [...FIXED_COLUMNS, ...populated, ...validEmpty];
}
