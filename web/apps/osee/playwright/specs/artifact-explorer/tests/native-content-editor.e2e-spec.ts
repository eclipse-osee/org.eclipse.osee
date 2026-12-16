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
import { test, expect, Locator, Page, Route } from '@ngx-playwright/test';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ARTIFACTTYPEIDENUM } from '@osee/shared/types/constants';
import { API_BASE, AUTH_HEADER } from '../../../shared/test-config';
import {
	createBranchViaApi,
	navigateToArtifactExplorer,
	purgeBranchViaApi,
	searchAndOpenArtifact,
	selectBranch,
} from '../utils/helpers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fixture = (name: string) => path.resolve(__dirname, '../fixtures', name);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];

const nativeContent = (page: Page) =>
	page.getByRole('group', { name: 'Native Content' });

const isSavePost = (url: string, method: string) =>
	url.includes('orcs/txs') && method === 'POST';

/** Picks a file in the open Add/Update File dialog and confirms it. */
const chooseFileInDialog = async (
	page: Page,
	file: string,
	submitLabel: 'Update' | 'Add File'
) => {
	const dialog = page.locator('mat-dialog-container');
	await dialog.locator('input[type="file"]').setInputFiles(fixture(file));
	const submit = dialog.getByRole('button', { name: submitLabel });
	await expect(submit).toBeEnabled();
	await submit.click();
	await expect(dialog).toBeHidden();
};

/** Opens the editor's Update dialog and replaces the file. */
const updateWith = async (page: Page, file: string) => {
	const update = nativeContent(page).getByRole('button', { name: 'Update' });
	await expect(update).toBeEnabled();
	await update.click();
	await expect(
		page.locator('mat-dialog-container').getByText('Current file:')
	).toBeVisible();
	await chooseFileInDialog(page, file, 'Update');
};

/** Natural pixel size of the inline preview once it has decoded. */
const previewSize = async (preview: Locator) => {
	await expect(preview).toBeVisible();
	return preview.evaluate((el: HTMLImageElement) => ({
		width: el.naturalWidth,
		height: el.naturalHeight,
	}));
};

/**
 * Read-only tests against the demo SAWTSR image on a shared branch, so they
 * run in parallel. Tests that save, add or delete a file use their own
 * branch and artifact (see "file lifecycle" below).
 */
