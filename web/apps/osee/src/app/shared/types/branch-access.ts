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
import { permissionEnum } from './branch';

/** Server-enforced access of the current user on one branch. */
export type branchAccessInfo = {
	permission: permissionEnum;
	canWrite: boolean;
	canModifyAccess: boolean;
};

export type branchAclEntry = {
	subjectId: `${number}`;
	subjectName: string;
	permission: permissionEnum;
};

export type branchAclSubject = {
	id: `${number}`;
	name: string;
	group: boolean;
};
