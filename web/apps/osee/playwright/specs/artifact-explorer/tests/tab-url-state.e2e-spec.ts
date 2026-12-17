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
import { test, expect, type Page } from '@ngx-playwright/test';
import {
	createBranchViaApi,
	purgeBranchViaApi,
	createArtifact,
	openBranch,
	searchAndOpenArtifact,
	selectBranch,
	switchEditorSection,
	switchToHierarchy,
} from '../utils/helpers';

/**
 * Open tabs are mirrored into the URL as `?tab=a:<branchId>:<artifactId>`
 * (repeated, in tab order) plus `activeTab`, and restored on load. See
 * `docs/ai/web/artifact-explorer.md` -> "Open tabs live in query params".
 */
const BRANCH_A = 'AE URL State A';
const BRANCH_B = 'AE URL State B';
// Inherited from SAW_Bld_1, so it has the SAME artifact id on both branches.
const SHARED_FOLDER = 'System Requirements - Markdown';
// Tab labels truncate at 20 chars, so keep these short.
const PARENT = 'AE URL Parent';
const CHILD = 'AE URL Child';

let branchAId: string;
let branchBId: string;

const tabKeys = (page: Page) => new URL(page.url()).searchParams.getAll('tab');
const activeTabKey = (page: Page) =>
	new URL(page.url()).searchParams.get('activeTab');
const tabStrip = (page: Page) =>
	page.locator('osee-artifact-tab-group').getByRole('tab');

/** Opens an artifact by clicking its name in the hierarchy (not search). */
async function openFromHierarchy(page: Page, name: string) {
	await switchToHierarchy(page);
	const button = page.getByRole('button', { name, exact: true }).first();
	await expect(button).toBeVisible({ timeout: 15000 });
	await button.click();
}

/** The hierarchy row (expand button + name button) for an artifact. */
const hierarchyRow = (page: Page, name: string) =>
	page
		.locator('osee-artifact-hierarchy')
		.getByRole('button', { name, exact: true })
		.first()
		.locator('..');

const colorOf = (page: Page, name: string) =>
	hierarchyRow(page, name).evaluate((el) => getComputedStyle(el).color);

