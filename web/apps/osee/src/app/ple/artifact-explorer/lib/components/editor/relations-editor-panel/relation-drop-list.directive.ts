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
import { Directive, inject, OnDestroy, OnInit } from '@angular/core';
import { RelationDropListRegistryService } from '../../../services/relation-drop-list-registry.service';

/** Makes a `cdkDropList` a drop target for artifact drags from the hierarchy and search. */
@Directive({
	selector: '[oseeRelationDropList]',
})
export class RelationDropListDirective implements OnInit, OnDestroy {
	private readonly dropList = inject(CdkDropList, { self: true });
	private readonly registry = inject(RelationDropListRegistryService);

	ngOnInit(): void {
		this.registry.register(this.dropList);
	}

	ngOnDestroy(): void {
		this.registry.unregister(this.dropList);
	}
}
