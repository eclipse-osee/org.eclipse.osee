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
import {
	afterNextRender,
	computed,
	DestroyRef,
	inject,
	Injectable,
	Injector,
	signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
	ActivatedRoute,
	NavigationCancel,
	NavigationEnd,
	NavigationError,
	NavigationSkipped,
	PRIMARY_OUTLET,
	Router,
	UrlTree,
} from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BranchInfoService, UiService } from '@osee/shared/services';
import { branch } from '@osee/shared/types';
import {
	catchError,
	defer,
	filter,
	finalize,
	forkJoin,
	from,
	map,
	mergeMap,
	Observable,
	of,
	shareReplay,
	switchMap,
	take,
	takeUntil,
	tap,
	timeout,
	timer,
	toArray,
} from 'rxjs';
import { artifactTab, tab } from '../types/artifact-explorer';
import { ArtifactExplorerHttpService } from './artifact-explorer-http.service';
import { ArtifactExplorerTabService } from './artifact-explorer-tab.service';
import {
	artifactTabRef,
	parseTabKey,
	tabRef,
	toTabKey,
	toTabRef,
} from './artifact-explorer-tab-key';

const TAB_PARAM = 'tab';
const ACTIVE_TAB_PARAM = 'activeTab';
/** Route the explorer is mounted at (see `ple.routes.ts`). */
const EXPLORER_PATH = 'ple/artifact/explorer';
/**
 * Proxies and servers commonly reject URLs over ~8 KB; this leaves room for the
 * path and other params. About 200 full-length (19-digit) ids.
 */
export const MAX_TAB_PARAM_LENGTH = 4000;

/**
 * Most tabs one URL holds. Each restored tab costs two requests, so this bounds a
 * link's request fan-out regardless of how short its keys are.
 */
export const MAX_URL_TABS = 50;

/**
 * Keeps keys in tab order while they fit the length budget and the tab count. A
 * key that doesn't fit is skipped, but later, shorter keys can still use the
 * remaining room.
 */
export const fitTabKeys = (
	keys: string[],
	budget: number = MAX_TAB_PARAM_LENGTH,
	maxTabs: number = MAX_URL_TABS
): { kept: string[]; omitted: string[] } => {
	const kept: string[] = [];
	const omitted: string[] = [];
	let used = 0;
	for (const key of keys) {
		// `&tab=` (5 chars) precedes each key once serialized.
		const cost = key.length + 5;
		if (kept.length < maxTabs && used + cost <= budget) {
			kept.push(key);
			used += cost;
		} else {
			omitted.push(key);
		}
	}
	return { kept, omitted };
};
/**
 * `BranchType.BASELINE`. Matches the hierarchy/search rule
 * (`branchType !== 'baseline'`): only baselines are read-only.
 */
const BASELINE_BRANCH_TYPE = '2';
/**
 * `BranchState` CREATED and MODIFIED: the only states a branch can be edited in.
 * The branch id comes from the URL, so a link can name a committed, deleted or
 * archived branch; those restore read-only (the hierarchy only offers live branches).
 */
const EDITABLE_BRANCH_STATES: ReadonlySet<string> = new Set(['0', '1']);
/** Tabs that are not kept in the URL (e.g. Artifact Table tabs) have no key. */
const keyOfTab = (t: tab): string | undefined => {
	const ref = toTabRef(t);
	return ref ? toTabKey(ref) : undefined;
};
/** A view id, or the `-1` "no view" sentinel. Anything else in the URL falls back to `-1`. */
const VIEW_ID_PATTERN = /^(-1|0|[1-9]\d*)$/;
const NO_VIEW = '-1';
/** Concurrent tab loads on restore (each is two requests); matches typical per-host limits. */
const RESTORE_CONCURRENCY = 6;
/** A tab still loading after this counts as failed, so one stall can't block URL sync. */
export const RESTORE_TAB_TIMEOUT_MS = 30000;
/**
 * Deadline for the whole restore. Loads run a few at a time, so per-tab timeouts
 * alone could hold back URL sync for minutes when many tabs stall.
 */
export const RESTORE_TOTAL_TIMEOUT_MS = 60000;

/** State of one in-progress restore. */
type restoreSession = {
	/** Link position of each tab this restore added, by tabId. */
	linkIndexByTabId: Map<string, number>;
	/** Selection right after the last insertion; a later difference is the user's choice. */
	selectedTabId: string | undefined;
	/** Branch lookups by id, so tabs on the same branch share one request. */
	branches: Map<string, Observable<branch>>;
};

