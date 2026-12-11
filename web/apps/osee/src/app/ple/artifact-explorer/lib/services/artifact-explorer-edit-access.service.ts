/*********************************************************************
 * Copyright (c) 2025 Boeing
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
import { Injectable, Signal, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { UserDataAccountService } from '@osee/auth';
import { BranchAccessService, UiService } from '@osee/shared/services';
import { branchAccessInfo, COMMON_BRANCH_ID } from '@osee/shared/types';
import { UserRoles } from '@osee/shared/types/auth';
import {
	combineLatest,
	distinctUntilChanged,
	map,
	Observable,
	of,
	shareReplay,
	startWith,
	switchMap,
} from 'rxjs';

export type branchAccessState =
	| { loaded: false }
	| { loaded: true; info: branchAccessInfo | undefined };

/**
 * Single source of truth for whether the artifact explorer allows edits on a branch. The server's
 * write permission for the current user is required everywhere. On top of that, the Common branch
 * (which the server leaves open to every user for ATS) is limited to Osee Admins in the explorer.
 * Anything unknown or failed to load is read-only.
 *
 * Access is event-driven: when a branch's access changes, every view reading it updates without
 * a reload (see {@link BranchAccessService.watchEffectiveAccess}).
 */
@Injectable({
	providedIn: 'root',
})
export class ArtifactExplorerEditAccessService {
	private readonly uiService = inject(UiService);
	private readonly branchAccessService = inject(BranchAccessService);

	private readonly isOseeAdmin$ = inject(UserDataAccountService).user.pipe(
		map((user) =>
			user.roles.some((role) => role.id === UserRoles.OSEE_ADMIN)
		),
		distinctUntilChanged()
	);

	/** Empty when `branchId` is editable; otherwise the reason it is not. */
	readOnlyReasonFor$(branchId: string): Observable<string> {
		if (!ArtifactExplorerEditAccessService.isSelectable(branchId)) {
			return of('No branch is selected.');
		}
		return combineLatest([
			this.isOseeAdmin$,
			this.branchAccessService.watchEffectiveAccess(branchId).pipe(
				map((info): branchAccessState => ({ loaded: true, info })),
				startWith<branchAccessState>({ loaded: false })
			),
		]).pipe(
			map(([isAdmin, state]) =>
				ArtifactExplorerEditAccessService.getReadOnlyReason(
					branchId,
					isAdmin,
					state
				)
			),
			distinctUntilChanged()
		);
	}

	/**
	 * Live editability of the branch `branchId` names, e.g. an editor tab's branch, which can
	 * differ from the selected branch. Must be called in an injection context.
	 */
	editableFor(branchId: Signal<string>): Signal<boolean> {
		return toSignal(
			toObservable(branchId).pipe(
				switchMap((id) => this.readOnlyReasonFor$(id)),
				map((reason) => reason === '')
			),
			{ initialValue: false }
		);
	}

	/** Empty when the selected branch is editable; otherwise the reason it is not. */
	readonly readOnlyReason$ = this.uiService.id.pipe(
		switchMap((branchId) => this.readOnlyReasonFor$(branchId)),
		shareReplay({ bufferSize: 1, refCount: true })
	);

	readonly branchEditable$ = this.readOnlyReason$.pipe(
		map((reason) => reason === ''),
		distinctUntilChanged(),
		shareReplay({ bufferSize: 1, refCount: true })
	);

	readonly readOnlyReason = toSignal(this.readOnlyReason$, {
		initialValue: 'Checking branch access.',
	});

	readonly branchEditable = toSignal(this.branchEditable$, {
		initialValue: false,
	});

	static getReadOnlyReason(
		branchId: string,
		isOseeAdmin: boolean,
		state: branchAccessState
	): string {
		if (!state.loaded) {
			return 'Checking branch access.';
		}
		if (!state.info) {
			return 'Branch access could not be determined.';
		}
		if (!state.info.canWrite) {
			return 'You do not have write access to this branch.';
		}
		if (branchId === COMMON_BRANCH_ID && !isOseeAdmin) {
			return 'Only OSEE admins can edit the Common branch.';
		}
		return '';
	}

	private static isSelectable(branchId: string): boolean {
		return branchId !== '' && branchId !== '-1' && branchId !== '0';
	}
}
