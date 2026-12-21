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
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { apiURL } from '@osee/environments';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import { Observable } from 'rxjs';

/**
 * Shared loader for a single `artifactWithRelations` by id.
 *
 * Lives in the `artifact-with-relations` feature (not the artifact-explorer lib) so both the
 * explorer and shared components (e.g. the reusable artifact table) can depend on it without
 * creating a shared -> feature dependency.
 */
@Injectable({
	providedIn: 'root',
})
export class ArtifactLoaderService {
	private http = inject(HttpClient);

	getArtifact(
		branchId: string,
		artifactId: string,
		viewId: string,
		includeRelations = false
	): Observable<artifactWithRelations> {
		return this.http.get<artifactWithRelations>(
			`${apiURL}/orcs/branch/${branchId}/artifact/${artifactId}/related/direct`,
			{ params: { viewId: viewId, includeRelations: includeRelations } }
		);
	}
}
