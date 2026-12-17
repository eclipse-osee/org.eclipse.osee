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
import { Page } from '@ngx-playwright/test';
import { test, expect } from '../../../shared/two-user-fixtures';
import {
	DEMO_USERS,
	newUserPage,
	createBranchViaApi,
	purgeBranchViaApi,
	createArtifact,
	openBranch,
	expandArtifact,
	searchAndOpenArtifact,
	switchEditorSection,
} from '../../artifact-explorer/utils/helpers';
import { waitForPageReadyForSse } from '../../../shared/sse-helpers';

const PARENT = 'System Requirements - Markdown';

/** Opens one artifact from the hierarchy in an Artifact Table tab. */
const openInTable = async (page: Page, branchName: string, name: string) => {
	await openBranch(page, branchName);
	await expandArtifact(page, PARENT);
	const row = page
		.locator('osee-artifact-explorer-sidebar')
		.getByRole('button', { name, exact: true });
	await expect(row).toBeVisible({ timeout: 10000 });
	await row.click({ button: 'right' });
	await page.getByRole('menuitem', { name: /Open in Table/ }).click();
	const table = page.locator('osee-artifact-table');
	await expect(table.getByRole('cell', { name })).toBeVisible({
		timeout: 15000,
	});
	return table;
};

test.describe('Artifact Table real-time (SSE, two users)', () => {
	test('another user renaming an artifact updates the table without a refresh', async ({
		browser,
		request,
		userPage,
	}) => {
		const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
		const branchName = `AT SSE ${suffix}`;
		const artifact = `AT SSE Art ${suffix}`;
		const renamed = `${artifact} Renamed`;
		const branchId = await createBranchViaApi(request, branchName);
		try {
			const setup = await newUserPage(browser, DEMO_USERS.joe);
			await openBranch(setup, branchName);
			await createArtifact(setup, PARENT, artifact);
			await setup.context().close();

			const joe = await userPage(DEMO_USERS.joe);
			const jason = await userPage(DEMO_USERS.jason);
			const table = await openInTable(jason, branchName, artifact);

			await openBranch(joe, branchName);
			await searchAndOpenArtifact(joe, artifact);
			await switchEditorSection(joe, 'Attributes');
			const name = joe
				.locator('osee-focus-lost-input')
				.first()
				.getByRole('textbox');
			await expect(name).toBeVisible({ timeout: 15000 });

			// GET-on-notify has no replay: both tabs must be connected before Joe saves.
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
			]);

			await name.click();
			await name.fill(renamed);
			await Promise.all([
				joe.waitForResponse(
					(res) =>
						res.url().includes('orcs/txs') && res.status() === 200
				),
				name.evaluate((el) => el.blur()),
			]);

			await expect(
				table.getByRole('cell', { name: renamed, exact: true })
			).toBeVisible({ timeout: 20000 });
		} finally {
			await purgeBranchViaApi(request, branchId);
		}
	});
});