/**
 * Mirrors the open tabs into the URL (`?tab=<key>`, repeated per tab, plus
 * `activeTab` when more than one is open) and restores them on load. Key format
 * lives in `artifact-explorer-tab-key.ts`. Provided by the explorer component so
 * it only touches the URL while the explorer is displayed.
 */
@Injectable()
export class ArtifactExplorerUrlStateService {
	private readonly router = inject(Router);
	private readonly route = inject(ActivatedRoute);
	private readonly tabService = inject(ArtifactExplorerTabService);
	private readonly artExpHttpService = inject(ArtifactExplorerHttpService);
	private readonly branchInfoService = inject(BranchInfoService);
	private readonly uiService = inject(UiService);
	private readonly snackBar = inject(MatSnackBar);
	private readonly injector = inject(Injector);

	/** Omitted keys from the last write, so the same omission isn't re-announced. */
	private lastOmitted = '';

	/** URL writes are held back until the initial URL has been applied. */
	private readonly restored = signal(false);

	/** False while a restore is loading or after it was cut off by leaving the page. */
	private restoreCompleted = false;

	/** One entry per open tab; undefined for tabs that are not kept in the URL. */
	private readonly tabKeys = computed(() =>
		this.tabService.Tabs().map((t) => keyOfTab(t))
	);

	private readonly urlState = computed(() =>
		this.restored()
			? {
					keys: this.tabKeys().filter((key) => key !== undefined),
					active: this.tabKeys()[this.tabService.selectedIndex()],
				}
			: undefined
	);

	private readonly _restore = defer(() => this.restoreFromUrl())
		.pipe(
			// Before takeUntilDestroyed, so leaving the page does not count as completing.
			tap({ complete: () => (this.restoreCompleted = true) }),
			finalize(() => this.restored.set(true)),
			takeUntilDestroyed()
		)
		.subscribe();

	private readonly _syncUrl = toObservable(this.urlState)
		.pipe(
			filter((state) => state !== undefined),
			// Writing mid-navigation would base the URL on the previous route.
			switchMap((state) => this.whenRouterIdle().pipe(map(() => state))),
			takeUntilDestroyed()
		)
		.subscribe((state) => this.syncUrl(state.keys, state.active));

	/**
	 * The top nav merges query params into the next page's URL. Branch params are
	 * meant to carry over; tab params are explorer-only, so drop them on leaving.
	 */
	private readonly _clearOnLeave = inject(DestroyRef).onDestroy(() => {
		// Tabs a cut-off restore had not loaded exist only in the URL. Keep them, so
		// Back or a return to the explorer can still open them.
		if (!this.restoreCompleted) {
			return;
		}
		this.whenRouterIdle()
			.pipe(take(1))
			.subscribe(() => this.removeTabParamsOutsideExplorer());
	});

	/**
	 * Opens the tabs named in the URL that are not open yet. Open tabs are kept
	 * as they are (the tab service outlives this component, and they may hold
	 * unsaved edits). This also resumes a restore cut off by leaving the explorer.
	 */
	private restoreFromUrl(): Observable<unknown> {
		const params = this.route.snapshot.queryParamMap;
		// The write budget also bounds a crafted link's request fan-out.
		const { kept, omitted } = fitTabKeys(
			this.uniqueKeys(params.getAll(TAB_PARAM))
		);
		const open = this.tabService.Tabs();
		const session: restoreSession = {
			linkIndexByTabId: new Map(),
			selectedTabId: open[this.tabService.selectedIndex()]?.tabId,
			branches: new Map(),
		};
		// Open tabs the link names keep their link position, so missing ones
		// are inserted around them in link order.
		const linkIndexByKey = new Map(kept.map((key, i) => [key, i]));
		for (const t of open) {
			const tabKey = keyOfTab(t);
			const linkIndex =
				tabKey === undefined ? undefined : linkIndexByKey.get(tabKey);
			if (tabKey !== undefined && linkIndex !== undefined) {
				session.linkIndexByTabId.set(t.tabId, linkIndex);
				linkIndexByKey.delete(tabKey);
			}
		}
		const missing = [...linkIndexByKey].flatMap(([key, linkIndex]) => {
			const ref = parseTabKey(key);
			return ref ? [{ ref, linkIndex }] : [];
		});
		if (missing.length === 0 && omitted.length === 0) {
			return of(undefined);
		}
		const rawView = params.get('view') ?? NO_VIEW;
		const viewId = VIEW_ID_PATTERN.test(rawView) ? rawView : NO_VIEW;
		const activeKey = params.get(ACTIVE_TAB_PARAM);
		return from(missing).pipe(
			mergeMap(
				({ ref, linkIndex }) =>
					this.loadTab(ref, viewId, session).pipe(
						map((loaded) => ({ index: linkIndex, loaded }))
					),
				RESTORE_CONCURRENCY
			),
			// Keeps the tabs loaded by the deadline; the rest count as failed.
			takeUntil(timer(RESTORE_TOTAL_TIMEOUT_MS)),
			// Show each tab as it loads so one slow tab doesn't hide the rest.
			tap(({ index, loaded }) => {
				if (loaded) {
					this.addRestoredTab(loaded, index, session, activeKey);
				}
			}),
			toArray(),
			tap((results) => {
				const loadedCount = results.filter((r) => r.loaded).length;
				const failed = missing.length - loadedCount + omitted.length;
				if (failed > 0) {
					this.uiService.ErrorText = `${failed} tab(s) from the link could not be opened. They may have been deleted, you may not have access, or the link has too many tabs.`;
				}
			})
		);
	}

