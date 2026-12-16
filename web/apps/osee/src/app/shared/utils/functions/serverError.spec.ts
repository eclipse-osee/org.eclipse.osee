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
import { summarizeServerError } from './serverError';

describe('summarizeServerError', () => {
	it('keeps the exception lines of a Java stack trace and drops its frames', () => {
		const body = [
			'java.lang.NullPointerException',
			'',
			'   "Cannot read field "accessControlListCache" because "this.cache" is null"',
			'',
			'   at org.eclipse.osee.orcs.core.internal.access.AccessStoreOperations.setPermission(AccessStoreOperations.java:67)',
			'   at org.eclipse.osee.framework.core.access.AbstractAccessControlService.setPermission(AbstractAccessControlService.java:176)',
		].join('\n');
		expect(summarizeServerError({ error: body })).toBe(
			'java.lang.NullPointerException\n"Cannot read field "accessControlListCache" because "this.cache" is null"'
		);
	});

	it('caps a very long message', () => {
		const summary = summarizeServerError({ error: 'x'.repeat(5000) });
		expect(summary.length).toBeLessThanOrEqual(301);
	});

	it('falls back to the client message when there is no text body', () => {
		expect(
			summarizeServerError({ error: null, message: 'Http failure' })
		).toBe('Http failure');
		expect(summarizeServerError({})).toBe('Unknown error');
		expect(summarizeServerError(null)).toBe('Unknown error');
	});
});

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
