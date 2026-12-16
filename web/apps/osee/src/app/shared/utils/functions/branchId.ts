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

/** Branch ids the UI uses to mean "no branch selected" ('-1' is the sentinel, '0' the system root). */
const NO_BRANCH_IDS: ReadonlySet<string> = new Set(['', '-1', '0']);

/** True when `branchId` names a real, selectable branch: digits only, so it is safe in a URL path. */
export function isValidBranchId(branchId: string | null | undefined): boolean {
	return (
		branchId != null &&
		!NO_BRANCH_IDS.has(branchId) &&
		/^\d+$/.test(branchId)
	);
}
