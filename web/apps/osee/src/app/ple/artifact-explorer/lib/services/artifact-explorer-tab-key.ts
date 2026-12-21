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
import { tab } from '../types/artifact-explorer';

/**
 * Serializable identity of a tab: the minimum needed to reopen it. Add a member
 * per tab type; its codec below defines how it appears in the URL.
 */
export type artifactTabRef = {
	tabType: 'Artifact';
	branchId: string;
	artifactId: string;
};
export type tabRef = artifactTabRef;

type tabRefType = tabRef['tabType'];

type tabKeyCodec<T extends tabRef> = {
	/** Short, stable URL prefix. Never reuse or change one; add a new prefix instead. */
	prefix: string;
	encode: (ref: T) => string[];
	decode: (segments: string[]) => T | undefined;
};

/**
 * Canonical ids only (no leading zeros), so one artifact has exactly one key.
 * Ids are 64-bit, so at most 19 digits; longer values never reach the server.
 */
const ID_PATTERN = /^(0|[1-9]\d{0,18})$/;
const isId = (value: string | undefined): value is string =>
	value !== undefined && ID_PATTERN.test(value);

const codecs: {
	[K in tabRefType]: tabKeyCodec<Extract<tabRef, { tabType: K }>>;
} = {
	Artifact: {
		prefix: 'a',
		encode: (ref) => [ref.branchId, ref.artifactId],
		decode: ([branchId, artifactId, ...rest]) =>
			rest.length === 0 && isId(branchId) && isId(artifactId)
				? { tabType: 'Artifact', branchId, artifactId }
				: undefined,
	},
};

const codecsByPrefix = new Map<string, tabKeyCodec<tabRef>>(
	Object.values(codecs).map((codec) => [codec.prefix, codec])
);

/** Key format: `<prefix>:<segment>[:<segment>...]`, e.g. `a:570:200052`. */
const SEPARATOR = ':';

export const toTabKey = (ref: tabRef): string =>
	[codecs[ref.tabType].prefix, ...codecs[ref.tabType].encode(ref)].join(
		SEPARATOR
	);

/** Returns undefined for unknown prefixes or malformed payloads. */
export const parseTabKey = (raw: string): tabRef | undefined => {
	const [prefix, ...segments] = raw.split(SEPARATOR);
	return codecsByPrefix.get(prefix)?.decode(segments);
};

/** Undefined for tabs that are not kept in the URL (e.g. Artifact Table tabs). */
export const toTabRef = (t: tab): tabRef | undefined => {
	switch (t.tabType) {
		case 'Artifact':
			return {
				tabType: 'Artifact',
				branchId: t.branchId,
				artifactId: t.artifact.id,
			};
		case 'ArtifactTable':
			return undefined;
	}
};
