/*********************************************************************
 * Copyright (c) 2023 Boeing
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

import { ArtifactExplorerTabService } from './artifact-explorer-tab.service';
import {
	BranchChangeEventService,
	CurrentBranchInfoService,
} from '@osee/shared/services';
import { of, Subject } from 'rxjs';
import { testBranchInfo } from '@osee/shared/testing';
import { tab } from '../types/artifact-explorer';
import { branchChangeEvent } from '@osee/shared/services/network';

describe('ArtifactExplorerTabService', () => {
	let service: ArtifactExplorerTabService;
	const branchChanges = new Subject<branchChangeEvent>();
	/** Simulates a branch commit arriving via the SSE branch-change stream. */
	const commitBranch = (branchId: string) =>
		branchChanges.next({ branchId, changeType: 'committed' });
	const tab1: tab = {
		tabId: '1',
		tabTitle: 'Test',
		branchId: '12345',
		branchName: 'Test branch',
		viewId: '-1',
		tabType: 'Artifact',
		artifact: {
			id: '1',
			gammaId: '-1',
			name: '',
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
			applicability: {
				id: '-1',
				name: 'Base',
			},
		},
	};
	const tab2: tab = {
		tabId: '2',
		tabTitle: 'Test',
		branchId: '6789',
		branchName: 'Test branch',
		viewId: '-1',
		tabType: 'Artifact',
		artifact: {
			id: '1',
			gammaId: '-1',
			name: '',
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
			applicability: {
				id: '-1',
				name: 'Base',
			},
		},
	};

	beforeEach(() => {
		TestBed.configureTestingModule({
			providers: [
				{
					provide: CurrentBranchInfoService,
					useValue: { currentBranch: of(testBranchInfo) },
				},
				{
					provide: BranchChangeEventService,
					useValue: { branchChanges$: branchChanges.asObservable() },
				},
			],
		});
		service = TestBed.inject(ArtifactExplorerTabService);
	});

	it('should be created', () => {
		expect(service).toBeTruthy();
	});

	it('tab initialization', () => {
		expect(service.Tabs()).toEqual([]);
	});

	describe('removeTabByTabId', () => {
		it('removes only the tab with the matching tabId', () => {
			service.Tabs.set([tab1, tab2]);
			service.removeTabByTabId('1');
			expect(service.Tabs()).toEqual([tab2]);
		});

		it('closes only the clicked tab when the same artifact is open on two branches', () => {
			// tab1 and tab2 share artifact.id '1' on different branches. Removing by
			// tabId must leave the other branch's tab open.
			service.Tabs.set([tab1, tab2]);
			service.removeTabByTabId(tab2.tabId);
			expect(service.Tabs()).toEqual([tab1]);
		});

		it('clamps the selected index after removing the last tab', () => {
			service.Tabs.set([tab1, tab2]);
			service.SelectedIndex = 1;
			service.removeTabByTabId('2');
			expect(service.selectedIndex()).toBe(0);
		});

		it('is a no-op for an unknown tabId', () => {
			service.Tabs.set([tab1, tab2]);
			service.removeTabByTabId('does-not-exist');
			expect(service.Tabs()).toEqual([tab1, tab2]);
		});
	});

	// tab1 and tab2 hold the same artifact id ('1') on branches 12345 and 6789.
	describe('branch-scoped artifact identity', () => {
		beforeEach(() => service.Tabs.set([tab1, tab2]));

		it('reports an artifact open only on its own branch', () => {
			expect(service.isArtifactOpen('12345', '1')).toBe(true);
			expect(service.isArtifactOpen('6789', '1')).toBe(true);
			expect(service.isArtifactOpen('999', '1')).toBe(false);
		});

		it('removeArtifactTab closes only the tab on that branch', () => {
			service.removeArtifactTab('12345', '1');
			expect(service.Tabs()).toEqual([tab2]);
		});

		it('updateTabTitle renames only the tab on that branch', () => {
			service.updateTabTitle('6789', '1', 'Renamed');
			expect(service.Tabs()[0].tabTitle).toBe('Test');
			expect(service.Tabs()[1].tabTitle).toBe('Renamed');
			const renamed = service.Tabs()[1];
			expect(
				renamed.tabType === 'Artifact' && renamed.artifact.name
			).toBe('Renamed');
		});
	});

	describe('Event Tests', () => {
		it('Empty tabs and no branch committed', () => {
			service.Tabs.set([]);
			expect(service.Tabs()).toEqual([]);
		});
		it('Empty tabs and branch committed', () => {
			service.Tabs.set([]);
			expect(service.Tabs()).toEqual([]);
			commitBranch('12345');
			expect(service.Tabs()).toEqual([]);
		});
		it('Existing tabs and branch committed that is not in tab list', () => {
			service.Tabs.set([tab1, tab2]);
			expect(service.Tabs()).toEqual([tab1, tab2]);
			commitBranch('234');
			expect(service.Tabs()).toEqual([tab1, tab2]);
		});
		it('Existing tabs and branch committed that is in tab list(1st)', () => {
			service.Tabs.set([tab1, tab2]);
			expect(service.Tabs()).toEqual([tab1, tab2]);
			commitBranch('12345');
			expect(service.Tabs()).toEqual([tab2]);
		});
		it('Existing tabs and branch committed that is in tab list(2nd)', () => {
			service.Tabs.set([tab1, tab2]);
			expect(service.Tabs()).toEqual([tab1, tab2]);
			commitBranch('6789');
			expect(service.Tabs()).toEqual([tab1]);
		});
		it('Existing tabs and no branch committed', () => {
			service.Tabs.set([tab1, tab2]);
			expect(service.Tabs()).toEqual([tab1, tab2]);
		});
	});
});
