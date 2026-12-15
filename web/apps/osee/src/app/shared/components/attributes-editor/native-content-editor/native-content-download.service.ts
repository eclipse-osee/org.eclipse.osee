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
import { Injectable, inject } from '@angular/core';
import { HttpClient, httpResource } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { apiURL } from '@osee/environments';
import { ATTRIBUTETYPEIDENUM } from '@osee/attributes/constants';

/** REST URL of an artifact's native content stream. */
export function nativeContentUrl(branchId: string, artifactId: string): string {
	return `${apiURL}/orcs/branch/${branchId}/artifact/${artifactId}/attribute/type/${ATTRIBUTETYPEIDENUM.NATIVE_CONTENT}`;
}

/** Identifies the content to load. `revision` only forces a refetch. */
export type NativeContentRequest = {
	branchId: string;
	artifactId: string;
	revision?: string;
};

@Injectable({ providedIn: 'root' })
export class NativeContentDownloadService {
	private readonly http = inject(HttpClient);

	/**
	 * Fetches the native content blob for a given artifact on a branch.
	 */
	fetchNativeContent(branchId: string, artifactId: string): Observable<Blob> {
		return this.http.get(nativeContentUrl(branchId, artifactId), {
			responseType: 'blob',
		});
	}

	/**
	 * Native content as a blob resource. It refetches whenever `request`
	 * recomputes, so read a revision signal inside it to force a refresh.
	 * Return `undefined` to stay idle. Call from an injection context.
	 */
	createNativeContentResource(
		request: () => NativeContentRequest | undefined
	) {
		return httpResource.blob(() => {
			const req = request();
			return req
				? { url: nativeContentUrl(req.branchId, req.artifactId) }
				: undefined;
		});
	}

	/**
	 * Downloads the native content as a file with the given name.
	 */
	downloadNativeContent(
		branchId: string,
		artifactId: string,
		fileName: string
	): Observable<void> {
		return this.fetchNativeContent(branchId, artifactId).pipe(
			map((blob) => {
				const href = URL.createObjectURL(blob);
				const anchor = document.createElement('a');
				anchor.href = href;
				anchor.download = fileName;
				anchor.click();
				URL.revokeObjectURL(href);
			})
		);
	}
}
