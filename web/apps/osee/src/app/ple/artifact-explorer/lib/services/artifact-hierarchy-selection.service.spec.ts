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
import { TestBed } from '@angular/core/testing';
import { ArtifactHierarchyArtifactsExpandedService } from './artifact-hierarchy-artifacts-expanded.service';
import { ArtifactHierarchySelectionService } from './artifact-hierarchy-selection.service';

const ROOT = '/197818';

describe('ArtifactHierarchySelectionService', () => {
	let service: ArtifactHierarchySelectionService;
	let expanded: ArtifactHierarchyArtifactsExpandedService;

	beforeEach(() => {
		TestBed.configureTestingModule({});
		service = TestBed.inject(ArtifactHierarchySelectionService);
		expanded = TestBed.inject(ArtifactHierarchyArtifactsExpandedService);
	});

	it('toggles an id in and out and sets the anchor', () => {
		service.toggle('1');
		expect(service.isSelected('1')).toBe(true);
		expect(service.count()).toBe(1);
		service.toggle('1');
		expect(service.isSelected('1')).toBe(false);
		expect(service.count()).toBe(0);
	});

	it('selectSingle replaces the selection', () => {
		service.toggle('1');
		service.toggle('2');
		service.selectSingle('3');
		expect(service.selectedIds()).toEqual(['3']);
	});

	it('clear empties the selection and the anchor', () => {
		service.registerLevel(ROOT, '197818', ['1', '2', '3']);
		service.toggle('1');
		service.clear();
		expect(service.count()).toBe(0);
		service.selectRange('3');
		expect(service.selectedIds()).toEqual(['3']);
	});

	describe('visibleOrder', () => {
		it('lists root children when nothing is expanded', () => {
			service.registerLevel(ROOT, '197818', ['1', '2']);
			service.registerLevel(`${ROOT}/1`, '1', ['11', '12']);
			expect(service.visibleOrder()).toEqual(['1', '2']);
		});

		it('descends into an expanded parent', () => {
			service.registerLevel(ROOT, '197818', ['1', '2']);
			service.registerLevel(`${ROOT}/1`, '1', ['11', '12']);
			expanded.expandArtifact('197818', '1');
			expect(service.visibleOrder()).toEqual(['1', '11', '12', '2']);
		});

		it('does not descend into a parent whose level is not registered', () => {
			service.registerLevel(ROOT, '197818', ['1', '2']);
			expanded.expandArtifact('197818', '1');
			expect(service.visibleOrder()).toEqual(['1', '2']);
		});
	});

	describe('selectRange', () => {
		beforeEach(() => {
			service.registerLevel(ROOT, '197818', ['1', '2', '3']);
			service.registerLevel(`${ROOT}/2`, '2', ['21', '22']);
			expanded.expandArtifact('197818', '2');
			// visible: 1, 2, 21, 22, 3
		});

		it('selects across levels from the anchor', () => {
			service.toggle('1');
			service.selectRange('22');
			expect(service.selectedIds()).toEqual(['1', '2', '21', '22']);
		});

		it('selects a reverse range', () => {
			service.toggle('3');
			service.selectRange('2');
			expect(service.selectedIds()).toEqual(['2', '21', '22', '3']);
		});

		it('leaves the anchor unchanged for successive ranges', () => {
			service.toggle('1');
			service.selectRange('2');
			service.selectRange('3');
			expect(service.selectedIds()).toEqual(['1', '2', '21', '22', '3']);
		});

		it('falls back to a single select with no anchor', () => {
			service.selectRange('21');
			expect(service.selectedIds()).toEqual(['21']);
		});

		it('falls back to a single select when an endpoint is not visible', () => {
			service.toggle('1');
			service.selectRange('999');
			expect(service.selectedIds()).toEqual(['999']);
		});
	});

	describe('levels keyed by path', () => {
		it('keeps two live levels for the same artifact id under different keys', () => {
			service.registerLevel(ROOT, '197818', ['1', '2']);
			service.registerLevel(`${ROOT}/1`, '1', ['5']);
			service.registerLevel(`${ROOT}/2`, '2', ['5']);
			// The same artifact (5) is shown under both parents with different children.
			service.registerLevel(`${ROOT}/1/5`, '5', ['51']);
			service.registerLevel(`${ROOT}/2/5`, '5', ['52']);
			expanded.expandArtifact('197818', '1');
			expanded.expandArtifact('197818', '2');
			expanded.expandArtifact('1', '5');
			expanded.expandArtifact('2', '5');
			expect(service.visibleOrder()).toEqual([
				'1',
				'5',
				'51',
				'2',
				'5',
				'52',
			]);
		});

		it('unregistering one level leaves the other intact', () => {
			service.registerLevel(ROOT, '197818', ['1', '2']);
			service.registerLevel(`${ROOT}/1`, '1', ['5']);
			service.registerLevel(`${ROOT}/2`, '2', ['5']);
			service.registerLevel(`${ROOT}/1/5`, '5', ['51']);
			service.registerLevel(`${ROOT}/2/5`, '5', ['52']);
			expanded.expandArtifact('197818', '1');
			expanded.expandArtifact('197818', '2');
			expanded.expandArtifact('1', '5');
			expanded.expandArtifact('2', '5');
			service.unregisterLevel(`${ROOT}/1/5`);
			expect(service.visibleOrder()).toEqual(['1', '5', '2', '5', '52']);
		});

		it('ignores unregistering an unknown key', () => {
			service.registerLevel(ROOT, '197818', ['1']);
			service.unregisterLevel('/nope');
			expect(service.visibleOrder()).toEqual(['1']);
		});
	});
});
