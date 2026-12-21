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
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, input } from '@angular/core';
import { ArtifactLoaderService } from '@osee/artifact-with-relations/services';
import { artifactWithRelationsMock } from '@osee/artifact-with-relations/testing';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import {
	ArtifactChangeNotificationService,
	ArtifactUiService,
	BranchInfoService,
	UiService,
} from '@osee/shared/services';
import {
	artifactChangeEvent,
	OriginIdService,
	SseEventService,
} from '@osee/shared/services/network';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';
import { HelpButtonComponent } from '../help-drawer/help-button.component';
import { ArtifactTableComponent } from './artifact-table.component';

@Component({ selector: 'osee-help-button', template: '' })
class HelpButtonStubComponent {
	topicId = input<string>();
}

const BRANCH = '99';
const DESCRIPTION_TYPE = '5';
const ROW_ID = '1';
const OTHER_ROW_ID = '2';

const attr = (
	typeId: string,
	name: string,
	value: string
): attribute<string, ATTRIBUTETYPEID> => ({
	id: `${typeId}00` as `${number}`,
	gammaId: '1',
	typeId: typeId as ATTRIBUTETYPEID,
	name,
	value,
});

const makeRow = (
	id: string,
	name: string,
	description: string
): artifactWithRelations => ({
	...artifactWithRelationsMock,
	id: id as `${number}`,
	name,
	typeId: '10' as `${number}`,
	typeName: 'Requirement',
	attributes: [
		attr(ATTRIBUTETYPEIDENUM.NAME, 'Name', name),
		attr(DESCRIPTION_TYPE, 'Description', description),
	],
});

/**
 * Drives the real table with the REAL ArtifactChangeNotificationService (only the SSE transport
 * and the row loader are faked), so the stream wiring between a change and the visible cell is
 * covered end to end. A change is simulated by editing the "server" row map and then delivering
 * the notification a save / another tab / another user would produce.
 */
