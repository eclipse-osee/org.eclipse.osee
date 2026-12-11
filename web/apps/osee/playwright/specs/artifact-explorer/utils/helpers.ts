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
import { expect, Browser, Page } from '@ngx-playwright/test';
import { APIRequestContext } from '@playwright/test';
import { API_BASE, AUTH_HEADER } from '../../../shared/test-config';
import { selectBranch } from '../../../shared/branch-helpers';
export { selectBranch, selectBranchType } from '../../../shared/branch-helpers';

/** SAW_Bld_1 branch ID used as the parent for test working branches. */
const SAW_BLD_1_BRANCH_ID = '3';

/**
 * Create a working branch via the OSEE REST API.
 * Defaults to SAW_Bld_1 as parent. Pass a different parentBranchId for other parents (e.g. '8' for SAW_PL).
 * Returns the new branch ID as a string.
 */
export const createBranchViaApi = async (
	request: APIRequestContext,
	branchName: string,
	parentBranchId: string = SAW_BLD_1_BRANCH_ID,
	branchType: 'working' | 'baseline' = 'working'
): Promise<string> => {
	const response = await request.post(`${API_BASE}/orcs/branches`, {
		data: {
			branchName,
			parentBranch: parentBranchId,
			associatedArtifact: '-1',
			// BranchType ids: 0 = WORKING, 2 = BASELINE.
			branchType: branchType === 'baseline' ? '2' : '0',
			sourceTransaction: { id: '-1', branchId: '-1' },
			mergeBaselineTransaction: { id: '-1', branchId: '-1' },
			creationComment: `Playwright test branch: ${branchName}`,
			mergeAddressingQueryId: '0',
			mergeDestinationBranchId: '-1',
			txCopyBranchType: false,
		},
		headers: {
			...AUTH_HEADER,
			'Content-Type': 'application/json',
		},
	});
	if (response.status() !== 200) {
		const body = await response.text();
		throw new Error(
			`createBranchViaApi failed (${response.status()}): ${body}`
		);
	}
	const body = await response.json();
	return String(body.id);
};

/**
 * Purge (permanently delete) a branch via the OSEE REST API.
 * Silently succeeds if the branch was already deleted.
 */
export const purgeBranchViaApi = async (
	request: APIRequestContext,
	branchId: string
): Promise<void> => {
	const response = await request.delete(
		`${API_BASE}/orcs/branches/${branchId}`,
		{ headers: AUTH_HEADER }
	);
	expect([200, 404]).toContain(response.status());
};

/**
 * Navigate to the Artifact Explorer page. Retries once on a navigation abort:
 * under parallel workers the dev server can abort an in-flight navigation
 * (ERR_ABORTED), which is transient — a single retry clears it. (The markdown
 * editor spec had this guard inline; centralized here so every explorer spec
 * that navigates is robust to the same contention.)
 */
export const navigateToArtifactExplorer = async (page: Page) => {
	try {
		await page.goto('/ple/artifact/explorer');
	} catch (err) {
		// Only retry a transient navigation abort (another in-flight navigation
		// aborted this one under parallel-worker load). Any other failure — a bad
		// URL, a server error — must surface with its original message, not be
		// masked behind a confusing second-attempt error.
		if (!(err instanceof Error) || !err.message.includes('ERR_ABORTED')) {
			throw err;
		}
		await page.goto('/ple/artifact/explorer');
	}
};

/**
 * Create a working branch off SAW_Bld_1 via the UI.
 * Navigates to artifact explorer, selects baseline, creates branch.
 */
export const createTestBranch = async (page: Page, branchName: string) => {
	await navigateToArtifactExplorer(page);
	await selectBranch(page, 'Baseline', 'SAW_Bld_1');

	await page.getByRole('button', { name: 'Branch Management' }).click();
	await page.getByRole('button', { name: 'Create Branch' }).click();
	await page.getByRole('textbox', { name: 'Branch Name' }).fill(branchName);

	await Promise.all([
		page.waitForResponse(
			(res) => res.url().includes('orcs/branches') && res.status() === 200
		),
		page.getByRole('button', { name: 'Submit' }).click(),
	]);
};

/**
 * Create an artifact via the hierarchy context menu.
 * Assumes the parent artifact is already visible in the hierarchy.
 */
export const createArtifact = async (
	page: Page,
	parentName: string,
	childName: string,
	typeName = 'Software Requirement - Markdown'
) => {
	await page.getByText(parentName, { exact: true }).click({
		button: 'right',
	});
	await page.getByRole('menuitem', { name: 'Create Child Artifact' }).click();

	await page.getByRole('textbox', { name: 'Artifact Name' }).fill(childName);
	await page.getByRole('combobox', { name: 'Artifact Type' }).click();
	await page.getByRole('combobox', { name: 'Artifact Type' }).fill(typeName);
	await page.getByRole('option', { name: typeName }).first().click();

	await Promise.all([
		page.waitForResponse(
			(res) => res.url().includes('orcs/txs') && res.status() === 200
		),
		page.getByRole('button', { name: 'Create', exact: true }).click(),
	]);
};

/**
 * Navigate to artifact explorer, select the given working branch,
 * and wait for hierarchy to load.
 */
