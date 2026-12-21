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
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { HelpTopicRegistryService } from '@osee/shared/components';
import {
	BranchAccessService,
	BranchRoutedUIService,
	UiService,
} from '@osee/shared/services';
import {
	branchAclEntry,
	branchAclSubject,
	permissionEnum,
} from '@osee/shared/types';
import {
	branchRoutedUiServiceMock,
	MockUserResponse,
} from '@osee/shared/testing';
import { UserDataAccountService } from '@osee/auth';
import { userDataAccountServiceMock } from '@osee/auth/testing';
import { of } from 'rxjs';
import { BranchAccessComponent } from './branch-access.component';

describe('BranchAccessComponent', () => {
	let fixture: ComponentFixture<BranchAccessComponent>;

	beforeEach(async () => {
		await TestBed.configureTestingModule({
			imports: [BranchAccessComponent, NoopAnimationsModule],
			providers: [
				provideRouter([]),
				provideHttpClient(withInterceptorsFromDi()),
				provideHttpClientTesting(),
				{
					provide: BranchRoutedUIService,
					useValue: branchRoutedUiServiceMock,
				},
				{
					provide: UserDataAccountService,
					useValue: userDataAccountServiceMock,
				},
			],
		}).compileComponents();
		fixture = TestBed.createComponent(BranchAccessComponent);
		fixture.detectChanges();
	});

	it('should create', () => {
		expect(fixture.componentInstance).toBeTruthy();
	});

	it('should register its help topic', () => {
		const topic = TestBed.inject(HelpTopicRegistryService).getTopic(
			'branch-access'
		);
		expect(topic?.markdownPath).toBe(
			'assets/help/branch-access/overview.md'
		);
		expect(topic?.sections?.length ?? 0).toBeGreaterThan(0);
	});

	it('should offer a help button', () => {
		const button = (fixture.nativeElement as HTMLElement).querySelector(
			'osee-help-button'
		);
		expect(button).toBeTruthy();
	});
});

describe('BranchAccessComponent adding a subject that already has an entry', () => {
	const ownEntry: branchAclEntry = {
		// The signed-in user (MockUserResponse), so the own-entry warning applies.
		subjectId: '0',
		subjectName: MockUserResponse.name,
		permission: permissionEnum.FULLACCESS,
	};
	const setAcl = vi.fn(() => of(undefined));
	const open = vi.fn(() => ({ afterClosed: () => of(false) }));
	let component: BranchAccessComponent;

	beforeEach(async () => {
		setAcl.mockClear();
		open.mockClear();
		await TestBed.configureTestingModule({
			imports: [BranchAccessComponent, NoopAnimationsModule],
			providers: [
				provideRouter([]),
				provideHttpClient(withInterceptorsFromDi()),
				provideHttpClientTesting(),
				{
					provide: BranchRoutedUIService,
					useValue: branchRoutedUiServiceMock,
				},
				{
					provide: UserDataAccountService,
					useValue: userDataAccountServiceMock,
				},
				{
					provide: BranchAccessService,
					useValue: {
						watchEffectiveAccess: () =>
							of({
								permission: permissionEnum.FULLACCESS,
								canWrite: true,
								canModifyAccess: true,
							}),
						watchAcl: () => of([ownEntry]),
						searchSubjects: () => of([]),
						setAcl,
					},
				},
				{ provide: MatDialog, useValue: { open } },
			],
		}).compileComponents();
		TestBed.inject(UiService).idValue = '10';
		const fixture = TestBed.createComponent(BranchAccessComponent);
		component = fixture.componentInstance;
		fixture.detectChanges();
		await fixture.whenStable();
		const subject: branchAclSubject = {
			id: ownEntry.subjectId,
			name: ownEntry.subjectName,
			group: false,
		};
		component['selectSubject'](subject);
	});

	it('asks before lowering the existing entry instead of overwriting it', () => {
		component['newPermission'].set(permissionEnum.READ);
		component['addEntry']();
		expect(open).toHaveBeenCalledTimes(1);
		expect(setAcl).not.toHaveBeenCalled();
	});

	it('does nothing when the entry already has the chosen permission', () => {
		component['newPermission'].set(permissionEnum.FULLACCESS);
		component['addEntry']();
		expect(open).not.toHaveBeenCalled();
		expect(setAcl).not.toHaveBeenCalled();
	});
});
