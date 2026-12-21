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
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
	BranchChangeEventService,
	BranchInfoService,
	CurrentBranchInfoService,
	UiService,
} from '@osee/shared/services';
import { testBranchInfo } from '@osee/shared/testing';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import { branch } from '@osee/shared/types';
import { artifactTab } from '../types/artifact-explorer';
import {
	NEVER,
	Observable,
	of,
	Subject,
	switchMap,
	take,
	throwError,
} from 'rxjs';
import { ArtifactExplorerHttpService } from './artifact-explorer-http.service';
import { ArtifactExplorerTabService } from './artifact-explorer-tab.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
	ArtifactExplorerUrlStateService,
	fitTabKeys,
	MAX_URL_TABS,
	RESTORE_TAB_TIMEOUT_MS,
	RESTORE_TOTAL_TIMEOUT_MS,
} from './artifact-explorer-url-state.service';
import { parseTabKey, toTabKey } from './artifact-explorer-tab-key';

const TAB_KEY = 'tab';
/** Mock branches: 3 = baseline, 4 = merge, 5 = committed, 6 = archived; others are live working branches. */
const BRANCH_TYPES: Record<string, string> = { '3': '2', '4': '3' };
const BRANCH_STATES: Record<string, string> = { '5': '2' };

const makeArtifact = (id: `${number}`): artifactWithRelations => ({
	id,
	gammaId: '-1',
	name: `Artifact ${id}`,
	typeId: '1',
	typeName: '',
	icon: {
		icon: '',
		color: 'primary',
		lightShade: '',
		darkShade: '',
		variant: '',
	},
	attributes: [],
	relations: [],
	editable: false,
	operationTypes: [],
	applicability: { id: '-1', name: 'Base' },
});

describe('tab key helpers', () => {
	it('round-trips an artifact tab with a type prefix', () => {
		const ref = {
			tabType: 'Artifact' as const,
			branchId: '570',
			artifactId: '200052',
		};
		expect(toTabKey(ref)).toBe('a:570:200052');
		// The largest real ids (19 digits) are accepted.
		const max = { ...ref, artifactId: '9'.repeat(19) };
		expect(parseTabKey(toTabKey(max))).toEqual(max);
		expect(parseTabKey(toTabKey(ref))).toEqual(ref);
	});

	it('rejects unknown prefixes and malformed payloads', () => {
		for (const raw of [
			'',
			'570:200052',
			'x:570:200052',
			'a:570',
			'a:570:',
			'a::1',
			'a:b:1',
			'a:1:2:3',
			'a:1 :2',
			// Leading zeros would give one artifact two keys.
			'a:570:010',
			'a:0570:10',
			// Longer than any real (64-bit, 19-digit) id.
			`a:570:1${'0'.repeat(19)}`,
			`a:1${'0'.repeat(19)}:10`,
		]) {
			expect(parseTabKey(raw)).toBeUndefined();
		}
	});
});

describe('fitTabKeys', () => {
	it('keeps everything that fits, in order', () => {
		expect(fitTabKeys(['a:1:2', 'a:3:4'], 100)).toEqual({
			kept: ['a:1:2', 'a:3:4'],
			omitted: [],
		});
	});

	it('stops at the tab count limit even when keys are short', () => {
		const keys = Array.from({ length: 5 }, (_, i) => `a:1:${i}`);
		expect(fitTabKeys(keys, 1000, 3)).toEqual({
			kept: keys.slice(0, 3),
			omitted: keys.slice(3),
		});
	});

	it('skips an oversized key but still fits later, smaller ones', () => {
		const big = 't:1:' + '9'.repeat(50);
		// Each key costs its length plus 5 for `&tab=`.
		expect(fitTabKeys(['a:1:2', big, 'a:3:4'], 20)).toEqual({
			kept: ['a:1:2', 'a:3:4'],
			omitted: [big],
		});
	});
});