export const openBranch = async (page: Page, branchName: string) => {
	await navigateToArtifactExplorer(page);
	await selectBranch(page, 'Working', branchName);
	await expect(
		page.getByText('System Requirements - Markdown', { exact: true })
	).toBeVisible({ timeout: 15000 });
};

/** Ensure the hierarchy section is visible in the left panel. */
export const switchToHierarchy = async (page: Page) => {
	const hierarchyTree = page.locator(
		'osee-artifact-explorer-sidebar osee-artifact-hierarchy'
	);
	if (
		(await hierarchyTree.count()) > 0 &&
		(await hierarchyTree.first().isVisible())
	) {
		return;
	}
	await page.getByRole('button', { name: 'Artifact Hierarchy' }).click();
};

/** Ensure the search section is visible in the left panel. */
export const switchToSearch = async (page: Page) => {
	const searchInput = page.getByLabel('Search for Artifact');
	if (await searchInput.isVisible()) return;
	await page.getByRole('button', { name: 'Artifact Search' }).click();
};

/** Ensure the branch management section is visible in the left panel. */
export const switchToBranchManagement = async (page: Page) => {
	const branchPanel = page.locator('osee-branch-management');
	if (await branchPanel.isVisible()) return;
	await page.getByRole('button', { name: 'Branch Management' }).click();
};

/**
 * Expand an artifact in the hierarchy by clicking its expand icon.
 */
export const expandArtifact = async (page: Page, artifactName: string) => {
	const artifactButton = page
		.getByRole('button', { name: artifactName, exact: true })
		.first();
	await expect(artifactButton).toBeVisible({ timeout: 10000 });
	const row = artifactButton.locator('..');
	await row.locator('button').first().click();
};

/** Search for an artifact by name and click the first result to open it. */
export const searchAndOpenArtifact = async (
	page: Page,
	artifactName: string
) => {
	await switchToSearch(page);
	const searchInput = page.getByRole('textbox', {
		name: 'Search for Artifact',
	});
	await searchInput.click({ force: true });
	await searchInput.fill('');
	await searchInput.type(artifactName);
	await searchInput.press('Enter');

	const resultButton = page
		.locator('osee-artifact-search button')
		.filter({ hasText: artifactName })
		.first();
	await expect(resultButton).toBeVisible({ timeout: 15000 });
	await resultButton.click({ force: true });
};

/** Search for an artifact and use "Show in Hierarchy" from context menu. */
export const searchAndShowInHierarchy = async (
	page: Page,
	artifactName: string
) => {
	await switchToSearch(page);
	const searchInput = page.getByRole('textbox', {
		name: 'Search for Artifact',
	});
	await searchInput.click({ force: true });
	await searchInput.fill('');
	await searchInput.type(artifactName);
	await searchInput.press('Enter');

	const resultButton = page
		.locator('osee-artifact-search button')
		.filter({ hasText: artifactName })
		.first();
	await expect(resultButton).toBeVisible({ timeout: 15000 });
	await resultButton.click({ button: 'right', force: true });
	await page
		.getByRole('menuitem', { name: 'Show in Artifact Hierarchy' })
		.click();
};

/** Switch to a specific editor section. */
export const switchEditorSection = async (
	page: Page,
	section: 'Attributes' | 'Relations' | 'History' | 'Artifact Info'
) => {
	await page.getByRole('button', { name: section }).click();
};

/**
 * @deprecated Use searchAndOpenArtifact instead.
 */
export const searchForArtifact = async (page: Page, artifactName: string) => {
	await searchAndOpenArtifact(page, artifactName);
};

/**
 * Demo users for multi-user real-time tests. The account id is the demo loginId
 * (see framework.core DemoUsers): it is seeded into localStorage so the app
 * authenticates each browser context as that user. Initials are what the
 * presence-avatars component renders.
 */
export const DEMO_USERS = {
	joe: { accountId: '3333', name: 'Joe Smith', initials: 'JS' },
	jason: { accountId: '5555', name: 'Jason Michael', initials: 'JM' },
	/** No admin roles: the plain user whose branch access is granted in tests. */
	kay: { accountId: '4444', name: 'Kay Jones', initials: 'KJ' },
} as const;

/**
 * Opens a page in a fresh browser context authenticated as the given demo user.
 *
 * Demo auth identifies the logged-in user by `osee.account.id` in localStorage
 * (UserHeaderDemoService reads it once at app boot and sends it as the
 * `Authorization: Basic <id>` header). Seeding it via addInitScript BEFORE the
 * app boots makes each context a distinct real user -- so presence ("who ELSE is
 * viewing") and "changed by another user" flows are genuinely exercised, each
 * context holding its own SSE connection.
 *
 * No video here: this is used for short-lived setup pages (create a workflow/branch, then close)
 * whose recording adds no debug value and would not be failure-gated. The two-user test contexts
 * that DO need retain-on-failure video use the `userPage` fixture in
 * `playwright/shared/two-user-fixtures.ts` instead.
 */
export const newUserPage = async (
	browser: Browser,
	user: { accountId: string }
): Promise<Page> => {
	const context = await browser.newContext();
	await context.addInitScript((accountId) => {
		localStorage.setItem('osee.account.id', accountId);
	}, user.accountId);
	return context.newPage();
};