test.describe('Native Content Editor', () => {
	test.describe.configure({ mode: 'parallel' });

	const branchName = 'SAW Markdown Requirements Updates';
	const artifactName = 'SAWTSR';
	const fileName = `${artifactName}.png`;

	test.beforeEach(async ({ page }) => {
		await navigateToArtifactExplorer(page);
		await selectBranch(page, 'Working', branchName);
		await searchAndOpenArtifact(page, artifactName);
	});

	const inlinePreview = (page: Page) =>
		nativeContent(page).getByRole('img', { name: `${fileName} preview` });

	test.describe('appearance', () => {
		test('should label the control and show the file name', async ({
			page,
		}) => {
			const group = nativeContent(page);
			await expect(group).toBeVisible();
			await expect(
				group.getByText(fileName, { exact: true })
			).toBeVisible();
			await expect(
				group.getByRole('button', { name: 'Download' })
			).toBeVisible();
			await expect(
				group.getByRole('button', { name: 'Update' })
			).toBeVisible();
			// Auto-saves: no save status or recovery actions while idle.
			await expect(group.getByText('Saving…')).toBeHidden();
			await expect(
				group.getByRole('button', { name: 'Retry' })
			).toBeHidden();
		});
	});

	test.describe('image preview', () => {
		test('should render the stored image by default', async ({ page }) => {
			const image = inlinePreview(page);
			const size = await previewSize(image);
			// A decoded image has natural dimensions; a broken one reports 0.
			expect(size.width).toBeGreaterThan(0);
			expect(size.height).toBeGreaterThan(0);
			await expect(image).toHaveAttribute('src', /^blob:/);

			// Caption shows "<w> × <h> · <size>".
			await expect(
				nativeContent(page).getByText(
					`${size.width} × ${size.height} ·`
				)
			).toBeVisible();
		});

		test('should open a viewer that fits the image and supports zooming', async ({
			page,
		}) => {
			await expect(inlinePreview(page)).toBeVisible();
			const openViewer = nativeContent(page).getByRole('button', {
				name: 'Open Image Viewer',
			});
			await expect(openViewer).toBeVisible();
			await openViewer.click();

			const viewer = page.locator('mat-dialog-container');
			const image = viewer.getByRole('img', { name: fileName });
			const zoomLevel = viewer.getByRole('button', {
				name: 'Zoom Level',
			});
			const fit = viewer.getByRole('button', { name: 'Fit To Screen' });
			await expect(image).toBeVisible();
			await expect(viewer.getByText(fileName)).toBeVisible();

			const readPercent = async () =>
				Number((await zoomLevel.innerText()).match(/(\d+)%/)?.[1]);
			// Rendered width matches the natural width at the shown zoom level.
			const expectRenderedAt = (percent: number) =>
				expect
					.poll(() =>
						image.evaluate(
							(el: HTMLImageElement, p: number) =>
								Math.abs(
									el.getBoundingClientRect().width -
										(el.naturalWidth * p) / 100
								),
							percent
						)
					)
					.toBeLessThanOrEqual(1);
			// The fit settles once the viewport has been measured, so poll.
			const expectFitsInWindow = () =>
				expect
					.poll(() =>
						image.evaluate((el: HTMLImageElement) => {
							const box = el.getBoundingClientRect();
							return (
								box.top >= 0 &&
								box.left >= 0 &&
								box.bottom <= window.innerHeight &&
								box.right <= window.innerWidth
							);
						})
					)
					.toBe(true);

			// Opens fitted: nothing clipped, never upscaled past 100%.
			await expect(fit).toHaveAttribute('aria-pressed', 'true');
			await expectFitsInWindow();
			const fitPercent = await readPercent();
			expect(fitPercent).toBeLessThanOrEqual(100);

			// Toolbar zoom in.
			await viewer.getByRole('button', { name: 'Zoom In' }).click();
			await expect(fit).toHaveAttribute('aria-pressed', 'false');
			const zoomedPercent = await readPercent();
			expect(zoomedPercent).toBeGreaterThan(fitPercent);
			await expectRenderedAt(zoomedPercent);

			// Zoom menu: actual size.
			await zoomLevel.click();
			const actualSize = page.getByRole('menuitem', {
				name: '100% (Actual Size)',
			});
			await expect(actualSize).toBeVisible();
			await actualSize.click();
			await expect(zoomLevel).toContainText('100%');
			await expectRenderedAt(100);

			// Keyboard: back to fit.
			await page.keyboard.press('0');
			await expect(fit).toHaveAttribute('aria-pressed', 'true');
			await expect(zoomLevel).toContainText(`${fitPercent}%`);
			await expectFitsInWindow();

			// Plain wheel over the image zooms in, then back out.
			const box = await image.boundingBox();
			expect(box).not.toBeNull();
			await page.mouse.move(
				box!.x + box!.width / 2,
				box!.y + box!.height / 2
			);
			await page.mouse.wheel(0, -300);
			await expect.poll(readPercent).toBeGreaterThan(fitPercent);
			const wheeledIn = await readPercent();
			await page.mouse.wheel(0, 300);
			await expect.poll(readPercent).toBeLessThan(wheeledIn);

			// Slider: keyboard End/Home jump to the zoom bounds.
			const slider = viewer.getByRole('slider', { name: 'Zoom' });
			await slider.focus();
			await page.keyboard.press('End');
			await expect(zoomLevel).toContainText('800%');
			await expect(slider).toHaveAttribute('aria-valuetext', '800%');
			await expectRenderedAt(800);
			// Drag pans, so the viewport shows no scrollbars even when zoomed.
			const gutters = await viewer
				.getByRole('region', { name: /Image viewport/ })
				.evaluate((el: HTMLElement) => ({
					vertical: el.offsetWidth - el.clientWidth,
					horizontal: el.offsetHeight - el.clientHeight,
				}));
			expect(gutters).toEqual({ vertical: 0, horizontal: 0 });
			await page.keyboard.press('Home');
			await expect
				.poll(readPercent)
				.toBeLessThanOrEqual(Math.min(10, fitPercent));

			await page.keyboard.press('Escape');
			await expect(viewer).toBeHidden();
		});

		test('should close the viewer from its close button', async ({
			page,
		}) => {
			await expect(inlinePreview(page)).toBeVisible();
			const openViewer = nativeContent(page).getByRole('button', {
				name: 'Open Image Viewer',
			});
			await expect(openViewer).toBeVisible();
			await openViewer.click();
			const viewer = page.locator('mat-dialog-container');
			await expect(
				viewer.getByRole('img', { name: fileName })
			).toBeVisible();

			await viewer.getByRole('button', { name: 'Close' }).click();
			await expect(viewer).toBeHidden();
			// The inline preview is untouched after closing.
			await expect(inlinePreview(page)).toBeVisible();
		});
	});

	test.describe('delete mode', () => {
		test('should show a delete button aligned with the other fields', async ({
			page,
		}) => {
			const group = nativeContent(page);
			await expect(group).toBeVisible();
			const deleteFile = page.getByRole('button', {
				name: 'Delete file',
			});
			await expect(deleteFile).toBeHidden();

			await page
				.getByRole('button', { name: 'Toggle Delete Mode' })
				.click();
			await expect(deleteFile).toBeEnabled();

			// Same delete-button column as Name's (always-disabled) button.
			const nameDelete = page.getByRole('button', {
				name: 'Cannot delete Name',
			});
			await expect(nameDelete).toBeVisible();
			const [fileBox, nameBox] = await Promise.all([
				deleteFile.boundingBox(),
				nameDelete.boundingBox(),
			]);
			expect(Math.abs(fileBox!.x - nameBox!.x)).toBeLessThanOrEqual(1);

			// And the editor's right edge lines up with the Name field's.
			const nameField = page
				.locator('osee-persisted-artifact-attribute-editor')
				.first();
			const [groupBox, nameFieldBox] = await Promise.all([
				group.boundingBox(),
				nameField.boundingBox(),
			]);
			expect(
				Math.abs(
					groupBox!.x +
						groupBox!.width -
						(nameFieldBox!.x + nameFieldBox!.width)
				)
			).toBeLessThanOrEqual(1);
		});
	});

	test.describe('update file dialog', () => {
		test('should preview an image before confirming and not save on Cancel', async ({
			page,
		}) => {
			const saves: string[] = [];
			page.on('request', (req) => {
				if (isSavePost(req.url(), req.method())) saves.push(req.url());
			});
			const group = nativeContent(page);
			await group.getByRole('button', { name: 'Update' }).click();
			const dialog = page.locator('mat-dialog-container');
			await expect(
				dialog.getByRole('heading', { name: 'Update File' })
			).toBeVisible();
			await expect(dialog.getByText('Current file:')).toBeVisible();
			await expect(
				dialog.getByText(
					"The artifact takes the new file's name and extension."
				)
			).toBeVisible();

			// Image: previewed in the dialog.
			await dialog
				.locator('input[type="file"]')
				.setInputFiles(fixture('2x2/NativeFileTest.png'));
			const preview = dialog.getByRole('img', {
				name: 'NativeFileTest.png preview',
			});
			expect(await previewSize(preview)).toEqual({ width: 2, height: 2 });
			await expect(
				dialog.getByRole('button', { name: 'Update' })
			).toBeEnabled();

			// Non-image: listed by name with no preview.
			await dialog.getByRole('button', { name: 'Remove File' }).click();
			await dialog
				.locator('input[type="file"]')
				.setInputFiles(fixture('test-upload.txt'));
			await expect(dialog.getByText('test-upload.txt')).toBeVisible();
			await expect(dialog.getByRole('img')).toBeHidden();

			// Cancel saves nothing and leaves the stored file untouched.
			await dialog.getByRole('button', { name: 'Cancel' }).click();
			await expect(dialog).toBeHidden();
			await expect(group.getByText('Saving…')).toBeHidden();
			await expect(
				group.getByText(fileName, { exact: true })
			).toBeVisible();
			expect(saves).toEqual([]);
		});
	});

	test.describe('download', () => {
		test('should download the stored file', async ({ page }) => {
			const downloadButton = nativeContent(page).getByRole('button', {
				name: 'Download',
			});
			await expect(downloadButton).toBeEnabled();

			const downloadPromise = page.waitForEvent('download');
			await downloadButton.click();
			const download = await downloadPromise;

			expect(download.suggestedFilename()).toBe(fileName);
			// The decoded image bytes, not base64 text.
			const bytes = readFileSync(await download.path());
			expect([...bytes.subarray(0, 4)]).toEqual(PNG_SIGNATURE);
		});
	});
});

