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
import { ATTRIBUTETYPEIDENUM } from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import { ATTRIBUTETYPEID } from '@osee/attributes/constants';
import { getExtensionChange } from './pick-native-content-file';

describe('getExtensionChange', () => {
	const existing: attribute<string, ATTRIBUTETYPEID> = {
		id: '12',
		name: 'Extension',
		value: 'png',
		typeId: ATTRIBUTETYPEIDENUM.EXTENSION,
		gammaId: '5',
		storeType: 'String',
	};

	it('updates an existing extension that differs', () => {
		expect(getExtensionChange(existing, 'pdf')).toEqual({
			...existing,
			value: 'pdf',
		});
	});

	it('returns null when the extension is unchanged', () => {
		expect(getExtensionChange(existing, 'png')).toBeNull();
	});

	it('adds a new Extension attribute when none exists', () => {
		expect(getExtensionChange(undefined, 'pdf')).toEqual({
			id: '-1',
			name: 'Extension',
			value: 'pdf',
			typeId: ATTRIBUTETYPEIDENUM.EXTENSION,
			gammaId: '-1',
			storeType: 'String',
		});
	});

	it('adds nothing for a file without an extension', () => {
		expect(getExtensionChange(undefined, '')).toBeNull();
	});

	it('clears an existing extension for a file without one', () => {
		expect(getExtensionChange(existing, '')).toEqual({
			...existing,
			value: '',
		});
	});
});
