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
import { CdkDropList } from '@angular/cdk/drag-drop';
import { TestBed } from '@angular/core/testing';
import { RelationDropListRegistryService } from './relation-drop-list-registry.service';

describe('RelationDropListRegistryService', () => {
	let service: RelationDropListRegistryService;
	const first = {} as CdkDropList;
	const second = {} as CdkDropList;

	beforeEach(() => {
		service = TestBed.inject(RelationDropListRegistryService);
	});

	it('keeps every registered list, not just the first', () => {
		service.register(first);
		service.register(second);
		expect(service.lists()).toEqual([first, second]);
	});

	it('ignores registering the same list twice', () => {
		service.register(first);
		service.register(first);
		expect(service.lists()).toEqual([first]);
	});

	it('removes only the unregistered list', () => {
		service.register(first);
		service.register(second);
		service.unregister(first);
		expect(service.lists()).toEqual([second]);
	});
});
