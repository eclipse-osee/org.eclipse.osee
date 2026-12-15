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
import { test, expect, Page } from '@ngx-playwright/test';
import {
	createBranchViaApi,
	purgeBranchViaApi,
	createArtifact,
	openBranch,
	expandArtifact,
} from '../../artifact-explorer/utils/helpers';

const BRANCH = 'AT Artifact Table Tests';
const PARENT = 'System Requirements - Markdown';
const SUFFIX = Date.now().toString(36);
const ALPHA = `AT Alpha ${SUFFIX}`;
const BRAVO = `AT Bravo ${SUFFIX}`;
const CHARLIE = `AT Charlie ${SUFFIX}`;
const DELTA = `AT Delta ${SUFFIX}`;
let branchId: string;

const hierarchyRow = (page: Page, name: string) =>
	page
		.locator('osee-artifact-explorer-sidebar')
		.getByRole('button', { name, exact: true });

/**
 * Selects the given artifacts in the hierarchy (ctrl-click when more than one; a single
 * artifact is opened by right-clicking it alone) and opens them via "Open in Table".
 */
const openInTable = async (page: Page, names: string[]) => {
	await openBranch(page, BRANCH);
	await expandArtifact(page, PARENT);
	for (const name of names) {
		await expect(hierarchyRow(page, name)).toBeVisible({
			timeout: 10000,
		});
	}
	if (names.length > 1) {
		for (const name of names) {
			await hierarchyRow(page, name).click({ modifiers: ['Control'] });
		}
	}
	await hierarchyRow(page, names[names.length - 1]).click({
		button: 'right',
	});
	await page.getByRole('menuitem', { name: /Open in Table/ }).click();
	const table = page.locator('osee-artifact-table');
	for (const name of names) {
		await expect(table.getByRole('cell', { name })).toBeVisible({
			timeout: 15000,
		});
	}
	return table;
};