/**
 * Adds, replaces, saves and deletes a file on a fresh Image artifact. Its own
 * branch keeps every run a real change and leaves the shared demo data alone.
 * Serial: each step builds on the previous file.
 */
test.describe('Native Content Editor file lifecycle', () => {
	test.describe.configure({ mode: 'serial' });

	const branchName = `AE Native File ${Date.now()}`;
	const artifactName = 'NativeFileTest';
	const fileName = `${artifactName}.png`;
	const onePixel = 'NativeFileTest.png';
	const twoPixel = '2x2/NativeFileTest.png';
	let branchId = '';

	test.beforeAll(async ({ request }) => {
		branchId = await createBranchViaApi(request, branchName);
		// An Image artifact with no file yet, so the Add flow can be exercised.
		const response = await request.post(`${API_BASE}/orcs/txs`, {
			data: {
				branch: branchId,
				txComment: 'Playwright: Image artifact without a file',
				createArtifacts: [
					{ typeId: ARTIFACTTYPEIDENUM.IMAGE, name: artifactName },
				],
			},
			headers: { 'Content-Type': 'application/json', ...AUTH_HEADER },
		});
		expect(response.status()).toBe(200);
	});

	test.afterAll(async ({ request }) => {
		await purgeBranchViaApi(request, branchId);
	});

	test.beforeEach(async ({ page }) => {
		await navigateToArtifactExplorer(page);
		await selectBranch(page, 'Working', branchName);
		await searchAndOpenArtifact(page, artifactName);
	});

	const inlinePreview = (page: Page) =>
		nativeContent(page).getByRole('img', { name: `${fileName} preview` });

	test('should add a file through Add Attribute and preview it', async ({
		page,
	}) => {
		await expect(nativeContent(page)).toBeHidden();
		await page.getByRole('button', { name: 'Add Attribute' }).click();
		const addDialog = page.locator('mat-dialog-container');
		const filter = addDialog.getByRole('textbox', {
			name: 'Filter attribute types',
		});
		await expect(filter).toBeVisible();
		// Extension is set from the file, so it is never offered on its own.
		await filter.fill('Extension');
		await expect(
			addDialog.locator('mat-checkbox').filter({ hasText: /^Extension$/ })
		).toHaveCount(0);
		await filter.fill('Native Content');
		const nativeOption = addDialog
			.locator('mat-checkbox')
			.filter({ hasText: 'Native Content' });
		await expect(nativeOption).toBeVisible();
		await nativeOption.click();
		await addDialog.getByRole('button', { name: 'Add' }).click();

		// The file dialog opens worded for adding, not replacing.
		const fileDialog = page.locator('mat-dialog-container');
		await expect(
			fileDialog.getByRole('heading', { name: 'Add File' })
		).toBeVisible();
		await expect(
			fileDialog.getByText(
				'Native Content stores a file on this artifact.'
			)
		).toBeVisible();
		await expect(fileDialog.getByText('Current file:')).toBeHidden();

		const saved = page.waitForResponse((res) =>
			isSavePost(res.url(), res.request().method())
		);
		await chooseFileInDialog(page, onePixel, 'Add File');
		expect((await saved).ok()).toBe(true);

		// The stored bytes decode as the image (base64 decoded on add).
		await expect(
			nativeContent(page).getByText(fileName, { exact: true })
		).toBeVisible();
		expect(await previewSize(inlinePreview(page))).toEqual({
			width: 1,
			height: 1,
		});
	});

	test('should save a replacement on selection, showing it while saving', async ({
		page,
	}) => {
		// Hold the save so the in-flight state can be asserted.
		let releaseSave!: () => void;
		const saveHeld = new Promise<void>((resolve) => {
			releaseSave = resolve;
		});
		await page.route('**/orcs/txs*', async (route) => {
			if (route.request().method() === 'POST') {
				await saveHeld;
			}
			await route.continue();
		});
		expect(await previewSize(inlinePreview(page))).toEqual({
			width: 1,
			height: 1,
		});

		await updateWith(page, twoPixel);

		const group = nativeContent(page);
		await expect(group.getByText('Saving…')).toBeVisible();
		await expect(
			group.getByRole('button', { name: 'Update' })
		).toBeDisabled();
		await expect(
			group.getByRole('button', { name: 'Download' })
		).toBeDisabled();
		// The new 2x2 file is shown at once, not the stored 1x1.
		await expect(group.getByText('2 × 2 ·')).toBeVisible();

		const saved = page.waitForResponse((res) =>
			isSavePost(res.url(), res.request().method())
		);
		releaseSave();
		expect((await saved).ok()).toBe(true);

		await expect(group.getByText('Saving…')).toBeHidden();
		await expect(
			group.getByRole('button', { name: 'Download' })
		).toBeEnabled();
		await expect(
			group.getByRole('button', { name: 'Update' })
		).toBeEnabled();
		expect(await previewSize(inlinePreview(page))).toEqual({
			width: 2,
			height: 2,
		});
	});

	test('should offer discard and retry when a save fails', async ({
		page,
	}) => {
		const failSaves = async (route: Route) => {
			if (route.request().method() === 'POST') {
				await route.fulfill({ status: 500, body: 'save failed' });
				return;
			}
			await route.continue();
		};
		await page.route('**/orcs/txs*', failSaves);
		const group = nativeContent(page);
		expect(await previewSize(inlinePreview(page))).toEqual({
			width: 2,
			height: 2,
		});

		// Discard restores the stored 2x2 file.
		await updateWith(page, onePixel);
		await expect(group.getByText('Save failed.')).toBeVisible();
		await expect(
			group.getByRole('button', { name: 'Download' })
		).toBeDisabled();
		await group.getByRole('button', { name: 'Discard' }).click();
		await expect(group.getByText('Save failed.')).toBeHidden();
		await expect(group.getByRole('button', { name: 'Retry' })).toBeHidden();
		await expect(
			group.getByRole('button', { name: 'Download' })
		).toBeEnabled();
		expect(await previewSize(inlinePreview(page))).toEqual({
			width: 2,
			height: 2,
		});

		// Retry saves the 1x1 file once the server accepts saves again.
		await updateWith(page, onePixel);
		await expect(group.getByText('Save failed.')).toBeVisible();
		await page.unroute('**/orcs/txs*', failSaves);
		const saved = page.waitForResponse((res) =>
			isSavePost(res.url(), res.request().method())
		);
		await group.getByRole('button', { name: 'Retry' }).click();
		expect((await saved).ok()).toBe(true);
		await expect(group.getByText('Save failed.')).toBeHidden();
		await expect(group.getByText('Saving…')).toBeHidden();
		await expect(
			group.getByRole('button', { name: 'Download' })
		).toBeEnabled();
		expect(await previewSize(inlinePreview(page))).toEqual({
			width: 1,
			height: 1,
		});
	});

	test('should delete the file in delete mode', async ({ page }) => {
		await expect(nativeContent(page)).toBeVisible();
		await page.getByRole('button', { name: 'Toggle Delete Mode' }).click();
		const deleteFile = page.getByRole('button', { name: 'Delete file' });
		await expect(deleteFile).toBeEnabled();

		const saved = page.waitForResponse((res) =>
			isSavePost(res.url(), res.request().method())
		);
		await deleteFile.click();
		expect((await saved).ok()).toBe(true);

		await expect(nativeContent(page)).toBeHidden();
		// The file is addable again: Native Content is back in the add dialog.
		await page.getByRole('button', { name: 'Add Attribute' }).click();
		const addDialog = page.locator('mat-dialog-container');
		const filter = addDialog.getByRole('textbox', {
			name: 'Filter attribute types',
		});
		await expect(filter).toBeVisible();
		await filter.fill('Native Content');
		await expect(
			addDialog
				.locator('mat-checkbox')
				.filter({ hasText: 'Native Content' })
		).toBeVisible();
		await addDialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(addDialog).toBeHidden();
	});
});
