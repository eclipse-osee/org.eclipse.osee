/*********************************************************************
 * Copyright (c) 2024 Boeing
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
import { httpResource } from '@angular/common/http';
import { ArtifactUiService } from '@osee/shared/services';
import { NamedId } from '@osee/shared/types';
import { ATTRIBUTETYPEID } from '@osee/attributes/constants';
import { of } from 'rxjs';

export const artifactUiServiceMock: Partial<ArtifactUiService> = {
	getArtifactTypes(filter: string, excludeAbstract?: boolean) {
		return of([
			{
				id: '1',
				name: 'Artifact Type 1',
			},
			{
				id: '2',
				name: 'Artifact Type 2',
			},
		]);
	},
	getArtifactTypesResource() {
		// An undefined request keeps the resource idle; '' would hit the network.
		return httpResource<NamedId[]>(() => undefined);
	},
	getAttributeTypes(artifactTypes: NamedId[]) {
		return of([
			{
				id: '1',
				name: 'Attribute Type 1',
			},
			{
				id: '2',
				name: 'Attribute Type 2',
			},
		]);
	},
	get allArtifactTypes() {
		return of([
			{
				id: '1' as `${number}`,
				name: 'Artifact Type 1',
			},
			{
				id: '2' as `${number}`,
				name: 'Artifact Type 2',
			},
		]);
	},
	get allAttributeTypes() {
		return of([
			{
				id: '1' as `${number}`,
				name: 'Attribute Type 1',
			},
			{
				id: '2' as `${number}`,
				name: 'Attribute Type 2',
			},
			{
				id: '3' as `${number}`,
				name: 'Attribute Type 3',
			},
		]);
	},
	getArtifactTypeAttributes(artifactTypeId: `${number}`) {
		return of([
			{
				id: '1',
				gammaId: '-1',
				name: 'Test Attribute',
				storeType: 'String',
				typeId: '123' as ATTRIBUTETYPEID,
				value: 'Test value',
			},
		]);
	},
};
