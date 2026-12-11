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
import { Injectable, signal } from '@angular/core';

/**
 * Tracks the relation-side drop lists currently rendered by the relations editors.
 *
 * Drag sources (hierarchy, search results) connect to these lists by instance.
 * Connecting by id is not an option: every relation side shares one id and CDK
 * resolves a string id to only the first matching list, so every other side
 * (and every other open tab) would silently refuse drops.
 */
@Injectable({
	providedIn: 'root',
})
export class RelationDropListRegistryService {
	private readonly _lists = signal<CdkDropList[]>([]);
	readonly lists = this._lists.asReadonly();

	register(list: CdkDropList): void {
		this._lists.update((lists) =>
			lists.includes(list) ? lists : [...lists, list]
		);
	}

	unregister(list: CdkDropList): void {
		this._lists.update((lists) =>
			lists.filter((existing) => existing !== list)
		);
	}
}
