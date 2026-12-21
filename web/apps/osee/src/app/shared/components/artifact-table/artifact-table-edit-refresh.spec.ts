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
import {
	ApplicationRef,
	Component,
	getDebugNode,
	input,
	output,
} from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
	HttpTestingController,
	provideHttpClientTesting,
} from '@angular/common/http/testing';
import { FormsModule, NgModel } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatOption } from '@angular/material/core';
import {
	MatDialog,
	MatDialogActions,
	MatDialogContent,
	MatDialogState,
	MatDialogTitle,
} from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { ArtifactLoaderService } from '@osee/artifact-with-relations/services';
import { artifactWithRelationsMock } from '@osee/artifact-with-relations/testing';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import { apiURL } from '@osee/environments';
import {
	ArtifactChangeNotificationService,
	ArtifactUiService,
	BranchInfoService,
	UiService,
} from '@osee/shared/services';
import {
	artifactChangeEvent,
	SseEventService,
} from '@osee/shared/services/network';
import { ConflictResolutionBannerComponent } from '@osee/shared/conflict-resolution';
import { transactionResultMock } from '@osee/transactions/testing';
import { transaction } from '@osee/transactions/types';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';
import { AttributeDeleteButtonComponent } from '../attributes-editor/attribute-delete-button/attribute-delete-button.component';
import { AttributeFieldGroupComponent } from '../attributes-editor/attribute-field-group/attribute-field-group.component';
import { FieldSaveStatusComponent } from '../field-save-status/field-save-status.component';
import { FocusLostInputComponent } from '../focus-lost-input/focus-lost-input.component';
import { HelpButtonComponent } from '../help-drawer/help-button.component';
import { PersistedArtifactAttributeEditorComponent } from '../persisted-artifact-attribute-editor/persisted-artifact-attribute-editor.component';
import { AttributeEditDialogComponent } from './attribute-edit-dialog/attribute-edit-dialog.component';
import { ArtifactTableComponent } from './artifact-table.component';

@Component({ selector: 'osee-help-button', template: '' })
class HelpButtonStubComponent {
	topicId = input<string>();
}

/**
 * Stand-in for the markdown editor (the real one reaches a barrel import cycle under test). It
 * exposes the same inputs/outputs the persisted editor binds, so the editor's markdown branch,
 * its pending-markdown tracking and focusout save all run for real.
 */
@Component({
	selector: 'osee-markdown-editor',
	template: `<textarea
		aria-label="Markdown"
		[value]="mdContent()"
		(input)="mdContentChange.emit($any($event.target).value)"></textarea>`,
})
class MarkdownEditorStubComponent {
	mdContent = input('');
	disabled = input(false);
	artifactId = input('');
	acceptArtifactDrops = input(false);
	dropListId = input('');
	editorBranchId = input('');
	artifactLinkNames = input<Record<string, string>>({});
	mdContentCommitted = output<string>();
	artifactLinkIdsChange = output<string[]>();
	artifactLinkClicked = output<string>();
	mdContentChange = output<string>();
}

const APP_BRANCH = '99';
const TABLE_BRANCH = '6521630163518547671';
const ROW_ID = '1';
const TEXT_TYPE = '5';
const ENUM_TYPE = '6';
const BOOL_TYPE = '7';
const MARKDOWN_TYPE = '8';

type editorTypeId =
	| typeof TEXT_TYPE
	| typeof ENUM_TYPE
	| typeof BOOL_TYPE
	| typeof MARKDOWN_TYPE;

const templates: Record<editorTypeId, attribute<string, ATTRIBUTETYPEID>> = {
	[TEXT_TYPE]: {
		id: '-1',
		gammaId: '-1',
		typeId: TEXT_TYPE as ATTRIBUTETYPEID,
		name: 'Description',
		storeType: 'String',
		value: '',
	},
	[ENUM_TYPE]: {
		id: '-1',
		gammaId: '-1',
		typeId: ENUM_TYPE as ATTRIBUTETYPEID,
		name: 'Status',
		storeType: 'Enumeration',
		enumOptions: ['Open', 'Closed'],
		value: '',
	},
	[BOOL_TYPE]: {
		id: '-1',
		gammaId: '-1',
		typeId: BOOL_TYPE as ATTRIBUTETYPEID,
		name: 'Approved',
		storeType: 'Boolean',
		value: '',
	},
	[MARKDOWN_TYPE]: {
		id: '-1',
		gammaId: '-1',
		typeId: MARKDOWN_TYPE as ATTRIBUTETYPEID,
		name: 'Markdown Content',
		storeType: 'String',
		value: '',
	},
};