	/**
	 * Inserts one restored tab in link order, after the restored tabs that come
	 * before it in the link. Tabs the user opened meanwhile are kept as they are
	 * (they may hold edits), and a tab they already opened is not added twice.
	 * The link's `activeTab` is selected only while every open tab is one the
	 * link names and the selection has not changed since the restore started.
	 */
	private addRestoredTab(
		restored: tab,
		linkIndex: number,
		session: restoreSession,
		activeKey: string | null
	) {
		const { linkIndexByTabId } = session;
		const current = this.tabService.Tabs();
		const key = keyOfTab(restored);
		if (key === undefined || current.some((t) => keyOfTab(t) === key)) {
			return;
		}
		let insertAt = 0;
		current.forEach((t, i) => {
			const other = linkIndexByTabId.get(t.tabId);
			if (other !== undefined && other < linkIndex) {
				insertAt = i + 1;
			}
		});
		linkIndexByTabId.set(restored.tabId, linkIndex);
		const next = [
			...current.slice(0, insertAt),
			restored,
			...current.slice(insertAt),
		];
		const selectedNow = current[this.tabService.selectedIndex()]?.tabId;
		const userChoseSelection =
			current.some((t) => !linkIndexByTabId.has(t.tabId)) ||
			(session.selectedTabId !== undefined &&
				selectedNow !== session.selectedTabId);
		// Keep the current selection through the insert. MatTabGroup keeps the
		// previously active tab when the requested index equals the old one, so an
		// insert-and-select in one render can be silently overridden.
		this.tabService.restoreTabs(
			next,
			next.findIndex((t) => t.tabId === selectedNow)
		);
		session.selectedTabId = this.selectedTabId();
		if (
			userChoseSelection ||
			key !== activeKey ||
			session.selectedTabId === restored.tabId
		) {
			return;
		}
		afterNextRender(
			() => {
				// Skip if the user changed the selection before the render.
				if (this.selectedTabId() !== session.selectedTabId) {
					return;
				}
				const index = this.tabService
					.Tabs()
					.findIndex((t) => t.tabId === restored.tabId);
				if (index !== -1) {
					this.tabService.SelectedIndex = index;
					session.selectedTabId = restored.tabId;
				}
			},
			{ injector: this.injector }
		);
	}

	private selectedTabId(): string | undefined {
		return this.tabService.Tabs()[this.tabService.selectedIndex()]?.tabId;
	}

	/** Valid keys from the URL, re-encoded and de-duplicated, in order. */
	private uniqueKeys(rawKeys: string[]): string[] {
		const keys = new Set<string>();
		for (const raw of rawKeys) {
			const ref = parseTabKey(raw);
			if (ref) {
				keys.add(toTabKey(ref));
			}
		}
		return [...keys];
	}

	/** One loader per tab type; a missing case is a compile error. */
	private loadTab(
		ref: tabRef,
		viewId: string,
		session: restoreSession
	): Observable<tab | undefined> {
		switch (ref.tabType) {
			case 'Artifact':
				return this.loadArtifactTab(ref, viewId, session);
		}
	}

