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
import { Browser, Page } from '@ngx-playwright/test';
import { APIRequestContext } from '@playwright/test';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ATTRIBUTETYPEIDENUM } from '@osee/attributes/constants';
import { ARTIFACTTYPEIDENUM } from '@osee/shared/types/constants';
import { API_BASE, AUTH_HEADER } from '../../../shared/test-config';
import { test, expect } from '../../../shared/two-user-fixtures';
import {
	DEMO_USERS,
	newUserPage,
	createBranchViaApi,
	purgeBranchViaApi,
	createArtifact,
	openBranch,
	searchAndOpenArtifact,
	switchEditorSection,
} from '../utils/helpers';
import {
	waitForPageReadyForSse,
	waitForPresenceHeartbeat,
} from '../../../shared/sse-helpers';

/**
 * Real-time (SSE) behavior for the artifact editor, exercised with two distinct
 * demo users against the live server: cross-user attribute propagation
 * (GET-on-notify), presence, and the conflict banner + resolution dialog. These
 * hit the real SSE socket and server broadcast path that the Vitest unit tests
 * stub out.
 *
 * Each test creates its OWN uniquely-named branch + artifact inside the test and
 * purges it after. There is no shared beforeAll fixture -- that is what makes
 * these safe to run in parallel: Playwright runs beforeAll once per worker, so a
 * shared-branch fixture would be duplicated across workers and make artifact
 * search ambiguous. Self-contained per-test fixtures avoid that entirely.
 */

function nameField(page: Page) {
	return page.locator('osee-focus-lost-input').first().getByRole('textbox');
}

/** Creates a unique branch with one artifact; returns branchId + artifact name. */
async function setupBranchWithArtifact(
	browser: Browser,
	request: APIRequestContext,
	label: string
): Promise<{ branchId: string; branchName: string; artifact: string }> {
	const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
	const branchName = `AE SSE ${label} ${suffix}`;
	const artifact = `AE SSE ${label} Art ${suffix}`;
	const branchId = await createBranchViaApi(request, branchName);

	const page = await newUserPage(browser, DEMO_USERS.joe);
	await openBranch(page, branchName);
	await createArtifact(page, 'System Requirements - Markdown', artifact);
	await page.context().close();

	return { branchId, branchName, artifact };
}

async function openArtifact(page: Page, branchName: string, artifact: string) {
	await openBranch(page, branchName);
	await searchAndOpenArtifact(page, artifact);
	await switchEditorSection(page, 'Attributes');
	await expect(page.getByLabel('Name')).toBeVisible({ timeout: 15000 });
}

/** Fills the Name field and waits for the auto-save transaction to commit. */
async function editNameAndSave(page: Page, value: string) {
	const field = nameField(page);
	await field.click();
	await field.fill(value);
	await Promise.all([
		page.waitForResponse(
			(res) => res.url().includes('orcs/txs') && res.status() === 200
		),
		field.evaluate((el) => el.blur()),
	]);
}

/** Adds one instance of the given attribute type via the Add Attribute dialog and saves. */
async function addAttribute(page: Page, typeFilter: string) {
	await page.getByRole('button', { name: 'Add Attribute' }).click();
	const dialog = page.locator('mat-dialog-container');
	await expect(
		dialog.getByRole('textbox', { name: 'Filter attribute types' })
	).toBeVisible({ timeout: 5000 });
	await dialog
		.getByRole('textbox', { name: 'Filter attribute types' })
		.fill(typeFilter);
	await dialog.locator('mat-checkbox').first().click();
	await Promise.all([
		page.waitForResponse(
			(res) => res.url().includes('orcs/txs') && res.status() === 200
		),
		dialog.getByRole('button', { name: 'Add' }).click(),
	]);
	await expect(dialog).not.toBeVisible();
}

