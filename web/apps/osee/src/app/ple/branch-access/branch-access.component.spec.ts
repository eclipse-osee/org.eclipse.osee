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
import {
	BranchAccessComponent,
	summarizeServerError,
} from './branch-access.component';

describe('summarizeServerError', () => {
	it('keeps the exception lines of a Java stack trace and drops its frames', () => {
		const body = [
			'java.lang.NullPointerException',
			'',
			'   "Cannot read field "accessControlListCache" because "this.cache" is null"',
			'',
			'   at org.eclipse.osee.orcs.core.internal.access.AccessStoreOperations.setPermission(AccessStoreOperations.java:67)',
			'   at org.eclipse.osee.framework.core.access.AbstractAccessControlService.setPermission(AbstractAccessControlService.java:176)',
		].join('\n');
		expect(summarizeServerError({ error: body })).toBe(
			'java.lang.NullPointerException\n"Cannot read field "accessControlListCache" because "this.cache" is null"'
		);
	});

	it('caps a very long message', () => {
		const summary = summarizeServerError({ error: 'x'.repeat(5000) });
		expect(summary.length).toBeLessThanOrEqual(301);
	});

	it('falls back to the client message when there is no text body', () => {
		expect(
			summarizeServerError({ error: null, message: 'Http failure' })
		).toBe('Http failure');
		expect(summarizeServerError({})).toBe('Unknown error');
	});
});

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