	private loadArtifactTab(
		ref: artifactTabRef,
		viewId: string,
		session: restoreSession
	): Observable<artifactTab | undefined> {
		return forkJoin({
			artifact: this.artExpHttpService.getartifactWithRelations(
				ref.branchId,
				ref.artifactId,
				viewId,
				false
			),
			branch: this.getBranchOnce(ref.branchId, session),
		}).pipe(
			take(1),
			timeout({ first: RESTORE_TAB_TIMEOUT_MS }),
			map(({ artifact, branch }) =>
				this.tabService.buildArtifactTab(
					{
						...artifact,
						editable:
							branch.branchType !== BASELINE_BRANCH_TYPE &&
							EDITABLE_BRANCH_STATES.has(branch.branchState) &&
							!branch.archived,
					},
					ref.branchId,
					branch.name,
					viewId
				)
			),
			catchError(() => of(undefined))
		);
	}

	/**
	 * One request per branch per restore; a failed lookup fails every tab on it.
	 * `refCount` cancels a hung request once every tab waiting on it times out.
	 */
	private getBranchOnce(
		branchId: string,
		session: restoreSession
	): Observable<branch> {
		let lookup = session.branches.get(branchId);
		if (!lookup) {
			lookup = this.branchInfoService
				.getBranch(branchId)
				.pipe(shareReplay({ bufferSize: 1, refCount: true }));
			session.branches.set(branchId, lookup);
		}
		return lookup;
	}

	private whenRouterIdle(): Observable<unknown> {
		return defer(() =>
			this.router.currentNavigation()
				? this.router.events.pipe(
						filter(
							(e) =>
								e instanceof NavigationEnd ||
								e instanceof NavigationCancel ||
								e instanceof NavigationError ||
								e instanceof NavigationSkipped
						),
						take(1)
					)
				: of(undefined)
		);
	}

	private removeTabParamsOutsideExplorer() {
		const tree = this.router.parseUrl(this.router.url);
		const segments: string[] = [];
		// Named outlets split the primary path into nested segment groups.
		for (
			let group = tree.root.children[PRIMARY_OUTLET];
			group;
			group = group.children[PRIMARY_OUTLET]
		) {
			segments.push(...group.segments.map((s) => s.path));
		}
		const path = segments.join('/');
		// Also destroyed when the explorer re-creates itself (base path <-> :panel).
		const inExplorer =
			path === EXPLORER_PATH || path.startsWith(`${EXPLORER_PATH}/`);
		const params = { ...tree.queryParams };
		if (
			inExplorer ||
			(!(TAB_PARAM in params) && !(ACTIVE_TAB_PARAM in params))
		) {
			return;
		}
		delete params[TAB_PARAM];
		delete params[ACTIVE_TAB_PARAM];
		tree.queryParams = params;
		this.replaceUrl(tree);
	}

	/**
	 * A failed navigation leaves the old URL in place, which the next write's
	 * no-op check compares against, so the write is retried on the next change.
	 */
	private replaceUrl(tree: UrlTree) {
		this.router
			.navigateByUrl(tree, { replaceUrl: true })
			.catch(() => undefined);
	}

	private syncUrl(keys: string[], active: string | undefined) {
		const { kept, omitted } = fitTabKeys(keys);
		this.notifyOmitted(omitted);
		this.writeUrl(
			kept,
			active !== undefined && kept.includes(active) ? active : undefined
		);
	}

	/** Notifies only when the omitted set changes, not on every URL write. */
	private notifyOmitted(omitted: string[]) {
		const signature = omitted.join('&');
		if (signature === this.lastOmitted) {
			return;
		}
		this.lastOmitted = signature;
		if (omitted.length > 0) {
			this.snackBar.open(
				`${omitted.length} tab(s) don't fit in the page link. They stay open but won't reopen from a shared link or reload.`,
				'Dismiss',
				{ duration: 8000 }
			);
		}
	}

	/**
	 * Uses a parsed URL tree rather than `navigate([])`, which can drop the
	 * toolbar named outlet. `replaceUrl` keeps tab churn out of browser history.
	 */
	private writeUrl(keys: string[], active: string | undefined) {
		const tree = this.router.parseUrl(this.router.url);
		const current = tree.queryParams;
		const currentKeys = ([] as string[]).concat(current[TAB_PARAM] ?? []);
		const nextActive = keys.length > 1 ? active : undefined;
		if (
			currentKeys.join('&') === keys.join('&') &&
			current[ACTIVE_TAB_PARAM] === nextActive
		) {
			return;
		}
		const params = { ...current };
		if (keys.length > 0) {
			params[TAB_PARAM] = keys;
		} else {
			delete params[TAB_PARAM];
		}
		if (nextActive) {
			params[ACTIVE_TAB_PARAM] = nextActive;
		} else {
			delete params[ACTIVE_TAB_PARAM];
		}
		tree.queryParams = params;
		this.replaceUrl(tree);
	}
}
