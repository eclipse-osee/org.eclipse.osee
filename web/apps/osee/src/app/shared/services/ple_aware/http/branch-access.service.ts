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
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { apiURL } from '@osee/environments';
import { MutationService } from '@osee/shared/services/network';
import {
	branchAccessInfo,
	branchAclEntry,
	branchAclSubject,
	permissionEnum,
} from '@osee/shared/types';
import {
	catchError,
	EMPTY,
	finalize,
	merge,
	Observable,
	of,
	shareReplay,
	switchMap,
} from 'rxjs';
// Relative, not the barrel: this file is itself exported from '@osee/shared/services'.
import { BranchChangeEventService } from '../ui/event/branch-change-event.service';

@Injectable({
	providedIn: 'root',
})
export class BranchAccessService {
	private readonly http = inject(HttpClient);
	private readonly mutation = inject(MutationService);
	private readonly branchEvents = inject(BranchChangeEventService);

	/** One shared, event-driven fetch per branch, however many views watch it. */
	private readonly effectiveAccessByBranch = new Map<
		string,
		Observable<branchAccessInfo | undefined>
	>();

	private branchUrl(branchId: string) {
		return `${apiURL}/orcs/branches/${encodeURIComponent(branchId)}`;
	}

	/**
	 * Emits once now, then whenever the branch's access changes (any user or tab, including this
	 * one via the local mutation emit) and after an SSE reconnect, which may have missed events.
	 */
	private accessChanges$(branchId: string): Observable<unknown> {
		return merge(
			of(null),
			this.branchEvents.forBranchAndType(branchId, 'access_changed'),
			this.branchEvents.resync$
		);
	}

	getEffectiveAccess(branchId: string) {
		return this.http.get<branchAccessInfo>(
			`${this.branchUrl(branchId)}/access/effective`
		);
	}

	/** The current user's effective access, kept current. `undefined` when it could not be loaded. */
	watchEffectiveAccess(
		branchId: string
	): Observable<branchAccessInfo | undefined> {
		let watch = this.effectiveAccessByBranch.get(branchId);
		if (!watch) {
			watch = this.accessChanges$(branchId).pipe(
				switchMap(() =>
					this.getEffectiveAccess(branchId).pipe(
						catchError(() => of(undefined))
					)
				),
				// Forget the branch once its last watcher leaves, so the map does not grow per branch visited.
				finalize(() => this.effectiveAccessByBranch.delete(branchId)),
				shareReplay({ bufferSize: 1, refCount: true })
			);
			this.effectiveAccessByBranch.set(branchId, watch);
		}
		return watch;
	}

	/**
	 * The branch's ACL entries, kept current. `undefined` when they could not be loaded.
	 * `refresh$` forces a re-read, e.g. to discard an optimistic UI value after a failed change.
	 */
	watchAcl(
		branchId: string,
		refresh$: Observable<unknown> = EMPTY
	): Observable<branchAclEntry[] | undefined> {
		return merge(this.accessChanges$(branchId), refresh$).pipe(
			switchMap(() =>
				this.http
					.get<branchAclEntry[]>(`${this.branchUrl(branchId)}/acl`)
					.pipe(catchError(() => of(undefined)))
			)
		);
	}

	setAcl(branchId: string, subjectId: string, permission: permissionEnum) {
		return this.mutation.mutateAndNotify(
			this.http.put<void>(
				`${this.branchUrl(branchId)}/acl/${encodeURIComponent(subjectId)}/${encodeURIComponent(permission)}`,
				null
			),
			() => this.accessChanged(branchId)
		);
	}

	removeAcl(branchId: string, subjectId: string) {
		return this.mutation.mutateAndNotify(
			this.http.delete<void>(
				`${this.branchUrl(branchId)}/acl/${encodeURIComponent(subjectId)}`
			),
			() => this.accessChanged(branchId)
		);
	}

	searchSubjects(filter: string) {
		return this.http.get<branchAclSubject[]>(
			`${apiURL}/orcs/branches/acl-subjects`,
			{ params: { filter } }
		);
	}

	private accessChanged(branchId: string) {
		return {
			type: 'branch',
			branchId,
			changeType: 'access_changed',
		} as const;
	}
}
