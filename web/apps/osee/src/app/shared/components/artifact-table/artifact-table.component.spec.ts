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
import { ApplicationRef, Component, input, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
	MatDialog,
	MatDialogActions,
	MatDialogContent,
	MatDialogRef,
	MatDialogState,
	MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { FormsModule } from '@angular/forms';
import { MatOption } from '@angular/material/core';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { ArtifactLoaderService } from '@osee/artifact-with-relations/services';
import { artifactWithRelationsMock } from '@osee/artifact-with-relations/testing';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
	MULTIPLICITY_ID,
} from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import {
	ArtifactChangeNotificationService,
	ArtifactUiService,
	BranchInfoService,
	UiService,
} from '@osee/shared/services';
import { SseEventService } from '@osee/shared/services/network';
import { TransactionService } from '@osee/transactions/services';
import { transactionResultMock } from '@osee/transactions/testing';
import { transaction } from '@osee/transactions/types';
import { BehaviorSubject, NEVER, Observable, of, Subject } from 'rxjs';
import { AttributeDeleteButtonComponent } from '../attributes-editor/attribute-delete-button/attribute-delete-button.component';
import { AttributeFieldGroupComponent } from '../attributes-editor/attribute-field-group/attribute-field-group.component';
import { FieldSaveStatusComponent } from '../field-save-status/field-save-status.component';
import { FocusLostInputComponent } from '../focus-lost-input/focus-lost-input.component';
import { HelpButtonComponent } from '../help-drawer/help-button.component';
import { PersistedArtifactAttributeEditorComponent } from '../persisted-artifact-attribute-editor/persisted-artifact-attribute-editor.component';
import { AttributeEditDialogComponent } from './attribute-edit-dialog/attribute-edit-dialog.component';
import { artifactTableColumn } from './artifact-table-column';
import { ArtifactTableComponent } from './artifact-table.component';

@Component({ selector: 'osee-help-button', template: '' })
class HelpButtonStubComponent {
	topicId = input<string>();
}

type changeEvent = { artifactId: string };

const DESCRIPTION_TYPE = '5';
const OTHER_TYPE = '6';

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
	typeId = '10',
	description = `desc ${id}`
): artifactWithRelations => ({
	...artifactWithRelationsMock,
	id: id as `${number}`,
	name,
	typeId: typeId as `${number}`,
	typeName: typeId === '10' ? 'Requirement' : 'Heading',
	attributes: [
		attr(ATTRIBUTETYPEIDENUM.NAME, 'Name', name),
		attr(DESCRIPTION_TYPE, 'Description', description),
	],
});

const typeAttributes = (typeId: string) =>
	typeId === '10'
		? [attr(DESCRIPTION_TYPE, 'Description', '')]
		: [attr(OTHER_TYPE, 'Other', '')];