describe('ArtifactTableComponent live refresh', () => {
	let fixture: ComponentFixture<ArtifactTableComponent>;
	let component: ArtifactTableComponent;
	let serverRows: Map<string, artifactWithRelations>;
	let sseChanges$: Subject<artifactChangeEvent>;
	let reestablished$: Subject<void>;
	let getArtifact: ReturnType<typeof vi.fn>;
	let notifications: ArtifactChangeNotificationService;
	let originId: string;
	let txCounter: number;

	const nextTx = () => `${1000 + txCounter++}`;

	const cellText = (artifactId: string, typeId: string) =>
		(
			component as unknown as {
				cellText: (a: string, t: string) => string | null;
			}
		).cellText(artifactId, typeId);

	const setServerDescription = (id: string, description: string) => {
		const row = serverRows.get(id) as artifactWithRelations;
		serverRows.set(id, {
			...row,
			attributes: row.attributes.map((a) =>
				String(a.typeId) === DESCRIPTION_TYPE
					? {
							...a,
							gammaId: `${Number(a.gammaId) + 1}`,
							value: description,
						}
					: a
			),
		});
	};

	/** Let the 100ms batching window elapse and the refetch + render settle. */
	const flush = () => {
		vi.advanceTimersByTime(150);
		fixture.detectChanges();
		fixture.detectChanges();
	};

	/** What the real server broadcasts for a value edit (strings only, with attribute type ids). */
	const remoteEvent = (
		overrides: Partial<artifactChangeEvent> = {}
	): artifactChangeEvent => ({
		branchId: BRANCH,
		artifactIds: [ROW_ID],
		transactionId: nextTx(),
		userId: 'other-user',
		changeTypes: ['attribute_modified'],
		associatedUsers: [],
		changedAttributeTypeIds: [DESCRIPTION_TYPE],
		originId: 'another-users-origin',
		...overrides,
	});

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
		txCounter = 0;
		sseChanges$ = new Subject<artifactChangeEvent>();
		reestablished$ = new Subject<void>();
		serverRows = new Map([
			[ROW_ID, makeRow(ROW_ID, 'One', 'before')],
			[OTHER_ROW_ID, makeRow(OTHER_ROW_ID, 'Two', 'untouched')],
		]);
		getArtifact = vi.fn(
			(_branch: string, id: string): Observable<artifactWithRelations> =>
				of(serverRows.get(id) as artifactWithRelations)
		);
		TestBed.configureTestingModule({
			providers: [
				{ provide: ArtifactLoaderService, useValue: { getArtifact } },
				{
					provide: ArtifactUiService,
					useValue: {
						getArtifactTypeAttributes: () =>
							of([attr(DESCRIPTION_TYPE, 'Description', '')]),
					},
				},
				{
					provide: BranchInfoService,
					useValue: { getBranch: () => of({ name: 'Branch' }) },
				},
				{
					provide: UiService,
					useValue: {
						id: of(BRANCH),
						viewId: of('0'),
						type: new BehaviorSubject('working'),
					},
				},
				{
					provide: SseEventService,
					useValue: {
						artifactChanges$: sseChanges$,
						connectionReestablished$: reestablished$,
						connect: () => undefined,
						serverReady: () => true,
					},
				},
			],
		});
		TestBed.overrideComponent(ArtifactTableComponent, {
			remove: { imports: [HelpButtonComponent] },
			add: { imports: [HelpButtonStubComponent] },
		});
		notifications = TestBed.inject(ArtifactChangeNotificationService);
		notifications.initialize();
		originId = TestBed.inject(OriginIdService).originId;

		fixture = TestBed.createComponent(ArtifactTableComponent);
		component = fixture.componentInstance;
		fixture.componentRef.setInput('artifactIds', [ROW_ID, OTHER_ROW_ID]);
		fixture.componentRef.setInput('branchId', BRANCH);
		fixture.componentRef.setInput('viewId', '0');
		fixture.detectChanges();
		fixture.detectChanges();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('starts with the loaded values', () => {
		expect(cellText(ROW_ID, DESCRIPTION_TYPE)).toBe('before');
		expect(cellText(OTHER_ROW_ID, DESCRIPTION_TYPE)).toBe('untouched');
	});

	it('(a) updates the cell after this tab saves a value (local change event)', () => {
		setServerDescription(ROW_ID, 'saved here');
		// Exactly what TransactionService.performMutation emits for a value edit.
		notifications.emitLocalChange(
			BRANCH,
			[ROW_ID],
			nextTx(),
			['attribute_modified'],
			[],
			[DESCRIPTION_TYPE]
		);
		flush();
		expect(cellText(ROW_ID, DESCRIPTION_TYPE)).toBe('saved here');
		expect(cellText(OTHER_ROW_ID, DESCRIPTION_TYPE)).toBe('untouched');
	});

	it('(b) updates the cell after another tab of this browser changes the value (leader relay, foreign origin)', () => {
		setServerDescription(ROW_ID, 'changed in other tab');
		sseChanges$.next(
			remoteEvent({ originId: 'other-tab-of-same-browser' })
		);
		flush();
		expect(cellText(ROW_ID, DESCRIPTION_TYPE)).toBe('changed in other tab');
	});

	it('(c) updates the cell after another user changes the value (remote SSE event)', () => {
		setServerDescription(ROW_ID, 'changed by someone else');
		sseChanges$.next(remoteEvent());
		flush();
		expect(cellText(ROW_ID, DESCRIPTION_TYPE)).toBe(
			'changed by someone else'
		);
		expect(getArtifact).toHaveBeenCalledWith(BRANCH, ROW_ID, '0');
	});

	it('(c) also updates when the event omits optional fields (older server shape)', () => {
		setServerDescription(ROW_ID, 'changed by someone else');
		sseChanges$.next({
			branchId: BRANCH,
			artifactIds: [ROW_ID],
			transactionId: nextTx(),
		});
		flush();
		expect(cellText(ROW_ID, DESCRIPTION_TYPE)).toBe(
			'changed by someone else'
		);
	});

	it("ignores this tab's own server echo but keeps the local update", () => {
		setServerDescription(ROW_ID, 'mine');
		notifications.emitLocalChange(
			BRANCH,
			[ROW_ID],
			'2000',
			['attribute_modified'],
			[],
			[DESCRIPTION_TYPE]
		);
		flush();
		getArtifact.mockClear();
		sseChanges$.next(remoteEvent({ transactionId: '2000', originId }));
		flush();
		expect(getArtifact).not.toHaveBeenCalled();
		expect(cellText(ROW_ID, DESCRIPTION_TYPE)).toBe('mine');
	});

	it('does not refetch rows for artifacts or branches the table does not show', () => {
		getArtifact.mockClear();
		sseChanges$.next(remoteEvent({ artifactIds: ['777'] }));
		sseChanges$.next(remoteEvent({ branchId: '12345' }));
		flush();
		expect(getArtifact).not.toHaveBeenCalled();
	});

	it('refetches only the changed row', () => {
		getArtifact.mockClear();
		setServerDescription(ROW_ID, 'only one');
		sseChanges$.next(remoteEvent());
		flush();
		expect(getArtifact).toHaveBeenCalledTimes(1);
		expect(getArtifact).toHaveBeenCalledWith(BRANCH, ROW_ID, '0');
	});

	it('reloads every row after an SSE reconnect', () => {
		setServerDescription(ROW_ID, 'missed one');
		setServerDescription(OTHER_ROW_ID, 'missed two');
		reestablished$.next();
		flush();
		expect(cellText(ROW_ID, DESCRIPTION_TYPE)).toBe('missed one');
		expect(cellText(OTHER_ROW_ID, DESCRIPTION_TYPE)).toBe('missed two');
	});
});
