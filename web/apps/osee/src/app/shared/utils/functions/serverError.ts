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

const MAX_ERROR_DETAILS_LENGTH = 300;

/**
 * A short, readable reason for a failed request, for an error popup's details. Server exceptions
 * return the full Java stack trace as the body; only its leading message lines help a user, so
 * stack frames are dropped and the text is capped.
 */
export function summarizeServerError(err: unknown): string {
	const response = err as { error?: unknown; message?: string } | null;
	const body =
		typeof response?.error === 'string' ? response.error.trim() : '';
	if (body === '') {
		return response?.message ?? 'Unknown error';
	}
	const summary = body
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== '' && !line.startsWith('at '))
		.slice(0, 2)
		.join('\n');
	return summary.length > MAX_ERROR_DETAILS_LENGTH
		? `${summary.slice(0, MAX_ERROR_DETAILS_LENGTH)}…`
		: summary;
}
