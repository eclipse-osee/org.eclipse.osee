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
import { Routes } from '@angular/router';
import { navigationStructure } from '@osee/layout/routing';
const access = navigationStructure[0].children.find(
	(page) => page.label === 'Branch Access'
);
const routes: Routes = [
	{
		path: '',
		loadChildren: () => import('../artifact-explorer/toolbar.routes'),
		outlet: 'toolbar',
	},
	{
		path: '',
		title: access?.pageTitle,
		loadComponent: () => import('./branch-access.component'),
	},
];
export default routes;
