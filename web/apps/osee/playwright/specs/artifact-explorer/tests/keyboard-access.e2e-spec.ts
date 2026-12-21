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
import { test, expect } from '@ngx-playwright/test';
import {
	createBranchViaApi,
	openBranch,
	purgeBranchViaApi,
	switchToSearch,
} from '../utils/helpers';

/**
 * Keyboard-only use of the hierarchy context menu and the search results. Both are also drag
 * sources, so these guard against mouse-oriented markup swallowing keyboard input.
 */

const BRANCH = 'AE Keyboard Access Tests';
const ARTIFACT = 'System Requirements - Markdown';
let branchId: string;

test.describe('Artifact explorer keyboard access', () => {
	test.describe.configure({ mode: 'serial' });

	test.beforeAll(async ({ request }) => {
		branchId = await createBranchViaApi(request, BRANCH);
	});

	test.afterAll(async ({ request }) => {
		await purgeBranchViaApi(request, branchId);
	});

	test('the context menu opens, navigates, and closes from the keyboard', async ({
		page,
	}) => {
		page.setDefaultTimeout(20000);
		await openBranch(page, BRANCH);
		const row = page.getByRole('button', { name: ARTIFACT, exact: true });
		await row.focus();
		await expect(row).toBeFocused();

		await page.keyboard.press('Shift+F10');
		const items = page.getByRole('menuitem');
		await expect(items.first()).toBeVisible();
		// Focus moves into the menu, and the arrow keys move between items.
		await expect(items.first()).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(page.locator('[role="menuitem"]:focus')).toHaveCount(1);

		await page.keyboard.press('Escape');
		await expect(items).toHaveCount(0);
		await expect(row).toBeFocused();
	});

	test('a search result can be reached with Tab and opened with Enter', async ({
		page,
	}) => {
		page.setDefaultTimeout(20000);
		await openBranch(page, BRANCH);
		await switchToSearch(page);
		const searchInput = page.getByRole('textbox', {
			name: 'Search for Artifact',
		});
		// The floating label sits over the empty input; force past it, as searchAndOpenArtifact does.
		await searchInput.click({ force: true });
		await searchInput.pressSequentially(ARTIFACT);
		await searchInput.press('Enter');
		const result = page
			.locator('osee-artifact-search button')
			.filter({ hasText: ARTIFACT })
			.first();
		await expect(result).toBeVisible();

		// Tab from the search field reaches the result (after its suffix buttons).
		await expect(async () => {
			await page.keyboard.press('Tab');
			await expect(result).toBeFocused({ timeout: 500 });
		}).toPass({ timeout: 10000 });

		await page.keyboard.press('Enter');
		await expect(
			page.locator('osee-artifact-tab-group').getByText(ARTIFACT).first()
		).toBeVisible();
	});
});