test.describe('Artifact Table', () => {
	test.describe.configure({ mode: 'serial' });

	test.beforeAll(async ({ browser, request }) => {
		branchId = await createBranchViaApi(request, BRANCH);
		const page = await browser.newPage();
		await openBranch(page, BRANCH);
		await createArtifact(page, PARENT, ALPHA);
		await createArtifact(page, PARENT, BRAVO);
		await createArtifact(page, PARENT, CHARLIE);
		await createArtifact(page, PARENT, DELTA);
		await page.close();
	});

	test.afterAll(async ({ request }) => {
		await purgeBranchViaApi(request, branchId);
	});

	test('should open the multi-selection in a table tab', async ({ page }) => {
		const table =
			await test.step('ctrl-click two rows and open in table', () =>
				openInTable(page, [ALPHA, BRAVO]));

		await test.step('assert the tab and both rows', async () => {
			await expect(
				page.getByRole('tab', { name: /Table \(2 artifacts\)/ })
			).toBeVisible();
			await expect(
				table.getByRole('cell', { name: ALPHA })
			).toBeVisible();
			await expect(
				table.getByRole('cell', { name: BRAVO })
			).toBeVisible();
			await expect(
				table.getByRole('cell', { name: CHARLIE })
			).toHaveCount(0);
		});
	});

	test('should sort by the Name column', async ({ page }) => {
		const table = await openInTable(page, [ALPHA, BRAVO]);
		const header = table.getByRole('columnheader', {
			name: 'Name',
			exact: true,
		});
		// Row 0 is the header row.
		const rows = table.getByRole('row');

		await test.step('ascending', async () => {
			await header.click();
			await expect(rows.nth(1)).toContainText(ALPHA);
			await expect(rows.nth(2)).toContainText(BRAVO);
		});

		await test.step('descending', async () => {
			await header.click();
			await expect(rows.nth(1)).toContainText(BRAVO);
			await expect(rows.nth(2)).toContainText(ALPHA);
		});
	});

	test('should filter rows and show the no-matches message', async ({
		page,
	}) => {
		const table = await openInTable(page, [ALPHA, BRAVO]);
		const filter = table.getByRole('textbox', { name: 'Filter artifacts' });

		await test.step('match one row', async () => {
			await filter.fill(BRAVO);
			await expect(
				table.getByRole('cell', { name: BRAVO })
			).toBeVisible();
			await expect(table.getByRole('cell', { name: ALPHA })).toHaveCount(
				0
			);
		});

		await test.step('no match shows the message', async () => {
			await filter.fill(`no-such-artifact-${SUFFIX}`);
			await expect(
				table.getByText('No artifacts match the filter.')
			).toBeVisible();
		});

		await test.step('clear restores every row', async () => {
			await table.locator('button').filter({ hasText: 'close' }).click();
			await expect(
				table.getByRole('cell', { name: ALPHA })
			).toBeVisible();
			await expect(
				table.getByRole('cell', { name: BRAVO })
			).toBeVisible();
		});
	});

	test('should edit and save a name with ctrl-click', async ({ page }) => {
		const table = await openInTable(page, [CHARLIE]);
		const renamed = `${CHARLIE} Renamed`;
		const dialog = page.getByRole('dialog');

		await test.step('ctrl-click the Name cell once editing is available', async () => {
			// Editing is disabled until the column metadata has loaded, so retry the click.
			await expect(async () => {
				await table
					.getByRole('cell', { name: CHARLIE })
					.click({ modifiers: ['Control'] });
				await expect(dialog).toBeVisible({ timeout: 2000 });
			}).toPass({ timeout: 20000 });
		});

		await test.step('change the value and close with Done', async () => {
			const input = dialog.getByRole('textbox').first();
			await expect(input).toHaveValue(CHARLIE);
			await input.fill(renamed);
			await input.evaluate((el) => (el as HTMLElement).blur());
			await dialog.getByRole('button', { name: 'Done' }).click();
			await expect(dialog).toBeHidden();
		});

		await test.step('the table cell shows the new value', async () => {
			await expect(
				table.getByRole('cell', { name: renamed })
			).toBeVisible({ timeout: 15000 });
		});
	});

	test('should add and delete an attribute instance with ctrl-click', async ({
		page,
	}) => {
		// Qualification Method is required and repeatable (AT_LEAST_ONE) and seeded with
		// one instance, so a new artifact starts with a single value.
		const table = await openInTable(page, [DELTA]);
		const dialog = page.getByRole('dialog');
		const header = dialog.getByTestId('attribute-group-header');
		const qualificationCell = async () => {
			const index = await table
				.getByRole('columnheader')
				.evaluateAll((headers) =>
					headers.findIndex((h) =>
						h.textContent?.includes('Qualification Method')
					)
				);
			expect(index).toBeGreaterThan(-1);
			return table
				.getByRole('row')
				.filter({ hasText: DELTA })
				.getByRole('cell')
				.nth(index);
		};
		const openDialog = async () => {
			// Editing is disabled until the column metadata has loaded, so retry the click.
			await expect(async () => {
				await (
					await qualificationCell()
				).click({
					modifiers: ['Control'],
				});
				await expect(dialog).toBeVisible({ timeout: 2000 });
			}).toPass({ timeout: 20000 });
		};

		await test.step('open the dialog and see one instance', async () => {
			await openDialog();
			await expect(header).toContainText('(1)');
			await expect(
				dialog.getByRole('button', {
					name: 'Delete attribute instance',
				})
			).toHaveCount(0);
		});
		await test.step('add an instance', async () => {
			const add = dialog.getByRole('button', { name: /Add Value/ });
			await expect(add).toBeEnabled();
			await add.click();
			await expect(header).toContainText('(2)');
		});
		await test.step('close and see the count badge in the cell', async () => {
			await dialog.getByRole('button', { name: 'Done' }).click();
			await expect(dialog).toBeHidden();
			await expect(
				(await qualificationCell()).getByLabel('2 values')
			).toBeVisible({ timeout: 15000 });
		});
		await test.step('reopen and delete an instance', async () => {
			await openDialog();
			await expect(header).toContainText('(2)');
			const remove = dialog
				.getByRole('button', { name: 'Delete attribute instance' })
				.first();
			await expect(remove).toBeEnabled();
			await remove.click();
			await expect(header).toContainText('(1)');
			await dialog.getByRole('button', { name: 'Done' }).click();
			await expect(dialog).toBeHidden();
		});
		await test.step('the badge goes away', async () => {
			await expect(
				(await qualificationCell()).getByLabel('2 values')
			).toHaveCount(0, { timeout: 15000 });
		});
	});
});