/** Deletes the first deletable attribute instance (delete mode must be on) and saves. */
async function deleteFirstAttributeInstance(page: Page) {
	await page.getByRole('button', { name: 'Toggle Delete Mode' }).click();
	const deleteBtn = page
		.getByRole('button', { name: 'Delete attribute instance' })
		.first();
	await expect(deleteBtn).toBeVisible({ timeout: 5000 });
	await Promise.all([
		page.waitForResponse(
			(res) => res.url().includes('orcs/txs') && res.status() === 200
		),
		deleteBtn.click(),
	]);
}

const fixtureFile = (name: string) =>
	path.resolve(
		path.dirname(fileURLToPath(import.meta.url)),
		'../fixtures',
		name
	);

/** A unique branch with an Image artifact that already stores a 1x1 PNG. */
async function setupBranchWithImage(
	request: APIRequestContext,
	label: string
): Promise<{ branchId: string; branchName: string; artifact: string }> {
	const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
	const branchName = `AE SSE ${label} ${suffix}`;
	// Named like the fixtures, so replacing the file keeps the artifact's name.
	const artifact = 'NativeFileTest';
	const branchId = await createBranchViaApi(request, branchName);
	const response = await request.post(`${API_BASE}/orcs/txs`, {
		data: {
			branch: branchId,
			txComment: 'Playwright: Image artifact with a file',
			createArtifacts: [
				{
					typeId: ARTIFACTTYPEIDENUM.IMAGE,
					name: artifact,
					attributes: [
						{
							typeId: ATTRIBUTETYPEIDENUM.NATIVE_CONTENT,
							value: readFileSync(
								fixtureFile('NativeFileTest.png')
							).toString('base64'),
						},
						{ typeId: ATTRIBUTETYPEIDENUM.EXTENSION, value: 'png' },
					],
				},
			],
		},
		headers: { 'Content-Type': 'application/json', ...AUTH_HEADER },
	});
	expect(response.status()).toBe(200);
	return { branchId, branchName, artifact };
}

/** Natural pixel width of the file preview once it has decoded. */
async function previewWidth(page: Page, fileName: string) {
	const preview = page
		.getByRole('group', { name: 'Native Content' })
		.getByRole('img', { name: `${fileName} preview` });
	await expect(preview).toBeVisible({ timeout: 15000 });
	return preview.evaluate((el: HTMLImageElement) => el.naturalWidth);
}

/** Replaces the file through the editor's Update dialog. */
async function replaceFile(page: Page, file: string) {
	const update = page
		.getByRole('group', { name: 'Native Content' })
		.getByRole('button', { name: 'Update' });
	await expect(update).toBeEnabled();
	await update.click();
	const dialog = page.locator('mat-dialog-container');
	await dialog.locator('input[type="file"]').setInputFiles(fixtureFile(file));
	const submit = dialog.getByRole('button', { name: 'Update' });
	await expect(submit).toBeEnabled();
	await submit.click();
	await expect(dialog).toBeHidden();
}

