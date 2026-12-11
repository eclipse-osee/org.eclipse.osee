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
	provideHttpClient,
	withInterceptorsFromDi,
} from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { apiURL } from '@osee/environments';
import { permissionEnum } from '@osee/shared/types';
import { MutationService } from '@osee/shared/services/network';
import { Observable, Subject } from 'rxjs';
import { BranchChangeEventService } from '../ui/event/branch-change-event.service';
import { BranchAccessService } from './branch-access.service';

const accessChanged = new Subject<unknown>();
const describedChanges: unknown[] = [];
// Runs the HTTP call and records the local change it would emit, without the SSE readiness gate.
const mutationMock: Partial<MutationService> = {
	mutateAndNotify: <T>(call: Observable<T>, describe: (r: T) => unknown) => {
		describedChanges.push(describe(undefined as T));
		return call;
	},
} as Partial<MutationService>;
const eventsMock = {
	forBranchAndType: () => accessChanged,
	resync$: new Subject<void>(),
};

describe('BranchAccessService', () => {
	let service: BranchAccessService;
	let http: HttpTestingController;

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(withInterceptorsFromDi()),
				provideHttpClientTesting(),
				{ provide: MutationService, useValue: mutationMock },
				{ provide: BranchChangeEventService, useValue: eventsMock },
			],
		});
		service = TestBed.inject(BranchAccessService);
		http = TestBed.inject(HttpTestingController);
	});

	afterEach(() => http.verify());

	it('should get the effective access of the current user', () => {
		service.getEffectiveAccess('10').subscribe();
		const req = http.expectOne(
			`${apiURL}/orcs/branches/10/access/effective`
		);
		expect(req.request.method).toEqual('GET');
		req.flush({
			permission: permissionEnum.READ,
			canWrite: false,
			canModifyAccess: false,
		});
	});

	it('should set an access entry', () => {
		service.setAcl('10', '20', permissionEnum.FULLACCESS).subscribe();
		const req = http.expectOne(
			`${apiURL}/orcs/branches/10/acl/20/FULLACCESS`
		);
		expect(req.request.method).toEqual('PUT');
		req.flush(null);
	});

	it('should remove an access entry', () => {
		service.removeAcl('10', '20').subscribe();
		const req = http.expectOne(`${apiURL}/orcs/branches/10/acl/20`);
		expect(req.request.method).toEqual('DELETE');
		req.flush(null);
	});

	it('should re-read effective access when the branch access changes', () => {
		const seen: unknown[] = [];
		const sub = service
			.watchEffectiveAccess('10')
			.subscribe((a) => seen.push(a));
		const url = `${apiURL}/orcs/branches/10/access/effective`;
		http.expectOne(url).flush({ canWrite: true });

		accessChanged.next({});
		http.expectOne(url).flush({ canWrite: false });
		sub.unsubscribe();

		expect(seen).toEqual([{ canWrite: true }, { canWrite: false }]);
	});

	it('should share one effective-access fetch across watchers of a branch', () => {
		const a = service.watchEffectiveAccess('10').subscribe();
		const b = service.watchEffectiveAccess('10').subscribe();
		http.expectOne(`${apiURL}/orcs/branches/10/access/effective`).flush({});
		a.unsubscribe();
		b.unsubscribe();
	});

	it('should describe ACL writes as an access change on the branch', () => {
		describedChanges.length = 0;
		service.setAcl('10', '20', permissionEnum.READ).subscribe();
		http.expectOne(`${apiURL}/orcs/branches/10/acl/20/READ`).flush(null);
		expect(describedChanges).toEqual([
			{ type: 'branch', branchId: '10', changeType: 'access_changed' },
		]);
	});

	it('should search subjects with the filter', () => {
		service.searchSubjects('adm').subscribe();
		const req = http.expectOne(
			`${apiURL}/orcs/branches/acl-subjects?filter=adm`
		);
		expect(req.request.method).toEqual('GET');
		req.flush([]);
	});
});