const instance = (
	typeId: editorTypeId,
	value: string,
	gammaId = '1'
): attribute<string, ATTRIBUTETYPEID> => ({
	...templates[typeId],
	id: `${typeId}00` as `${number}`,
	gammaId: gammaId as `${number}`,
	value,
});

const makeRow = (): artifactWithRelations => ({
	...artifactWithRelationsMock,
	id: ROW_ID as `${number}`,
	name: 'One',
	typeId: '10' as `${number}`,
	typeName: 'Requirement',
	attributes: [
		{
			id: '100',
			gammaId: '1',
			typeId: ATTRIBUTETYPEIDENUM.NAME,
			name: 'Name',
			value: 'One',
		},
		instance(TEXT_TYPE, 'old text'),
		instance(ENUM_TYPE, 'Open'),
		instance(BOOL_TYPE, 'false'),
		instance(MARKDOWN_TYPE, 'old md'),
	],
});

/**
 * End-to-end client path for a value edit in the Artifact Table: ctrl-click a cell, edit the
 * value in the dialog's persisted editor, close the dialog, and check (1) the transaction that
 * reaches POST /orcs/txs and (2) the visible table cell after the server replies. Only HTTP, the
 * row loader and the SSE transport are faked; the dialog, editor, CurrentTransactionService,
 * TransactionService, MutationService and ArtifactChangeNotificationService are real.
 */
