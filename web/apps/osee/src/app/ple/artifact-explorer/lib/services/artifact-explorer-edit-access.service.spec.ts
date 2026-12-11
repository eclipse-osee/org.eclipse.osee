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
import { TestBed } from '@angular/core/testing';
import { UserDataAccountService } from '@osee/auth';
import { BranchAccessService, UiService } from '@osee/shared/services';
import {
	branchAccessInfo,
	COMMON_BRANCH_ID,
	permissionEnum,
} from '@osee/shared/types';
import { UserRoles } from '@osee/shared/types/auth';
import { BehaviorSubject, of, Subject } from 'rxjs';
import {
	ArtifactExplorerEditAccessService,
	branchAccessState,
} from './artifact-explorer-edit-access.service';

const info = (canWrite: boolean): branchAccessInfo => ({
	permission: canWrite ? permissionEnum.FULLACCESS : permissionEnum.READ,
	canWrite,
	canModifyAccess: false,
});

describe('ArtifactExplorerEditAccessService.getReadOnlyReason', () => {
	const other = '8';
	const loaded = (canWrite: boolean): branchAccessState => ({
		loaded: true,
		info: info(canWrite),
	});
	const reason = (
		branchId: string,
		isAdmin: boolean,
		state: branchAccessState
	) =>
		ArtifactExplorerEditAccessService.getReadOnlyReason(
			branchId,
			isAdmin,
			state
		);

	it('is editable when the server grants write', () => {
		expect(reason(other, false, loaded(true))).toBe('');
	});

	it('is read-only when the server denies write, even for admins', () => {
		expect(reason(other, true, loaded(false))).not.toBe('');
	});

	it('blocks a non-admin on the Common branch', () => {
		expect(reason(COMMON_BRANCH_ID, false, loaded(true))).not.toBe('');
	});

	it('allows an admin on the Common branch', () => {
		expect(reason(COMMON_BRANCH_ID, true, loaded(true))).toBe('');
	});

	it('is read-only while access is still loading', () => {
		expect(reason(other, true, { loaded: false })).not.toBe('');
	});

	it('is read-only when the access lookup failed', () => {
		expect(reason(other, true, { loaded: true, info: undefined })).not.toBe(
			''
		);
	});
});

describe('ArtifactExplorerEditAccessService live updates', () => {
	it('flips editability when the branch access stream re-emits', () => {
		const access = new Subject<branchAccessInfo | undefined>();
		TestBed.configureTestingModule({
			providers: [
				{
					provide: BranchAccessService,
					useValue: { watchEffectiveAccess: () => access },
				},
				{
					provide: UiService,
					useValue: { id: new BehaviorSubject('8') },
				},
				{
					provide: UserDataAccountService,
					useValue: {
						user: of({ roles: [{ id: UserRoles.OSEE_ADMIN }] }),
					},
				},
			],
		});
		const service = TestBed.inject(ArtifactExplorerEditAccessService);
		const seen: boolean[] = [];
		const sub = service.branchEditable$.subscribe((e) => seen.push(e));

		access.next(info(true));
		access.next(info(false));
		access.next(info(true));
		sub.unsubscribe();

		// false while loading, then each access change applies with no reload.
		expect(seen).toEqual([false, true, false, true]);
	});
});