describe('ArtifactExplorerUrlStateService', () => {
	let tabService: ArtifactExplorerTabService;
	/** The explorer URL only restores Artifact tabs, so these tests read those. */
	const artifactTabs = () =>
		tabService
			.Tabs()
			.filter((t): t is artifactTab => t.tabType === 'Artifact');
	let snackOpen: ReturnType<typeof vi.fn>;
	let navigateByUrl: ReturnType<typeof vi.fn>;
	let getArtifact: ReturnType<typeof vi.fn>;
	let getBranch: ReturnType<typeof vi.fn>;
	let branchTeardown: ReturnType<typeof vi.fn<() => void>>;

	/** Path of the mock router's current URL. */
	let urlPath: string;
	/** Destroying it is the explorer component being destroyed. */
	let explorerInjector: EnvironmentInjector | undefined;
	const destroyExplorer = () => {
		explorerInjector?.destroy();
		explorerInjector = undefined;
	};
	afterEach(destroyExplorer);

	/** When set, artifact loads wait until this subject emits (simulates slow HTTP). */
	let artifactResponseGate: Subject<void> | undefined;
	/** Ids starting with 98 wait for this subject, so they load after the others. */
	let lateResponse: Subject<void>;
	afterEach(() => (artifactResponseGate = undefined));

	/** Creates the explorer's URL service, as entering the explorer does. */
	const createExplorer = () => {
		explorerInjector = createEnvironmentInjector(
			[ArtifactExplorerUrlStateService],
			TestBed.inject(EnvironmentInjector)
		);
		explorerInjector.get(ArtifactExplorerUrlStateService);
		TestBed.tick();
	};

	const setup = (
		query: Record<string, string | string[]>,
		/** Runs before the explorer starts, e.g. to open tabs already in memory. */
		beforeExplorer?: () => void
	) => {
		urlPath = 'ple/artifact/explorer/hierarchy';
		let urlParams: Record<string, unknown> = { branchId: '570', ...query };
		navigateByUrl = vi.fn(
			(tree: { queryParams: Record<string, unknown> }) => {
				urlParams = tree.queryParams;
				return Promise.resolve(true);
			}
		);
		snackOpen = vi.fn();
		lateResponse = new Subject<void>();
		branchTeardown = vi.fn<() => void>();
		const gate = artifactResponseGate;
		getArtifact = vi.fn(
			(_b: string, id: string): Observable<artifactWithRelations> => {
				if (id === '404') {
					return throwError(() => new Error('not found'));
				}
				// Ids starting with 99 never respond (a stalled request).
				if (id.startsWith('99')) {
					return NEVER;
				}
				if (id.startsWith('98')) {
					return lateResponse.pipe(
						take(1),
						switchMap(() => of(makeArtifact(id as `${number}`)))
					);
				}
				const artifact = of(makeArtifact(id as `${number}`));
				return gate
					? gate.pipe(
							take(1),
							switchMap(() => artifact)
						)
					: artifact;
			}
		);
		TestBed.configureTestingModule({
			providers: [
				{
					provide: ActivatedRoute,
					useValue: {
						snapshot: { queryParamMap: convertToParamMap(query) },
					},
				},
				{
					provide: Router,
					// Holds a path + query params: the service reads them via
					// parseUrl(url) and writes params back via navigateByUrl(tree).
					useValue: {
						url: 'current',
						parseUrl: () => ({
							root: {
								children: {
									primary: {
										segments: urlPath
											.split('/')
											.map((path) => ({ path })),
										children: {},
									},
								},
							},
							queryParams: { ...urlParams },
						}),
						navigateByUrl,
						currentNavigation: () => null,
						events: new Subject(),
					},
				},
				{
					provide: ArtifactExplorerHttpService,
					useValue: { getartifactWithRelations: getArtifact },
				},
				{
					provide: BranchInfoService,
					useValue: {
						getBranch: (getBranch = vi.fn((id: string) =>
							// Branch 7 never responds; its teardown is recorded.
							id === '7'
								? new Observable<Partial<branch>>(
										() => () => branchTeardown()
									)
								: of({
										id,
										name: `Branch ${id}`,
										branchType: BRANCH_TYPES[id] ?? '0',
										branchState: BRANCH_STATES[id] ?? '1',
										archived: id === '6',
									} as Partial<branch>)
						)),
					},
				},
				{
					provide: CurrentBranchInfoService,
					useValue: { currentBranch: of(testBranchInfo) },
				},
				{
					provide: BranchChangeEventService,
					useValue: { branchChanges$: new Subject() },
				},
				{ provide: MatSnackBar, useValue: { open: snackOpen } },
			],
		});
		tabService = TestBed.inject(ArtifactExplorerTabService);
		beforeExplorer?.();
		createExplorer();
	};

	const lastWrittenParams = () =>
		navigateByUrl.mock.lastCall?.[0].queryParams as Record<string, unknown>;

	it('restores tabs from the URL with per-branch name and editability', () => {
		setup({ tab: ['a:570:10', 'a:3:11'], activeTab: 'a:3:11', view: '-1' });
		const tabs = artifactTabs();
		expect(tabs.map((t) => [t.branchId, t.artifact.id])).toEqual([
			['570', '10'],
			['3', '11'],
		]);
		expect(tabs.map((t) => t.branchName)).toEqual([
			'Branch 570',
			'Branch 3',
		]);
		expect(tabs.map((t) => t.artifact.editable)).toEqual([true, false]);
		expect(tabService.selectedIndex()).toBe(1);
	});

	it('skips duplicate, malformed and unloadable tabs', () => {
		setup({ tab: ['a:570:10', 'a:570:10', 'junk', 'a:570:404'] });
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['10']);
		expect(getArtifact).toHaveBeenCalledTimes(2);
	});

	it('writes open tabs and the active tab to the URL', () => {
		setup({});
		expect(navigateByUrl).not.toHaveBeenCalled();
		tabService.addArtifactTabOnBranch(makeArtifact('10'), '570', '-1');
		tabService.addArtifactTabOnBranch(makeArtifact('11'), '571', '-1');
		TestBed.tick();
		expect(lastWrittenParams()).toEqual({
			branchId: '570',
			tab: ['a:570:10', 'a:571:11'],
			activeTab: 'a:571:11',
		});
		expect(navigateByUrl.mock.lastCall?.[1]).toEqual({ replaceUrl: true });
	});

	it('leaves tabs over the tab limit out of the URL and says so once', () => {
		setup({});
		for (let i = 0; i < MAX_URL_TABS + 10; i++) {
			const id = `1${String(i).padStart(18, '0')}` as `${number}`;
			tabService.addArtifactTabOnBranch(makeArtifact(id), '570', '-1');
		}
		TestBed.tick();
		const written = lastWrittenParams()[TAB_KEY] as string[];
		expect(written.length).toBe(MAX_URL_TABS);
		// The active (last) tab was omitted, so no activeTab is written.
		expect(lastWrittenParams()['activeTab']).toBeUndefined();
		expect(snackOpen).toHaveBeenCalledTimes(1);

		tabService.SelectedIndex = 0;
		TestBed.tick();
		expect(snackOpen).toHaveBeenCalledTimes(1);
	});

	it('drops only tab params when the explorer is left for another page', () => {
		setup({});
		tabService.addArtifactTabOnBranch(makeArtifact('10'), '570', '-1');
		tabService.addArtifactTabOnBranch(makeArtifact('11'), '570', '-1');
		TestBed.tick();
		urlPath = 'ple/messaging/connections';
		destroyExplorer();
		expect(lastWrittenParams()).toEqual({ branchId: '570' });
		// Tabs stay open in memory for when the user comes back.
		expect(artifactTabs()).toHaveLength(2);
	});

	it('keeps tab params when the explorer re-creates itself on its own route', () => {
		setup({});
		tabService.addArtifactTabOnBranch(makeArtifact('10'), '570', '-1');
		TestBed.tick();
		const writes = navigateByUrl.mock.calls.length;
		urlPath = 'ple/artifact/explorer';
		destroyExplorer();
		expect(navigateByUrl.mock.calls.length).toBe(writes);
	});

	it('keeps tabs the user opens while the restore is still loading', () => {
		artifactResponseGate = new Subject<void>();
		setup({ tab: ['a:570:10', 'a:570:11'], activeTab: 'a:570:10' });
		// The user opens one new artifact and one the link also names.
		tabService.addArtifactTabOnBranch(makeArtifact('11'), '570', '-1');
		tabService.addArtifactTabOnBranch(makeArtifact('12'), '570', '-1');
		const userTabIds = artifactTabs().map((t) => t.tabId);

		artifactResponseGate.next();
		artifactResponseGate = undefined;
		TestBed.tick();

		const tabs = artifactTabs();
		expect(tabs.map((t) => t.artifact.id)).toEqual(['10', '11', '12']);
		// The user's own tabs are kept as-is (they may hold edits).
		expect(tabs.slice(1).map((t) => t.tabId)).toEqual(userTabIds);
		// The user's selection wins over the link's activeTab.
		expect(tabs[tabService.selectedIndex()].artifact.id).toBe('12');
	});

	it('falls back to no view when the view param is not a view id', () => {
		setup({ tab: ['a:570:10'], view: 'x;drop' });
		expect(getArtifact).toHaveBeenCalledWith('570', '10', '-1', false);
		expect(artifactTabs()[0].viewId).toBe('-1');
	});

	it('bounds how many tabs a link can load and reports the rest', () => {
		// Short keys: the count limit applies before the length budget would.
		const total = MAX_URL_TABS + 10;
		const keys = Array.from({ length: total }, (_, i) => `a:5:${i + 1}`);
		setup({ tab: keys });
		expect(getArtifact).toHaveBeenCalledTimes(MAX_URL_TABS);
		expect(artifactTabs()).toHaveLength(MAX_URL_TABS);
		expect(TestBed.inject(UiService).errorText.getValue()).toContain(
			`${total - MAX_URL_TABS} tab(s) from the link could not be opened`
		);
	});

	it('treats a tab that never loads as failed and still syncs the URL', () => {
		vi.useFakeTimers();
		try {
			artifactResponseGate = new Subject<void>();
			setup({ tab: ['a:570:10'] });
			expect(artifactTabs()).toHaveLength(0);

			vi.advanceTimersByTime(RESTORE_TAB_TIMEOUT_MS);
			TestBed.tick();
			expect(TestBed.inject(UiService).errorText.getValue()).toContain(
				'1 tab(s) from the link could not be opened'
			);
			// The restore finished, so tab changes reach the URL again.
			tabService.addArtifactTabOnBranch(makeArtifact('11'), '570', '-1');
			TestBed.tick();
			expect(lastWrittenParams()[TAB_KEY]).toEqual(['a:570:11']);
		} finally {
			vi.useRealTimers();
		}
	});

	it('ends the restore at the overall deadline and keeps the tabs that loaded', () => {
		vi.useFakeTimers();
		try {
			// 18 stalled tabs run 6 at a time, so per-tab timeouts alone would
			// end the restore at 3 x RESTORE_TAB_TIMEOUT_MS.
			const stalled = Array.from(
				{ length: 18 },
				(_, i) => `a:570:99${i}`
			);
			setup({ tab: ['a:570:10', ...stalled] });
			expect(RESTORE_TOTAL_TIMEOUT_MS).toBeLessThan(
				3 * RESTORE_TAB_TIMEOUT_MS
			);

			vi.advanceTimersByTime(RESTORE_TOTAL_TIMEOUT_MS);
			TestBed.tick();
			expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['10']);
			expect(TestBed.inject(UiService).errorText.getValue()).toContain(
				'18 tab(s) from the link could not be opened'
			);
		} finally {
			vi.useRealTimers();
		}
	});

	it('shows each restored tab as soon as it loads, in link order', () => {
		setup({
			tab: ['a:570:981', 'a:570:10', 'a:570:990'],
			activeTab: 'a:570:10',
		});
		// 981 is still loading and 990 never responds, but 10 is shown already.
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['10']);
		expect(artifactTabs()[tabService.selectedIndex()].artifact.id).toBe(
			'10'
		);

		lateResponse.next();
		// The late tab goes before 10, as in the link; the selection stays on 10.
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['981', '10']);
		expect(artifactTabs()[tabService.selectedIndex()].artifact.id).toBe(
			'10'
		);
	});

	it('does not bring back a restored tab the user closed while others load', () => {
		setup({ tab: ['a:570:10', 'a:570:981'] });
		const first = artifactTabs()[0];
		tabService.removeTabByTabId(first.tabId);

		lateResponse.next();
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['981']);
	});

	it('fetches each branch once per restore, however many tabs it has', () => {
		setup({ tab: ['a:570:10', 'a:570:11', 'a:570:12', 'a:3:13'] });
		expect(artifactTabs()).toHaveLength(4);
		expect(getBranch).toHaveBeenCalledTimes(2);
		expect(artifactTabs().map((t) => t.branchName)).toEqual([
			'Branch 570',
			'Branch 570',
			'Branch 570',
			'Branch 3',
		]);
	});

	it('cancels a hung branch request once its tabs time out', () => {
		vi.useFakeTimers();
		try {
			setup({ tab: ['a:7:10', 'a:7:11'] });
			expect(getBranch).toHaveBeenCalledTimes(1);
			expect(branchTeardown).not.toHaveBeenCalled();

			vi.advanceTimersByTime(RESTORE_TAB_TIMEOUT_MS);
			expect(branchTeardown).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('keeps the link tabs in the URL when the explorer is left mid-restore', () => {
		setup({ tab: ['a:570:10', 'a:570:990'] });
		urlPath = 'ple/messaging/connections';
		destroyExplorer();
		// Nothing strips the params, so Back can still restore the unloaded tab.
		expect(navigateByUrl).not.toHaveBeenCalled();
	});

	it('loads only the link tabs that are not open yet and keeps the open ones', () => {
		let openTabId = '';
		setup({ tab: ['a:570:10', 'a:570:11'] }, () => {
			tabService.addArtifactTabOnBranch(makeArtifact('10'), '570', '-1');
			openTabId = artifactTabs()[0].tabId;
		});
		expect(getArtifact).toHaveBeenCalledTimes(1);
		expect(getArtifact).toHaveBeenCalledWith('570', '11', '-1', false);
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['10', '11']);
		expect(artifactTabs()[0].tabId).toBe(openTabId);
	});

	it('resumes an interrupted restore when the user comes back', () => {
		setup({ tab: ['a:570:10', 'a:570:981'] });
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['10']);
		// Leave mid-restore, then come back to the same URL.
		urlPath = 'ple/messaging/connections';
		destroyExplorer();
		urlPath = 'ple/artifact/explorer/hierarchy';
		createExplorer();

		lateResponse.next();
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['10', '981']);
	});

	it('restores tabs read-only on baseline, committed or archived branches', () => {
		setup({ tab: ['a:570:10', 'a:3:11', 'a:4:12', 'a:5:13', 'a:6:14'] });
		expect(
			artifactTabs().map((t) => [t.branchId, t.artifact.editable])
		).toEqual([
			['570', true],
			['3', false],
			['4', true],
			['5', false],
			['6', false],
		]);
	});

	it('selects a late activeTab inserted before the selected tab only after render', () => {
		// 981 is the active tab but loads after 10, so it is inserted before it.
		setup({
			tab: ['a:570:981', 'a:570:10'],
			activeTab: 'a:570:981',
		});
		lateResponse.next();
		// The insert alone keeps 10 selected, so MatTabGroup's tab-change
		// handling cannot move the selection to a different tab than the service's.
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['981', '10']);
		expect(artifactTabs()[tabService.selectedIndex()].artifact.id).toBe(
			'10'
		);

		TestBed.tick();
		expect(artifactTabs()[tabService.selectedIndex()].artifact.id).toBe(
			'981'
		);
	});

	it('keeps a selection the user changed while a late activeTab loads', () => {
		setup({
			tab: ['a:570:10', 'a:570:11', 'a:570:981'],
			activeTab: 'a:570:981',
		});
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual(['10', '11']);
		tabService.SelectedIndex = 1;

		lateResponse.next();
		expect(artifactTabs().map((t) => t.artifact.id)).toEqual([
			'10',
			'11',
			'981',
		]);
		expect(artifactTabs()[tabService.selectedIndex()].artifact.id).toBe(
			'11'
		);
	});

	it('selects a late activeTab when the user has not changed the selection', () => {
		setup({
			tab: ['a:570:10', 'a:570:981'],
			activeTab: 'a:570:981',
		});
		lateResponse.next();
		TestBed.tick();
		expect(artifactTabs()[tabService.selectedIndex()].artifact.id).toBe(
			'981'
		);
	});

	it('tolerates a failed URL navigation', async () => {
		setup({});
		navigateByUrl.mockRejectedValueOnce(new Error('navigation failed'));
		tabService.addArtifactTabOnBranch(makeArtifact('10'), '570', '-1');
		TestBed.tick();
		await Promise.resolve();
		expect(navigateByUrl).toHaveBeenCalledTimes(1);
	});

	it('omits activeTab for a single tab and clears params when all close', () => {
		setup({});
		tabService.addArtifactTabOnBranch(makeArtifact('10'), '570', '-1');
		TestBed.tick();
		expect(lastWrittenParams()).toEqual({
			branchId: '570',
			tab: ['a:570:10'],
		});
		tabService.removeTabByTabId(artifactTabs()[0].tabId);
		TestBed.tick();
		expect(lastWrittenParams()).toEqual({ branchId: '570' });
	});
});