test.describe('Artifact editor real-time (SSE, two users)', () => {
	// Self-contained tests (own branch+artifact each) -> safe to run in parallel.
	test.describe.configure({ mode: 'parallel' });

	test('an attribute edit by one user propagates to another without a manual refresh', async ({
		browser,
		request,
		userPage,
	}) => {
		const { branchId, branchName, artifact } =
			await setupBranchWithArtifact(browser, request, 'Propagation');
		const joe = await userPage(DEMO_USERS.joe);
		const jason = await userPage(DEMO_USERS.jason);
		try {
			await openArtifact(joe, branchName, artifact);
			await openArtifact(jason, branchName, artifact);

			// Both tabs must be settled AND SSE-connected before Joe mutates: this is
			// GET-on-notify, so if Jason's stream isn't subscribed when Joe's save fires, the
			// attribute_modified notify is never delivered to Jason (there is no replay) and the
			// assertion below can only time out. Gate on readiness, don't act early.
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
			]);

			const renamed = artifact + ' Renamed';
			await editNameAndSave(joe, renamed);

			// Jason receives the change over SSE (GET-on-notify), no reload.
			await expect(
				jason
					.locator('osee-artifact-tab-group')
					.getByText(renamed)
					.first()
			).toBeVisible({ timeout: 20000 });
		} finally {
			// joe/jason contexts are closed (video retained-on-failure) by the userPage fixture.
			await purgeBranchViaApi(request, branchId);
		}
	});

	test('presence shows each user the other viewer of the same artifact', async ({
		browser,
		request,
		userPage,
	}) => {
		// Presence is eventually consistent: an already-present viewer sees a newcomer
		// only via a change-driven push bounded by the 15s heartbeat-interval fallback,
		// stacked on CI-slow connect time. 60s was too tight (avatar rendered right at
		// the old deadline); 120s covers the real worst case.
		test.setTimeout(120000);
		const { branchId, branchName, artifact } =
			await setupBranchWithArtifact(browser, request, 'Presence');
		const joe = await userPage(DEMO_USERS.joe);
		const jason = await userPage(DEMO_USERS.jason);
		try {
			// Start listening for each tab's presence heartbeat BEFORE opening the editor, so we
			// can't miss a heartbeat that fires during/right after open (it goes out ~500ms after
			// the editor registers its watch context, gated on serverReady).
			const joeHeartbeat = waitForPresenceHeartbeat(joe);
			const jasonHeartbeat = waitForPresenceHeartbeat(jason);

			await openArtifact(joe, branchName, artifact);
			await openArtifact(jason, branchName, artifact);

			// The avatar only appears once the OTHER tab's presence has been published to the
			// server and pushed back over SSE. Gate on both tabs (a) being SSE-connected/idle and
			// (b) having actually completed their presence heartbeat POST — the concrete "presence
			// advertised" signal. Waiting on the heartbeat (not just a longer avatar timeout) is
			// what makes this deterministic under CI load.
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
				joeHeartbeat,
				jasonHeartbeat,
			]);

			// A visible avatar is the presence signal (generic id-derived icons, not
			// initials); the current user is filtered out, so it only appears because the
			// other viewer is present. Assert both sides concurrently. The 45s timeout
			// absorbs the 15s heartbeat-interval fallback plus broadcast/render (25s
			// previously tripped right as the avatar rendered).
			await Promise.all([
				expect(
					joe.locator('osee-presence-avatars mat-icon').first()
				).toBeVisible({ timeout: 45000 }),
				expect(
					jason.locator('osee-presence-avatars mat-icon').first()
				).toBeVisible({ timeout: 45000 }),
			]);
		} finally {
			// joe/jason contexts are closed (video retained-on-failure) by the userPage fixture.
			await purgeBranchViaApi(request, branchId);
		}
	});

	test('a concurrent edit raises the conflict banner and can be resolved via the dialog', async ({
		browser,
		request,
		userPage,
	}) => {
		const { branchId, branchName, artifact } =
			await setupBranchWithArtifact(browser, request, 'Conflict');
		const joe = await userPage(DEMO_USERS.joe);
		const jason = await userPage(DEMO_USERS.jason);
		try {
			await openArtifact(joe, branchName, artifact);
			await openArtifact(jason, branchName, artifact);

			// Both tabs must be settled AND SSE-connected before either acts: Jason only raises
			// the conflict banner if he receives Joe's remote attribute_modified over SSE, and
			// GET-on-notify has no replay for an event that arrived before Jason subscribed.
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
			]);

			const joeValue = artifact + ' - Joe saved';

			await test.step('remote change while dirty raises the banner', async () => {
				// Jason edits (dirty) and KEEPS focus so no auto-save-on-blur fires.
				const jasonName = nameField(jason);
				await jasonName.click();
				await jasonName.fill(artifact + ' - Jason unsaved');

				// Joe changes the SAME attribute to a DIFFERENT value and saves.
				await editNameAndSave(joe, joeValue);

				// Jason -- still dirty -- gets the remote change and the banner shows.
				await expect(
					jason.locator('osee-conflict-resolution-banner')
				).toBeVisible({ timeout: 20000 });
			});

			await test.step('resolving via the dialog converges to the server value', async () => {
				await jason
					.getByRole('button', { name: 'Resolve conflicts' })
					.click();

				const dialog = jason.locator(
					'osee-attribute-conflict-resolution-dialog'
				);
				await expect(dialog).toBeVisible({ timeout: 15000 });

				// Default resolution is "Take Server's" (take-theirs).
				await jason
					.getByRole('button', { name: /^Apply Resolution/ })
					.click();

				await expect(
					jason.locator('osee-conflict-resolution-banner')
				).toBeHidden({ timeout: 20000 });
				await expect(nameField(jason)).toHaveValue(joeValue, {
					timeout: 20000,
				});
			});
		} finally {
			// joe/jason contexts are closed (video retained-on-failure) by the userPage fixture.
			await purgeBranchViaApi(request, branchId);
		}
	});

	test('a remote change to a DIFFERENT attribute while in conflict does not reset the dirty editor value', async ({
		browser,
		request,
		userPage,
	}) => {
		// Regression guard for the exact concern raised during the branch/commit
		// rework: while one user has an unsaved edit on attribute A and a conflict is
		// pending, a SECOND remote event (another user changing a DIFFERENT attribute
		// B on the same artifact) must NOT reload the shared resource and clobber the
		// in-progress edit. The parent editor's `hasDirtyEditorsForEntity` guard skips
		// the reload while dirty; this proves it holds across a second, unrelated event.
		test.setTimeout(90000);
		const { branchId, branchName, artifact } =
			await setupBranchWithArtifact(browser, request, 'KeepEdit');
		const joe = await userPage(DEMO_USERS.joe);
		const jason = await userPage(DEMO_USERS.jason);
		try {
			await openArtifact(joe, branchName, artifact);
			await openArtifact(jason, branchName, artifact);
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
			]);

			const jasonUnsaved = artifact + ' - Jason in progress';

			await test.step('Jason starts a dirty Name edit; Joe renames (same attr) to raise the conflict', async () => {
				const jasonName = nameField(jason);
				await jasonName.click();
				await jasonName.fill(jasonUnsaved);

				await editNameAndSave(joe, artifact + ' - Joe first');
				await expect(
					jason.locator('osee-conflict-resolution-banner')
				).toBeVisible({ timeout: 20000 });
			});

			await test.step('Joe changes a DIFFERENT attribute (adds one), firing a second event', async () => {
				// Adding an attribute is an attribute change to a different type than
				// Name; it is a second remote event on the same artifact while Jason is
				// still conflicted.
				await addAttribute(joe, 'CUI Limited');
			});

			await test.step("Jason's in-progress Name value is preserved (not reset) and the banner still shows", async () => {
				// The decisive assertion: Jason's unsaved text must still be there. If
				// the second event had reloaded the shared resource, this would have
				// reverted to a server value.
				await expect(nameField(jason)).toHaveValue(jasonUnsaved, {
					timeout: 20000,
				});
				await expect(
					jason.locator('osee-conflict-resolution-banner')
				).toBeVisible();
			});
		} finally {
			await purgeBranchViaApi(request, branchId);
		}
	});

	test('attribute add, delete, and history updates by one user propagate to another', async ({
		browser,
		request,
		userPage,
	}) => {
		// These behaviors share one setup (a branch + artifact + two open editors) and chain
		// on the same artifact (add an attribute, delete it, observe history grow), so they
		// run as labeled steps in one test rather than three each re-paying that setup (per
		// the perf guidance: consolidate shared-setup steps). Joe acts; Jason observes over SSE.
		test.setTimeout(90000);
		// Label must not contain a word that collides with an editor-section button name
		// (e.g. "History"): switchEditorSection uses getByRole('button', { name }) which
		// substring-matches, and the artifact-name button would otherwise also match.
		const { branchId, branchName, artifact } =
			await setupBranchWithArtifact(browser, request, 'Log');
		const joe = await userPage(DEMO_USERS.joe);
		const jason = await userPage(DEMO_USERS.jason);
		try {
			await openArtifact(joe, branchName, artifact);
			await openArtifact(jason, branchName, artifact);
			// Both tabs must have settled + connected SSE before cross-user steps.
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
			]);

			await test.step('an added attribute appears in the other editor', async () => {
				await expect(jason.getByLabel('CUI Limited')).toHaveCount(0);
				await addAttribute(joe, 'CUI Limited');
				await expect(
					jason.getByLabel('CUI Limited').first()
				).toBeVisible({ timeout: 20000 });
			});

			await test.step('a deleted attribute disappears from the other editor', async () => {
				await deleteFirstAttributeInstance(joe);
				await expect(jason.getByLabel('CUI Limited')).toHaveCount(0, {
					timeout: 20000,
				});
			});

			await test.step('a commit grows the other user open History tab', async () => {
				// Jason watches History; it reloads over SSE (GET-on-notify) via the parent's
				// change counter and gains a new transaction row when Joe commits.
				await switchEditorSection(jason, 'History');
				const historyRows = jason.locator('tbody tr');
				await expect(historyRows.first()).toBeVisible({
					timeout: 20000,
				});
				const initialCount = await historyRows.count();
				await editNameAndSave(joe, artifact + ' Edit');
				await expect
					.poll(() => historyRows.count(), { timeout: 20000 })
					.toBeGreaterThan(initialCount);
			});
		} finally {
			// joe/jason contexts are closed (video retained-on-failure) by the userPage fixture.
			await purgeBranchViaApi(request, branchId);
		}
	});

	test('closing a tab with an unresolved conflict warns, and discards + closes on confirm', async ({
		browser,
		request,
		userPage,
	}) => {
		// Closing a CONFLICTED tab is the one close path that must warn: the held edit
		// cannot auto-save, so closing genuinely discards it. This drives the real
		// two-user conflict (Jason dirty + focused, Joe saves the same attribute), then
		// closes Jason's tab and asserts the confirm() fires and discards on OK.
		const { branchId, branchName, artifact } =
			await setupBranchWithArtifact(browser, request, 'ConflictClose');
		const joe = await userPage(DEMO_USERS.joe);
		const jason = await userPage(DEMO_USERS.jason);
		try {
			await openArtifact(joe, branchName, artifact);
			await openArtifact(jason, branchName, artifact);
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
			]);

			await test.step('raise the conflict on Jason', async () => {
				// Jason edits and KEEPS focus so no auto-save-on-blur fires (stays dirty).
				const jasonName = nameField(jason);
				await jasonName.click();
				await jasonName.fill(artifact + ' - Jason unsaved');

				// Joe changes the SAME attribute and saves -> Jason is now conflicted.
				await editNameAndSave(joe, artifact + ' - Joe saved');
				await expect(
					jason.locator('osee-conflict-resolution-banner')
				).toBeVisible({ timeout: 20000 });
			});

			await test.step('closing the conflicted tab warns; OK discards and closes', async () => {
				// The close must surface a confirm() (not close silently). Capture its
				// message and accept it, which discards the held edit and closes the tab.
				let dialogMessage: string | null = null;
				jason.once('dialog', (d) => {
					dialogMessage = d.message();
					void d.accept();
				});

				await jason.getByLabel('Close tab').first().click();

				// The prompt appeared and named the conflict as the reason.
				await expect
					.poll(() => dialogMessage, { timeout: 10000 })
					.toContain('conflict');

				// On accept, the tab is discarded and closed.
				await expect(
					jason.getByText(
						'Select an artifact from the hierarchy to begin'
					)
				).toBeVisible({ timeout: 15000 });
			});
		} finally {
			// joe/jason contexts are closed (video retained-on-failure) by the userPage fixture.
			await purgeBranchViaApi(request, branchId);
		}
	});

	test('a file save made stale by another user keeps the other user file and recovers', async ({
		request,
		userPage,
	}) => {
		// Jason's upload is held in flight while Joe replaces the same file, so
		// Jason's save carries a stale gamma. The server rejects it with
		// failedGammas (no error, no reload), which must not leave Jason stuck on
		// "Saving..." or overwrite Joe's file.
		test.setTimeout(90000);
		const { branchId, branchName, artifact } = await setupBranchWithImage(
			request,
			'StaleFile'
		);
		const fileName = `${artifact}.png`;
		const joe = await userPage(DEMO_USERS.joe);
		const jason = await userPage(DEMO_USERS.jason);
		try {
			await openArtifact(joe, branchName, artifact);
			await openArtifact(jason, branchName, artifact);
			expect(await previewWidth(joe, fileName)).toBe(1);
			expect(await previewWidth(jason, fileName)).toBe(1);
			// Jason must receive Joe's commit over SSE while his save is in flight.
			await Promise.all([
				waitForPageReadyForSse(joe),
				waitForPageReadyForSse(jason),
			]);

			let releaseJasonSave!: () => void;
			const jasonSaveHeld = new Promise<void>((resolve) => {
				releaseJasonSave = resolve;
			});
			await jason.route('**/orcs/txs*', async (route) => {
				if (route.request().method() === 'POST') {
					await jasonSaveHeld;
				}
				await route.continue();
			});
			const jasonGroup = jason.getByRole('group', {
				name: 'Native Content',
			});

			await test.step('Jason uploads 3x3; his save is held', async () => {
				await replaceFile(jason, '3x3/NativeFileTest.png');
				await expect(jasonGroup.getByText('Saving…')).toBeVisible();
			});

			await test.step('Joe saves 2x2 first; Jason, mid-save, sees a conflict', async () => {
				const joeSaved = joe.waitForResponse(
					(res) =>
						res.url().includes('orcs/txs') &&
						res.request().method() === 'POST'
				);
				await replaceFile(joe, '2x2/NativeFileTest.png');
				expect((await joeSaved).ok()).toBe(true);
				// Jason's in-flight file is an unsaved edit, so the remote change
				// flags a conflict instead of reloading over it.
				await expect(
					jason.locator('osee-conflict-resolution-banner')
				).toBeVisible({ timeout: 20000 });
			});

			await test.step("Jason's stale save is rejected and he sees Joe's file", async () => {
				const jasonSaved = jason.waitForResponse(
					(res) =>
						res.url().includes('orcs/txs') &&
						res.request().method() === 'POST'
				);
				releaseJasonSave();
				const result = await (await jasonSaved).json();
				expect(result.failedGammas?.length ?? 0).toBeGreaterThan(0);

				await expect(
					jason.getByText(
						'The file was changed by someone else, so yours was not saved.',
						{ exact: false }
					)
				).toBeVisible({ timeout: 15000 });
				await expect(jasonGroup.getByText('Saving…')).toBeHidden({
					timeout: 15000,
				});
				await expect
					.poll(() => previewWidth(jason, fileName), {
						timeout: 15000,
					})
					.toBe(2);
				// Joe's file stands; Jason's 3x3 was never stored.
				expect(await previewWidth(joe, fileName)).toBe(2);
			});

			await test.step('discarding the conflict lets Jason update again', async () => {
				const update = jasonGroup.getByRole('button', {
					name: 'Update',
				});
				await expect(update).toBeDisabled();
				await jason
					.getByRole('button', { name: 'Discard local changes' })
					.click();
				await expect(
					jason.locator('osee-conflict-resolution-banner')
				).toBeHidden({ timeout: 20000 });
				await expect(update).toBeEnabled();
				expect(await previewWidth(jason, fileName)).toBe(2);
			});
		} finally {
			// joe/jason contexts are closed (video retained-on-failure) by the userPage fixture.
			await purgeBranchViaApi(request, branchId);
		}
	});
});