describe('ArtifactTableComponent', () => {
	let fixture: ComponentFixture<ArtifactTableComponent>;
	let component: ArtifactTableComponent;
	let changes$: Subject<changeEvent>;
	let resync$: Subject<void>;
	let branchType$: BehaviorSubject<string>;
	let rowsById: Map<string, artifactWithRelations>;
	let getArtifact: ReturnType<typeof vi.fn>;
	let getArtifactTypeAttributes: ReturnType<typeof vi.fn>;

	const settle = () => {
		fixture.detectChanges();
		fixture.detectChanges();
	};

	const create = (rows: artifactWithRelations[], editable = false): void => {
		rowsById = new Map(rows.map((r) => [r.id, r]));
		fixture = TestBed.createComponent(ArtifactTableComponent);
		component = fixture.componentInstance;
		fixture.componentRef.setInput(
			'artifactIds',
			rows.map((r) => r.id)
		);
		fixture.componentRef.setInput('branchId', '99');
		fixture.componentRef.setInput('viewId', '0');
		fixture.componentRef.setInput('editable', editable);
		settle();
	};

	const columns = () =>
		(
			component as unknown as { columns: () => artifactTableColumn[] }
		).columns();
	const columnFor = (key: string) =>
		columns().find((c) => c.key === key) as artifactTableColumn;
	const isCellEditable = (
		artifact: artifactWithRelations,
		column: artifactTableColumn
	) =>
		(
			component as unknown as {
				isCellEditable: (
					a: artifactWithRelations,
					c: artifactTableColumn
				) => boolean;
			}
		).isCellEditable(artifact, column);
	const cellText = (artifactId: string, typeId: string) =>
		(
			component as unknown as {
				cellText: (a: string, t: string) => string | null;
			}
		).cellText(artifactId, typeId);
	const windowedRows = () =>
		(
			component as unknown as {
				windowedRows: () => { id: string; spacerHeight?: number }[];
			}
		).windowedRows();

	beforeEach(() => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				// eslint-disable-next-line @typescript-eslint/no-empty-function
				observe() {}
				// eslint-disable-next-line @typescript-eslint/no-empty-function
				unobserve() {}
				// eslint-disable-next-line @typescript-eslint/no-empty-function
				disconnect() {}
			}
		);
		changes$ = new Subject<changeEvent>();
		resync$ = new Subject<void>();
		branchType$ = new BehaviorSubject<string>('working');
		getArtifact = vi.fn(
			(_branch: string, id: string): Observable<artifactWithRelations> =>
				of(rowsById.get(id) as artifactWithRelations)
		);
		getArtifactTypeAttributes = vi.fn((typeId: string) =>
			of(typeAttributes(typeId))
		);
		TestBed.configureTestingModule({
			providers: [
				{ provide: ArtifactLoaderService, useValue: { getArtifact } },
				{
					provide: ArtifactUiService,
					useValue: { getArtifactTypeAttributes },
				},
				{
					provide: BranchInfoService,
					useValue: { getBranch: () => of({ name: 'Branch' }) },
				},
				{
					provide: ArtifactChangeNotificationService,
					useValue: {
						forBranch: () => changes$,
						forArtifact: () => NEVER,
						resync$,
					},
				},
				{
					provide: UiService,
					useValue: {
						id: of('99'),
						viewId: of('0'),
						type: branchType$,
					},
				},
			],
		});
		TestBed.overrideComponent(ArtifactTableComponent, {
			remove: { imports: [HelpButtonComponent] },
			add: { imports: [HelpButtonStubComponent] },
		});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	describe('filter predicate', () => {
		beforeEach(() =>
			create([
				makeRow('1', 'Alpha Doc'),
				makeRow('2', 'Beta', '11', 'other'),
			])
		);

		const matches = (id: string, filter: string) =>
			component['dataSource'].filterPredicate(
				rowsById.get(id) as artifactWithRelations,
				filter
			);

		it('matches everything for an empty filter', () => {
			expect(matches('1', '')).toBe(true);
		});

		it('matches name, case-insensitively', () => {
			expect(matches('1', 'alpha')).toBe(true);
			expect(matches('2', 'alpha')).toBe(false);
		});

		it('matches type name', () => {
			expect(matches('2', 'heading')).toBe(true);
			expect(matches('1', 'heading')).toBe(false);
		});

		it('matches id', () => {
			expect(matches('2', '2')).toBe(true);
		});

		it('matches attribute text', () => {
			expect(matches('2', 'other')).toBe(true);
			expect(matches('1', 'other')).toBe(false);
		});
	});

	describe('sort values', () => {
		beforeEach(() =>
			create([makeRow('12', 'Alpha'), makeRow('3', 'Beta')])
		);

		const sortValue = (id: string, key: string) =>
			component['dataSource'].sortingDataAccessor(
				rowsById.get(id) as artifactWithRelations,
				key
			);

		it('sorts name and type as text', () => {
			expect(sortValue('12', 'name')).toBe('Alpha');
			expect(sortValue('12', 'type')).toBe('Requirement');
		});

		it('sorts id numerically', () => {
			expect(sortValue('12', 'id')).toBe(12);
			expect(sortValue('3', 'id')).toBe(3);
		});

		it('sorts an attribute column by its cell text', () => {
			expect(sortValue('12', DESCRIPTION_TYPE)).toBe('desc 12');
		});
	});

	describe('cell text', () => {
		beforeEach(() =>
			create([makeRow('1', 'One'), makeRow('2', 'Two', '11')])
		);

		it('returns the attribute value', () => {
			expect(cellText('1', DESCRIPTION_TYPE)).toBe('desc 1');
		});

		it('returns an empty string for a valid-but-empty attribute', () => {
			expect(cellText('1', OTHER_TYPE)).toBeNull();
			expect(cellText('2', OTHER_TYPE)).toBe('');
		});

		it('returns null for a not-applicable attribute', () => {
			// Type 11 does not allow Description, but row 2 carries a value for it; use a
			// row without the attribute to hit the not-applicable path.
			create([
				makeRow('1', 'One'),
				{ ...makeRow('2', 'Two', '11'), attributes: [] },
			]);
			expect(cellText('2', DESCRIPTION_TYPE)).toBeNull();
		});
	});

	describe('multi-instance cells', () => {
		const multiRow = (
			id: string,
			values: string[]
		): artifactWithRelations => {
			const base = makeRow(id, `Row ${id}`);
			return {
				...base,
				attributes: [
					base.attributes[0],
					// Out of id order on purpose: cells order by instance id.
					...values
						.map((value, i) => ({
							...attr(DESCRIPTION_TYPE, 'Description', value),
							id: `${900 + i}` as `${number}`,
						}))
						.reverse(),
				],
			};
		};
		const info = (id: string) =>
			(
				component as unknown as {
					cellInfo: (
						a: string,
						t: string
					) => {
						text: string;
						values: string[];
						count: number;
					} | null;
				}
			).cellInfo(id, DESCRIPTION_TYPE);
		const sortValue = (id: string) =>
			component['dataSource'].sortingDataAccessor(
				rowsById.get(id) as artifactWithRelations,
				DESCRIPTION_TYPE
			);
		const matches = (id: string, filter: string) =>
			component['dataSource'].filterPredicate(
				rowsById.get(id) as artifactWithRelations,
				filter
			);
		const badges = () =>
			fixture.nativeElement.querySelectorAll(
				'[aria-label$=" values"]'
			) as NodeListOf<HTMLElement>;

		beforeEach(() =>
			create([
				multiRow('1', ['first', 'second; part', 'third']),
				multiRow('2', ['solo']),
				multiRow('3', ['', '  ']),
			])
		);

		it('joins every value in instance-id order with a count', () => {
			expect(info('1')).toEqual({
				text: 'first; second; part; third',
				values: ['first', 'second; part', 'third'],
				count: 3,
			});
			expect(cellText('1', DESCRIPTION_TYPE)).toBe(
				'first; second; part; third'
			);
		});

		it('treats blank-only instances as a valid-but-empty cell', () => {
			expect(info('3')?.count).toBe(0);
			expect(cellText('3', DESCRIPTION_TYPE)).toBe('');
		});

		it('sorts on the joined text', () => {
			expect(sortValue('1')).toBe('first; second; part; third');
			expect(sortValue('2')).toBe('solo');
		});

		it('filters on any instance but not across a boundary', () => {
			expect(matches('1', 'third')).toBe(true);
			expect(matches('1', 'second; part')).toBe(true);
			expect(matches('1', 'first; second')).toBe(false);
			expect(matches('1', 'first; third')).toBe(false);
			expect(matches('2', 'third')).toBe(false);
		});

		it('shows a count badge only when there are several values', () => {
			expect(badges().length).toBe(1);
			expect(badges()[0].textContent?.trim()).toBe('3');
			expect(badges()[0].getAttribute('aria-label')).toBe('3 values');
		});

		it('lists each value on its own line in the tooltip', () => {
			const tooltip = fixture.nativeElement.querySelector(
				'span[title*="\n"]'
			) as HTMLElement;
			expect(tooltip.getAttribute('title')).toBe(
				'first\nsecond; part\nthird'
			);
		});

		it('keeps the single-value title and the not-applicable dash', () => {
			const solo = Array.from(
				fixture.nativeElement.querySelectorAll(
					'span.artifact-table__ellipsis'
				) as NodeListOf<HTMLElement>
			).find((el) => el.textContent?.trim() === 'solo');
			expect(solo?.getAttribute('title')).toBe('solo');
		});
	});

	describe('editing gate', () => {
		it('is not editable when the editable input is false', () => {
			create([makeRow('1', 'One')], false);
			expect(
				isCellEditable(
					rowsById.get('1') as artifactWithRelations,
					columnFor('name')
				)
			).toBe(false);
		});

		it('is not editable on a baseline branch', () => {
			branchType$.next('baseline');
			create([makeRow('1', 'One')], true);
			expect(
				isCellEditable(
					rowsById.get('1') as artifactWithRelations,
					columnFor('name')
				)
			).toBe(false);
		});

		it('allows the Name and attribute columns on a working branch', () => {
			create([makeRow('1', 'One')], true);
			const row = rowsById.get('1') as artifactWithRelations;
			expect(isCellEditable(row, columnFor('name'))).toBe(true);
			expect(isCellEditable(row, columnFor(DESCRIPTION_TYPE))).toBe(true);
		});

		it('never allows the Artifact Type and Artifact Id columns', () => {
			create([makeRow('1', 'One')], true);
			const row = rowsById.get('1') as artifactWithRelations;
			expect(isCellEditable(row, columnFor('type'))).toBe(false);
			expect(isCellEditable(row, columnFor('id'))).toBe(false);
		});

		it('does not allow a not-applicable cell', () => {
			create(
				[
					makeRow('1', 'One'),
					{ ...makeRow('2', 'Two', '11'), attributes: [] },
				],
				true
			);
			const row = rowsById.get('2') as artifactWithRelations;
			expect(isCellEditable(row, columnFor(DESCRIPTION_TYPE))).toBe(
				false
			);
		});

		it('is not editable until metadata has resolved for every type', () => {
			const metadata$ = new Subject<
				attribute<string, ATTRIBUTETYPEID>[]
			>();
			getArtifactTypeAttributes.mockReturnValue(metadata$);
			create([makeRow('1', 'One')], true);
			const row = rowsById.get('1') as artifactWithRelations;
			expect(isCellEditable(row, columnFor('name'))).toBe(false);
			metadata$.next(typeAttributes('10'));
			metadata$.complete();
			settle();
			expect(isCellEditable(row, columnFor('name'))).toBe(true);
		});

		it('stays not editable when a metadata call fails', () => {
			getArtifactTypeAttributes.mockReturnValue(
				new Observable((subscriber) =>
					subscriber.error(new Error('boom'))
				)
			);
			create([makeRow('1', 'One')], true);
			const row = rowsById.get('1') as artifactWithRelations;
			expect(isCellEditable(row, columnFor('name'))).toBe(false);
		});
	});

	describe('live refresh', () => {
		beforeEach(() => {
			vi.useFakeTimers();
			create([
				makeRow('1', 'One'),
				makeRow('2', 'Two'),
				makeRow('3', 'Three'),
			]);
			getArtifact.mockClear();
		});

		it('refetches only the changed id', () => {
			rowsById.set('2', makeRow('2', 'Two renamed'));
			changes$.next({ artifactId: '2' });
			changes$.next({ artifactId: '2' });
			vi.advanceTimersByTime(150);
			settle();
			expect(getArtifact).toHaveBeenCalledTimes(1);
			expect(getArtifact.mock.calls[0][1]).toBe('2');
			expect(cellText('2', DESCRIPTION_TYPE)).toBe('desc 2');
			expect(
				component['dataSource'].data.find((r) => r.id === '2')?.name
			).toBe('Two renamed');
		});

		it('ignores changes to artifacts that are not rows', () => {
			changes$.next({ artifactId: '42' });
			vi.advanceTimersByTime(150);
			expect(getArtifact).not.toHaveBeenCalled();
		});

		it('reloads every row on resync', () => {
			resync$.next();
			settle();
			expect(getArtifact).toHaveBeenCalledTimes(3);
		});

		it('keeps the user column order across a refetch', () => {
			(
				component as unknown as {
					columns: {
						update: (
							fn: (
								c: artifactTableColumn[]
							) => artifactTableColumn[]
						) => void;
					};
				}
			).columns.update((cols) => [...cols].reverse());
			const reordered = columns().map((c) => c.key);
			rowsById.set('1', makeRow('1', 'One', '10', 'changed'));
			changes$.next({ artifactId: '1' });
			vi.advanceTimersByTime(150);
			settle();
			expect(columns().map((c) => c.key)).toEqual(reordered);
		});

		it('does not refetch type metadata for a row refetch', () => {
			getArtifactTypeAttributes.mockClear();
			changes$.next({ artifactId: '1' });
			vi.advanceTimersByTime(150);
			settle();
			expect(getArtifactTypeAttributes).not.toHaveBeenCalled();
		});
	});

	describe('windowing', () => {
		it('renders a window of rows plus spacer rows for 300 artifacts', () => {
			const rows = Array.from({ length: 300 }, (_, i) =>
				makeRow(`${i + 1}`, `Row ${i + 1}`)
			);
			create(rows);
			const windowed = windowedRows();
			const spacers = windowed.filter(
				(r) => r.spacerHeight !== undefined
			);
			expect(windowed.length - spacers.length).toBeLessThan(300);
			expect(spacers).toHaveLength(1);
			expect(windowed[windowed.length - 1].id).toBe('__bottom');
			const domRows = fixture.nativeElement.querySelectorAll(
				'tr.artifact-table__row'
			);
			expect(domRows.length).toBeLessThan(300);
			expect(domRows.length).toBeGreaterThan(0);
		});

		it('renders all rows without spacers for a small selection', () => {
			create([makeRow('1', 'One'), makeRow('2', 'Two')]);
			expect(
				windowedRows().every((r) => r.spacerHeight === undefined)
			).toBe(true);
			expect(windowedRows()).toHaveLength(2);
		});
	});

	describe('empty filter', () => {
		it('shows a message and keeps the table mounted when nothing matches', () => {
			create([makeRow('1', 'One'), makeRow('2', 'Two')]);
			const input = fixture.nativeElement.querySelector(
				'input'
			) as HTMLInputElement;
			input.value = 'zzz-no-match';
			input.dispatchEvent(new Event('input'));
			settle();
			expect(fixture.nativeElement.textContent).toContain(
				'No artifacts match the filter'
			);
			expect(fixture.nativeElement.querySelector('table')).not.toBeNull();
		});

		it('hides the message once the filter is cleared', () => {
			create([makeRow('1', 'One')]);
			const input = fixture.nativeElement.querySelector(
				'input'
			) as HTMLInputElement;
			input.value = 'zzz-no-match';
			input.dispatchEvent(new Event('input'));
			settle();
			component.clearFilter();
			settle();
			expect(fixture.nativeElement.textContent).not.toContain(
				'No artifacts match the filter'
			);
		});
	});

	/**
	 * Drives the real table, edit dialog, persisted editor and CurrentTransactionService, and
	 * asserts the `branch` of each transaction body that reaches TransactionService. The app's
	 * current branch (UiService) is '99'; the table is bound to a different branch.
	 */
	describe('edit dialog transaction branch', () => {
		const TABLE_BRANCH = '6521630163518547671';
		const REPOINTED_BRANCH = '21';
		let sent: transaction[];

		const dialogRef = () =>
			TestBed.inject(MatDialog).openDialogs[0] as MatDialogRef<
				AttributeEditDialogComponent,
				unknown
			>;
		const dialog = () =>
			dialogRef().componentInstance as unknown as {
				addInstance: () => void;
				deleteInstance: (a: attribute<string, ATTRIBUTETYPEID>) => void;
				instances: () => attribute<string, ATTRIBUTETYPEID>[];
				editors: () => PersistedArtifactAttributeEditorComponent[];
			};
		const tick = () => {
			settle();
			TestBed.inject(ApplicationRef).tick();
		};
		/** Add, edit/save (editor saveNow) and delete from the open dialog; returns tx branches. */
		const addSaveDelete = () => {
			sent = [];
			dialog().addInstance();
			vi.advanceTimersByTime(3000); // busy fallback: the stub row does not change
			const editor = dialog().editors()[0];
			editor.onLiveInput('edited');
			editor.saveNow();
			dialog().deleteInstance(dialog().instances()[0]);
			return sent.map((tx) => [tx.txComment, tx.branch]);
		};

		beforeEach(() => {
			vi.useFakeTimers();
			sent = [];
			TestBed.configureTestingModule({
				providers: [
					{
						provide: TransactionService,
						useValue: {
							performMutation: (tx: transaction) => {
								sent.push(tx);
								return of(transactionResultMock);
							},
						},
					},
					{
						provide: SseEventService,
						useValue: { serverReady: signal(true) },
					},
				],
			});
			// When specs share a bundle, the @osee/shared/components barrel cycle can leave an
			// undefined entry in a compiled imports list (NG0919). Re-supply the dialog's and
			// editor's imports at test time. The editor drops the markdown editor (which reaches
			// that cycle through @osee/shared/dialogs); Description is a String attribute, so the
			// markdown branch never renders here.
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
					],
				},
			});
			TestBed.overrideComponent(
				PersistedArtifactAttributeEditorComponent,
				{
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
						],
					},
				}
			);
			getArtifactTypeAttributes.mockImplementation(() =>
				of([
					{
						...attr(DESCRIPTION_TYPE, 'Description', ''),
						multiplicity: {
							id: MULTIPLICITY_ID.ANY as `${number}`,
							name: 'Any',
						},
					},
				])
			);
			create([makeRow('1', 'One')], true);
			fixture.componentRef.setInput('branchId', TABLE_BRANCH);
			settle();
			component.onCellClick(
				new MouseEvent('click', { ctrlKey: true }),
				rowsById.get('1') as artifactWithRelations,
				columnFor(DESCRIPTION_TYPE)
			);
			tick();
		});

		it('targets the table branch, not the app branch, for add, edit/save and delete', () => {
			expect(addSaveDelete()).toEqual([
				['Adding Description', TABLE_BRANCH],
				['Modifying Description', TABLE_BRANCH],
				['Deleting Description', TABLE_BRANCH],
			]);
		});

		it('follows the tab when it is repointed while the dialog is open', () => {
			fixture.componentRef.setInput('branchId', REPOINTED_BRANCH);
			tick();
			expect(addSaveDelete()).toEqual([
				['Adding Description', REPOINTED_BRANCH],
				['Modifying Description', REPOINTED_BRANCH],
				['Deleting Description', REPOINTED_BRANCH],
			]);
		});

		it('closes the dialog when the table is destroyed', () => {
			const ref = dialogRef();
			expect(ref.getState()).toBe(MatDialogState.OPEN);
			fixture.destroy();
			expect(ref.getState()).not.toBe(MatDialogState.OPEN);
		});
	});
});
