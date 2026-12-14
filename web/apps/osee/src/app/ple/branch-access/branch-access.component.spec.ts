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
import { provideRouter } from '@angular/router';
import { HelpTopicRegistryService } from '@osee/shared/components';
import { BranchRoutedUIService } from '@osee/shared/services';
import { branchRoutedUiServiceMock } from '@osee/shared/testing';
import { UserDataAccountService } from '@osee/auth';
import { userDataAccountServiceMock } from '@osee/auth/testing';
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
