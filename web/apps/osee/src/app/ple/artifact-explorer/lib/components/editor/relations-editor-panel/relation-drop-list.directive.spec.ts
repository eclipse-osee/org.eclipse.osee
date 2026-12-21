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
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RelationDropListRegistryService } from '../../../services/relation-drop-list-registry.service';
import { RelationDropListDirective } from './relation-drop-list.directive';

// Both lists deliberately share one id, as the relations editor does.
@Component({
	imports: [CdkDropList, RelationDropListDirective],
	template: `
		@for (side of sides(); track side) {
			<div
				cdkDropList
				id="relationList"
				oseeRelationDropList></div>
		}
	`,
})
class HostComponent {
	readonly sides = signal(['Artifact', 'User']);
}

describe('RelationDropListDirective', () => {
	it('registers every list even when they share an id, and unregisters on destroy', () => {
		const registry = TestBed.inject(RelationDropListRegistryService);
		const fixture = TestBed.createComponent(HostComponent);
		fixture.detectChanges();

		const lists = registry.lists();
		expect(lists).toHaveLength(2);
		expect(lists[0]).not.toBe(lists[1]);

		fixture.componentInstance.sides.set(['Artifact']);
		fixture.detectChanges();
		expect(registry.lists()).toHaveLength(1);

		fixture.destroy();
		expect(registry.lists()).toHaveLength(0);
	});
});
