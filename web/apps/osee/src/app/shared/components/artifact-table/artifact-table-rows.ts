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

/** Fixed height of a data row, in pixels. Must match `.artifact-table__row` in the SCSS. */
export const ROW_HEIGHT = 32;

/** Extra rows rendered above and below the visible area so fast scrolling does not show gaps. */
export const OVERSCAN_ROWS = 10;

export type rowWindowInput = {
	scrollTop: number;
	viewportHeight: number;
	rowCount: number;
	rowHeight: number;
	overscan: number;
};

/** Slice bounds (`start` inclusive, `end` exclusive) and the spacer heights around it. */
export type rowWindow = {
	start: number;
	end: number;
	topPad: number;
	bottomPad: number;
};

/**
 * Compute which rows to render for the given scroll position. Rows have a fixed height, so
 * this is plain arithmetic. The spacer heights make the scrollable height equal
 * `rowCount * rowHeight`.
 */
export const computeRowWindow = ({
	scrollTop,
	viewportHeight,
	rowCount,
	rowHeight,
	overscan,
}: rowWindowInput): rowWindow => {
	if (rowCount <= 0 || rowHeight <= 0) {
		return { start: 0, end: 0, topPad: 0, bottomPad: 0 };
	}
	const top = Math.max(0, scrollTop);
	const start = Math.min(
		rowCount,
		Math.max(0, Math.floor(top / rowHeight) - overscan)
	);
	const end = Math.max(
		start,
		Math.min(
			rowCount,
			Math.ceil((top + viewportHeight) / rowHeight) + overscan
		)
	);
	return {
		start,
		end,
		topPad: start * rowHeight,
		bottomPad: (rowCount - end) * rowHeight,
	};
};

/**
 * Merge re-fetched rows into the current rows. The result is in `ids` order, a fetched row
 * replaces the current row with the same id, and ids with no row in either list are dropped.
 */
export const mergeRefetchedRows = (
	ids: string[],
	current: artifactWithRelations[],
	fetched: artifactWithRelations[]
): artifactWithRelations[] => {
	const byId = new Map<string, artifactWithRelations>();
	for (const row of current) {
		byId.set(row.id, row);
	}
	for (const row of fetched) {
		byId.set(row.id, row);
	}
	return ids.flatMap((id) => {
		const row = byId.get(id);
		return row ? [row] : [];
	});
};