test.describe('Tab URL state', () => {
	test.describe.configure({ mode: 'serial' });

	test.beforeAll(async ({ browser, request }) => {
		branchAId = await createBranchViaApi(request, BRANCH_A);
		branchBId = await createBranchViaApi(request, BRANCH_B);
		const page = await browser.newPage();
		await openBranch(page, BRANCH_A);
		await createArtifact(page, SHARED_FOLDER, PARENT, 'Folder');
		await createArtifact(page, SHARED_FOLDER, CHILD);
		await page.close();
	});

	test.afterAll(async ({ request }) => {
		await purgeBranchViaApi(request, branchAId);
		await purgeBranchViaApi(request, branchBId);
	});

	test('writes open tabs to the URL and restores them on reload', async ({
		page,
	}) => {
		await openBranch(page, BRANCH_A);
		await searchAndOpenArtifact(page, PARENT);
		await searchAndOpenArtifact(page, CHILD);
		await expect(tabStrip(page)).toHaveCount(2, { timeout: 15000 });

		const keyPattern = new RegExp(`^a:${branchAId}:\\d+$`);
		await expect.poll(() => tabKeys(page).length).toBe(2);
		const [parentKey, childKey] = tabKeys(page);
		expect(parentKey).toMatch(keyPattern);
		expect(childKey).toMatch(keyPattern);
		expect(parentKey).not.toBe(childKey);
		await expect.poll(() => activeTabKey(page)).toBe(childKey);

		// Selecting another tab updates activeTab.
		await tabStrip(page).filter({ hasText: PARENT }).click();
		await expect.poll(() => activeTabKey(page)).toBe(parentKey);

		await page.reload();
		await expect(tabStrip(page)).toHaveCount(2, { timeout: 20000 });
		await expect(tabStrip(page)).toHaveText(
			[PARENT, CHILD].map((n) => new RegExp(n))
		);
		await expect(page.getByRole('tab', { selected: true })).toContainText(
			PARENT
		);
		expect(tabKeys(page)).toEqual([parentKey, childKey]);
	});

	test('restores tabs for the same artifact on two branches from a link', async ({
		page,
	}) => {
		await openBranch(page, BRANCH_A);
		await openFromHierarchy(page, SHARED_FOLDER);
		await expect.poll(() => tabKeys(page).length).toBe(1);
		const artifactId = tabKeys(page)[0].split(':')[2];

		await page.goto(
			`/ple/artifact/explorer/hierarchy?tab=a:${branchAId}:${artifactId}&tab=a:${branchBId}:${artifactId}&activeTab=a:${branchBId}:${artifactId}`
		);
		await expect(tabStrip(page)).toHaveCount(2, { timeout: 20000 });

		// Each tab keeps its own branch: the active (B) tab first, then A.
		const info = page.locator('osee-artifact-info-panel');
		await switchEditorSection(page, 'Artifact Info');
		await expect(info.getByText(BRANCH_B, { exact: true })).toBeVisible({
			timeout: 15000,
		});
		await expect(info.getByText(branchBId, { exact: true })).toBeVisible();

		await tabStrip(page).first().click();
		await switchEditorSection(page, 'Artifact Info');
		await expect(info.getByText(BRANCH_A, { exact: true })).toBeVisible({
			timeout: 15000,
		});
		await expect(info.getByText(branchAId, { exact: true })).toBeVisible();
	});

	test('removes tab params from the URL when every tab is closed', async ({
		page,
	}) => {
		await openBranch(page, BRANCH_A);
		await searchAndOpenArtifact(page, PARENT);
		await expect.poll(() => tabKeys(page).length).toBe(1);

		await page.getByRole('button', { name: 'Close tab' }).first().click();
		await expect(
			page.getByText('Select an artifact from the hierarchy to begin')
		).toBeVisible();
		await expect.poll(() => tabKeys(page)).toEqual([]);
		expect(activeTabKey(page)).toBeNull();
		// Unrelated params survive.
		expect(new URL(page.url()).searchParams.get('branchId')).toBe(
			branchAId
		);
	});

	test('opens the valid tabs from a link and reports the ones that cannot load', async ({
		page,
	}) => {
		await openBranch(page, BRANCH_A);
		await searchAndOpenArtifact(page, PARENT);
		await expect.poll(() => tabKeys(page).length).toBe(1);
		const validKey = tabKeys(page)[0];

		// `junk` is malformed (silently ignored); the missing artifact is reported.
		await page.goto(
			`/ple/artifact/explorer/hierarchy?tab=${validKey}&tab=junk&tab=a:${branchAId}:999999999`
		);
		await expect(tabStrip(page)).toHaveCount(1, { timeout: 20000 });
		await expect(tabStrip(page)).toContainText(PARENT);
		await expect(
			page.getByText('1 tab(s) from the link could not be opened').first()
		).toBeVisible({ timeout: 15000 });
		await expect.poll(() => tabKeys(page)).toEqual([validKey]);
	});

	test('drops tab params when leaving the explorer and restores them on Back', async ({
		page,
	}) => {
		await openBranch(page, BRANCH_A);
		await searchAndOpenArtifact(page, PARENT);
		await expect.poll(() => tabKeys(page).length).toBe(1);
		const key = tabKeys(page)[0];

		// The top nav merges query params into the next URL.
		await page.locator('button').filter({ hasText: 'menu' }).click();
		await expect(page.locator('osee-top-level-navigation')).toBeVisible();
		await page
			.locator('osee-top-level-navigation mat-list-item')
			.filter({ hasText: 'Product Line Engineering' })
			.first()
			.click();
		await page
			.getByRole('link', { name: 'Product Line Engineering Home' })
			.click();

		await expect.poll(() => new URL(page.url()).pathname).toBe('/ple');
		await expect.poll(() => tabKeys(page)).toEqual([]);
		expect(activeTabKey(page)).toBeNull();
		// Shared branch context still carries over.
		expect(new URL(page.url()).searchParams.get('branchId')).toBe(
			branchAId
		);

		await page.goBack();
		await expect(tabStrip(page)).toHaveCount(1, { timeout: 20000 });
		await expect(tabStrip(page)).toContainText(PARENT);
		await expect.poll(() => tabKeys(page)).toEqual([key]);
	});

	test('highlights an open artifact in the hierarchy only on its own branch', async ({
		page,
	}) => {
		await openBranch(page, BRANCH_A);
		await switchToHierarchy(page);
		const unopenedColor = await colorOf(page, SHARED_FOLDER);

		await openFromHierarchy(page, SHARED_FOLDER);
		await expect(tabStrip(page)).toHaveCount(1, { timeout: 15000 });
		await expect
			.poll(() => colorOf(page, SHARED_FOLDER))
			.not.toBe(unopenedColor);

		// Same artifact id exists on B, but the open tab is for A.
		await selectBranch(page, 'Working', BRANCH_B);
		await expect(hierarchyRow(page, SHARED_FOLDER)).toBeVisible({
			timeout: 15000,
		});
		await expect(tabStrip(page)).toHaveCount(1);
		await expect
			.poll(() => colorOf(page, SHARED_FOLDER))
			.toBe(unopenedColor);
	});
});
