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
import { test, expect } from '../../../shared/two-user-fixtures';
import { waitForPageReadyForSse } from '../../../shared/sse-helpers';
import { openSelectAndChooseOption } from '../../../shared/select-helpers';
import {
	DEMO_USERS,
	createBranchViaApi,
	navigateToArtifactExplorer,
	purgeBranchViaApi,
	selectBranch,
	switchEditorSection,
} from '../utils/helpers';

/**
 * Branch access changes reach an already-open explorer live (SSE `access_changed` branch event,
 * GET-on-notify of the user's effective access) -- no reload.
 *
 * Joe (Osee Access Admin) grants Kay (no admin roles) Write on a baseline branch from the Branch
 * Access page. Kay already has that branch open with an artifact in the editor: it starts read-only
 * (the web treats a baseline with no entries as read-only) and must become editable in place, and
 * the edit must save. The server does not yet enforce branch entries on writes, so this proves
 * the web UI gating only; a "write rejected before the grant" check belongs with that feature.
 *
 * The baseline is created per test and purged after, so its ACL never touches shared demo branches.
 */

/** A top-level folder every SAW_Bld_1 copy contains; renaming it is safe on a throwaway branch. */
const ARTIFACT = 'System Requirements - Markdown';

test.describe('Branch access changes apply live (SSE, two users)', () => {
	let branchId: string | undefined;

	test.afterEach(async ({ request }) => {
		if (branchId) {
			await purgeBranchViaApi(request, branchId);
			branchId = undefined;
		}
	});

	test('granting write on a baseline makes an open read-only editor editable without reload', async ({
		request,
		userPage,
	}) => {
		test.setTimeout(180000);
		const branchName = `AE Access SSE ${Date.now()}`;
		branchId = await createBranchViaApi(
			request,
			branchName,
			undefined,
			'baseline'
		);

		const kay = await userPage(DEMO_USERS.kay);
		const joe = await userPage(DEMO_USERS.joe);
		kay.setDefaultTimeout(20000);
		joe.setDefaultTimeout(20000);

		// Kay opens the baseline and an artifact in the editor.
		await navigateToArtifactExplorer(kay);
		await selectBranch(kay, 'Baseline', branchName);
		const artifactRow = kay.getByRole('button', {
			name: ARTIFACT,
			exact: true,
		});
		await expect(artifactRow).toBeVisible();
		await artifactRow.click();
		await switchEditorSection(kay, 'Attributes');
		const nameInput = kay
			.locator('osee-focus-lost-input')
			.first()
			.getByRole('textbox');
		await expect(nameInput).toHaveValue(ARTIFACT);

		// Precondition: read-only. Asserted, not assumed, so a change in branch defaults fails here.
		await expect(nameInput).toBeDisabled();

		// Joe opens the Branch Access page for the same branch.
		await joe.goto(
			`/ple/branch-access?branchId=${branchId}&branchType=baseline`
		);
		await expect(
			joe.getByText('Your access on this branch:')
		).toBeVisible();

		// GET-on-notify has no replay: Kay must be connected before Joe changes access.
		await waitForPageReadyForSse(kay);
		await waitForPageReadyForSse(joe);

		// Joe grants Kay Write. The search is debounced, so type per character.
		const subjectInput = joe.getByRole('combobox', {
			name: 'User or Group',
		});
		await expect(subjectInput).toBeEnabled();
		await subjectInput.click();
		await subjectInput.pressSequentially(DEMO_USERS.kay.name);
		const kayOption = joe
			.getByRole('option')
			.filter({ hasText: DEMO_USERS.kay.name })
			.first();
		await expect(kayOption).toBeVisible();
		await kayOption.click();
		await openSelectAndChooseOption(
			joe.getByRole('combobox', { name: 'Permission', exact: true }),
			joe.getByRole('option', { name: 'Write', exact: true })
		);
		const addButton = joe.getByRole('button', { name: 'Add', exact: true });
		await expect(addButton).toBeEnabled();
		const granted = joe.waitForResponse(
			(res) =>
				res.url().includes(`/orcs/branches/${branchId}/acl/`) &&
				res.request().method() === 'PUT'
		);
		await addButton.click();
		// Void JAX-RS endpoint: success is 204 No Content, so accept any 2xx.
		expect((await granted).ok()).toBe(true);
		await expect(
			joe.getByRole('cell', { name: DEMO_USERS.kay.name, exact: true })
		).toBeVisible();

		// Kay's already-open editor becomes editable live -- no reload, no reopen.
		await expect(nameInput).toBeEnabled({ timeout: 30000 });

		// And the edit the UI now allows actually saves end to end.
		const renamed = `${ARTIFACT} (Kay)`;
		await nameInput.click();
		await nameInput.fill(renamed);
		await expect(nameInput).toHaveValue(renamed);
		const saved = kay.waitForResponse(
			(res) =>
				res.url().includes('orcs/txs') &&
				res.request().method() === 'POST'
		);
		await nameInput.evaluate((el) => (el as HTMLElement).blur());
		expect((await saved).status()).toBe(200);
		await expect(
			kay.locator('osee-artifact-tab-group').getByText(renamed).first()
		).toBeVisible();
	});
});
