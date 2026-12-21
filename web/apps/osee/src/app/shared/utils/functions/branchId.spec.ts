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
import { isValidBranchId } from './branchId';

describe('isValidBranchId', () => {
	it('rejects the no-branch sentinels', () => {
		for (const id of ['', '-1', '0', null, undefined]) {
			expect(isValidBranchId(id)).toBe(false);
		}
	});

	it('accepts a real branch id', () => {
		expect(isValidBranchId('570')).toBe(true);
	});

	it('rejects ids that are not plain digits', () => {
		for (const id of ['../../x', '12/34', '1a', ' 5', '-5']) {
			expect(isValidBranchId(id)).toBe(false);
		}
	});
});