describe('ArtifactTableComponent value edit -> save -> cell refresh', () => {
	let fixture: ComponentFixture<ArtifactTableComponent>;
	let http: HttpTestingController;
	let serverRow: artifactWithRelations;
	let txCounter: number;
	let sseChanges$: Subject<artifactChangeEvent>;

	const tick = () => {
		fixture.detectChanges();
		TestBed.inject(ApplicationRef).tick();
		fixture.detectChanges();
	};
	/**
	 * Wait real time in small slices with change detection between them (signal effects feed the
	 * focus-lost input's debounces). Real timers on purpose: under vitest fake timers the focus-lost
	 * input's toObservable/debounceTime/sample chain never commits, which would hide real behavior.
	 */
	const advance = async (ms: number) => {
		tick();
		for (let elapsed = 0; elapsed < ms; elapsed += 50) {
			await new Promise((resolve) => setTimeout(resolve, 50));
			tick();
		}
	};

	const headerIndex = (label: string) =>
		Array.from(
			fixture.nativeElement.querySelectorAll(
				'th.artifact-table__header'
			) as NodeListOf<HTMLElement>
		).findIndex((th) => th.textContent?.trim() === label);
	const cellElement = (label: string) =>
		(
			fixture.nativeElement.querySelector(
				'tr.artifact-table__row'
			) as HTMLElement
		).querySelectorAll('td')[headerIndex(label)] as HTMLElement;
	const visibleCell = (label: string) =>
		cellElement(label).textContent?.trim();

	const openDialog = async (label: string) => {
		cellElement(label).dispatchEvent(
			new MouseEvent('click', { ctrlKey: true, bubbles: true })
		);
		// Let the open animation finish and NgForm register the editors' controls (microtask).
		await advance(300);
		const dialogs = TestBed.inject(MatDialog).openDialogs;
		expect(dialogs).toHaveLength(1);
		return dialogs[0];
	};
	const dialogEditor = () =>
		(
			TestBed.inject(MatDialog).openDialogs[0]
				.componentInstance as unknown as {
				editors: () => PersistedArtifactAttributeEditorComponent[];
			}
		).editors()[0];
	const overlay = () =>
		document.querySelector('.cdk-overlay-container') as HTMLElement;

	/** Answer the pending transaction like the server: bump the value and the gamma. */
	const commitPendingTx = (typeId: editorTypeId): Required<transaction> => {
		const req = http.expectOne(`${apiURL}/orcs/txs`);
		const tx = req.request.body as Required<transaction>;
		const set = tx.modifyArtifacts[0].setAttributes?.[0];
		serverRow = {
			...serverRow,
			attributes: serverRow.attributes.map((a) =>
				String(a.typeId) === typeId
					? {
							...a,
							value: `${set?.value}`,
							gammaId: `${Number(a.gammaId) + 1}` as `${number}`,
						}
					: a
			),
		};
		const txId = `${5000 + txCounter++}`;
		req.flush({
			...transactionResultMock,
			tx: { id: txId, branchId: tx.branch },
			results: { ...transactionResultMock.results, ids: [ROW_ID] },
		});
		return tx;
	};

	beforeEach(() => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe = vi.fn();
				unobserve = vi.fn();
				disconnect = vi.fn();
			}
		);
		txCounter = 0;
		serverRow = makeRow();
		sseChanges$ = new Subject<artifactChangeEvent>();
		TestBed.configureTestingModule({
			providers: [
				provideHttpClient(),
				provideHttpClientTesting(),
				{
					provide: ArtifactLoaderService,
					useValue: {
						getArtifact: (
							_b: string,
							_id: string
						): Observable<artifactWithRelations> => of(serverRow),
					},
				},
				{
					provide: ArtifactUiService,
					useValue: {
						getArtifactTypeAttributes: () =>
							of(Object.values(templates)),
					},
				},
				{
					provide: BranchInfoService,
					useValue: { getBranch: () => of({ name: 'Branch' }) },
				},
				{
					provide: UiService,
					useValue: {
						id: of(APP_BRANCH),
						viewId: of('0'),
						type: new BehaviorSubject('working'),
						updated: false,
					},
				},
				{
					provide: SseEventService,
					useValue: {
						artifactChanges$: sseChanges$,
						branchChanges$: new Subject(),
						connectionReestablished$: new Subject<void>(),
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
		// Same barrel-cycle workaround as artifact-table.component.spec.ts (NG0919).
		TestBed.overrideComponent(AttributeEditDialogComponent, {
			set: {
				imports: [
					MatDialogTitle,
					MatDialogContent,
					MatDialogActions,
					MatButton,
					MatIcon,
					MatTooltip,
					AttributeFieldGroupComponent,
					AttributeDeleteButtonComponent,
					PersistedArtifactAttributeEditorComponent,
					ConflictResolutionBannerComponent,
				],
			},
		});
		TestBed.overrideComponent(PersistedArtifactAttributeEditorComponent, {
			set: {
				imports: [
					FormsModule,
					FocusLostInputComponent,
					FieldSaveStatusComponent,
					MatSlideToggle,
					MatFormField,
					MatLabel,
					MatSelect,
					MatOption,
					MarkdownEditorStubComponent,
				],
			},
		});
		TestBed.inject(ArtifactChangeNotificationService).initialize();
		http = TestBed.inject(HttpTestingController);

		fixture = TestBed.createComponent(ArtifactTableComponent);
		fixture.componentRef.setInput('artifactIds', [ROW_ID]);
		fixture.componentRef.setInput('branchId', TABLE_BRANCH);
		fixture.componentRef.setInput('viewId', '0');
		fixture.componentRef.setInput('editable', true);
		tick();
	});

	afterEach(() => {
		TestBed.inject(MatDialog).closeAll();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('renders the loaded values', () => {
		expect(visibleCell('Description')).toBe('old text');
		expect(visibleCell('Status')).toBe('Open');
		expect(visibleCell('Approved')).toBe('false');
		expect(visibleCell('Markdown Content')).toBe('old md');
	});

	/**
	 * Leave the field like a browser does: `blur` and `focusout` are separate tasks with change
	 * detection after each, so the value commit reaches the input before the focus change.
	 */
	const blurField = async (field: HTMLInputElement) => {
		field.dispatchEvent(new Event('blur'));
		await advance(20);
		field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
		tick();
	};

	/** Type into the dialog's text field the way a user does (input events, no blur yet). */
	const typeText = (value: string) => {
		const field = overlay().querySelector(
			'mat-dialog-container input'
		) as HTMLInputElement;
		field.focus();
		field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
		tick();
		field.value = value;
		field.dispatchEvent(new Event('input'));
		tick();
		return field;
	};

	it('text: saves on blur with the dialog open and updates the cell', async () => {
		await openDialog('Description');
		const field = typeText('new text');
		await blurField(field);
		await advance(1100); // focus-lost input debounces its commit
		const tx = commitPendingTx(TEXT_TYPE);
		expect(tx.branch).toBe(TABLE_BRANCH);
		expect(tx.modifyArtifacts[0].setAttributes?.[0]).toMatchObject({
			id: `${TEXT_TYPE}00`,
			typeId: TEXT_TYPE,
			value: 'new text',
		});
		await advance(150); // table batches row refetches for 100ms
		expect(visibleCell('Description')).toBe('new text');
	});

	const closePaths: [string, () => void][] = [
		[
			'Done button',
			() => {
				const done = Array.from(
					overlay().querySelectorAll('mat-dialog-container button')
				).find((b) => b.textContent?.trim() === 'Done') as
					| HTMLButtonElement
					| undefined;
				expect(done).toBeDefined();
				done?.click();
			},
		],
		[
			'backdrop click',
			() => {
				const backdrop = overlay().querySelector(
					'.cdk-overlay-backdrop'
				) as HTMLElement;
				expect(backdrop).not.toBeNull();
				backdrop.click();
			},
		],
		[
			'Escape',
			() => {
				document.body.dispatchEvent(
					new KeyboardEvent('keydown', {
						key: 'Escape',
						keyCode: 27,
						bubbles: true,
					} as KeyboardEventInit)
				);
			},
		],
	];

	for (const [path, close] of closePaths) {
		it(`text: saves an unblurred edit when the dialog closes via ${path} and updates the cell`, async () => {
			const ref = await openDialog('Description');
			typeText('closed text');
			close();
			tick();
			await advance(1000); // let the close animation finish and the editor be destroyed
			expect(ref.getState()).toBe(MatDialogState.CLOSED);
			const tx = commitPendingTx(TEXT_TYPE);
			expect(tx.branch).toBe(TABLE_BRANCH);
			expect(tx.modifyArtifacts[0].setAttributes?.[0]?.value).toBe(
				'closed text'
			);
			await advance(150);
			expect(visibleCell('Description')).toBe('closed text');
		});

		it(`markdown: saves an unblurred edit when the dialog closes via ${path} and updates the cell`, async () => {
			const ref = await openDialog('Markdown Content');
			dialogEditor().onMarkdownChange('new md');
			close();
			tick();
			await advance(1000);
			expect(ref.getState()).toBe(MatDialogState.CLOSED);
			const tx = commitPendingTx(MARKDOWN_TYPE);
			expect(tx.branch).toBe(TABLE_BRANCH);
			expect(tx.modifyArtifacts[0].setAttributes?.[0]).toMatchObject({
				typeId: MARKDOWN_TYPE,
				value: 'new md',
			});
			await advance(150);
			expect(visibleCell('Markdown Content')).toBe('new md');
		});
	}

	it('markdown: saves on focusout with the dialog open and updates the cell', async () => {
		await openDialog('Markdown Content');
		const editor = dialogEditor();
		editor.onMarkdownChange('focus md');
		const host = overlay().querySelector(
			'osee-markdown-editor'
		) as HTMLElement;
		editor.onMarkdownFocusOut({
			currentTarget: host,
			relatedTarget: null,
		} as unknown as FocusEvent);
		tick();
		const tx = commitPendingTx(MARKDOWN_TYPE);
		expect(tx.branch).toBe(TABLE_BRANCH);
		expect(tx.modifyArtifacts[0].setAttributes?.[0]?.value).toBe(
			'focus md'
		);
		await advance(150);
		expect(visibleCell('Markdown Content')).toBe('focus md');
	});

	it('enumeration: saves the selected option and updates the cell', async () => {
		await openDialog('Status');
		// Emit the select's ngModelChange exactly as choosing an option does, so the editor
		// template's binding is exercised. (Opening the real panel needs a full MutationObserver,
		// which this test DOM does not provide.)
		const select = overlay().querySelector(
			'mat-dialog-container mat-select'
		) as HTMLElement;
		getDebugNode(select)?.injector.get(NgModel).viewToModelUpdate('Closed');
		await advance(100);
		const tx = commitPendingTx(ENUM_TYPE);
		expect(tx.branch).toBe(TABLE_BRANCH);
		expect(tx.modifyArtifacts[0].setAttributes?.[0]).toMatchObject({
			typeId: ENUM_TYPE,
			value: 'Closed',
		});
		await advance(150);
		expect(visibleCell('Status')).toBe('Closed');
	});

	it('boolean: saves the toggled value and updates the cell', async () => {
		await openDialog('Approved');
		const toggle = overlay().querySelector(
			'mat-slide-toggle button'
		) as HTMLButtonElement;
		toggle.click();
		tick();
		const tx = commitPendingTx(BOOL_TYPE);
		expect(tx.branch).toBe(TABLE_BRANCH);
		expect(tx.modifyArtifacts[0].setAttributes?.[0]).toMatchObject({
			typeId: BOOL_TYPE,
			value: 'true',
		});
		await advance(150);
		expect(visibleCell('Approved')).toBe('true');
	});

	it('keeps the dialog showing the refreshed value after a save', async () => {
		await openDialog('Description');
		const field = typeText('kept text');
		await blurField(field);
		await advance(1100);
		commitPendingTx(TEXT_TYPE);
		await advance(150);
		expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(1);
		expect(
			(
				overlay().querySelector(
					'mat-dialog-container input'
				) as HTMLInputElement
			).value
		).toBe('kept text');
	});

	describe('another user changes the same attribute while the dialog has unsaved input', () => {
		/** Server state after the other user's commit, plus the event the server broadcasts. */
		const otherUserChangesText = (value: string) => {
			serverRow = {
				...serverRow,
				attributes: serverRow.attributes.map((a) =>
					String(a.typeId) === TEXT_TYPE
						? { ...a, value, gammaId: '9' as `${number}` }
						: a
				),
			};
			sseChanges$.next({
				branchId: TABLE_BRANCH,
				artifactIds: [ROW_ID],
				transactionId: '7000',
				userId: 'other-user',
				changeTypes: ['attribute_modified'],
				associatedUsers: [],
				changedAttributeTypeIds: [TEXT_TYPE],
				originId: 'another-users-origin',
			});
		};
		const field = () =>
			overlay().querySelector(
				'mat-dialog-container input'
			) as HTMLInputElement;

		it('keeps the user input, shows the conflict banner, blocks saving and closing, and still updates the cell', async () => {
			const ref = await openDialog('Description');
			typeText('my unsaved text');
			otherUserChangesText('their text');
			await advance(200);
			// The table shows the server value; the dialog keeps the user's input.
			expect(visibleCell('Description')).toBe('their text');
			expect(field().value).toBe('my unsaved text');
			expect(overlay().textContent).toContain(
				'Another user changed this attribute'
			);
			// Leaving the field or pressing Escape must not save or drop the input.
			await blurField(field());
			await advance(1100);
			document.body.dispatchEvent(
				new KeyboardEvent('keydown', {
					key: 'Escape',
					keyCode: 27,
					bubbles: true,
				} as KeyboardEventInit)
			);
			await advance(300);
			http.expectNone(`${apiURL}/orcs/txs`);
			expect(ref.getState()).toBe(MatDialogState.OPEN);
			expect(field().value).toBe('my unsaved text');
		});

		it('discard drops the input and shows the other user value', async () => {
			await openDialog('Description');
			typeText('my unsaved text');
			otherUserChangesText('their text');
			await advance(200);
			(
				overlay().querySelector(
					'button[aria-label="Discard local changes"]'
				) as HTMLButtonElement
			).click();
			await advance(200);
			expect(overlay().textContent).not.toContain(
				'Another user changed this attribute'
			);
			expect(field().value).toBe('their text');
			http.expectNone(`${apiURL}/orcs/txs`);
		});

		it('does not flag a conflict when there is no unsaved input', async () => {
			await openDialog('Description');
			otherUserChangesText('their text');
			await advance(200);
			expect(overlay().textContent).not.toContain(
				'Another user changed this attribute'
			);
			expect(field().value).toBe('their text');
			expect(visibleCell('Description')).toBe('their text');
		});
	});
});
