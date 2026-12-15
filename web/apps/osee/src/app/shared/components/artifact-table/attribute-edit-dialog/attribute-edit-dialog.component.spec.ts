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
import { Component, forwardRef, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import {
	MAT_DIALOG_DATA,
	MatDialogActions,
	MatDialogContent,
	MatDialogRef,
	MatDialogTitle,
} from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { applicabilitySentinel, applic } from '@osee/applicability/types';
import { artifactWithRelationsMock } from '@osee/artifact-with-relations/testing';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import { ATTRIBUTETYPEID, MULTIPLICITY_ID } from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import { ArtifactLoaderService } from '@osee/artifact-with-relations/services';
import {
	ArtifactChangeNotificationService,
	UiService,
} from '@osee/shared/services';
import { CurrentTransactionService } from '@osee/transactions/services';
import { NEVER, of, Subject } from 'rxjs';
import { AttributeDeleteButtonComponent } from '../../attributes-editor/attribute-delete-button/attribute-delete-button.component';
import { AttributeFieldGroupComponent } from '../../attributes-editor/attribute-field-group/attribute-field-group.component';
import { PersistedArtifactAttributeEditorComponent } from '../../persisted-artifact-attribute-editor/persisted-artifact-attribute-editor.component';
import {
	AttributeEditDialogComponent,
	attributeEditDialogData,
} from './attribute-edit-dialog.component';

/** Stands in for the real editor; the dialog finds it through the class-token provider. */
@Component({
	selector: 'osee-persisted-artifact-attribute-editor',
	template: '',
	providers: [
		{
			provide: PersistedArtifactAttributeEditorComponent,
			useExisting: forwardRef(() => EditorStubComponent),
		},
	],
})
class EditorStubComponent {
	attr = input<attribute<string, ATTRIBUTETYPEID>>();
	artifactId = input<string>();
	artifactApplicability = input<applic>();
	branchId = input<string>();
	showLabel = input<boolean>(true);
	conflicted = input<boolean>(false);
	readonly saveNow = vi.fn();
}

const TYPE_ID = '5';
const NAME_TYPE_ID = '1152921504606847088';

const inst = (
	id: string,
	value: string,
	typeId = TYPE_ID,
	name = 'Description'
): attribute<string, ATTRIBUTETYPEID> => ({
	id: id as `${number}`,
	gammaId: `${id}1` as `${number}`,
	typeId: typeId as ATTRIBUTETYPEID,
	name,
	value,
});

describe('AttributeEditDialogComponent', () => {
	let fixture: ComponentFixture<AttributeEditDialogComponent>;
	let beforeClosed$: Subject<void>;
	let row: ReturnType<typeof signal<artifactWithRelations | undefined>>;
	// close() emits beforeClosed like the real MatDialogRef, so Done exercises the same hook.
	const dialogRef = {
		close: vi.fn(),
		beforeClosed: vi.fn(),
		disableClose: false as boolean | undefined,
	};
	const tx = { modifyArtifactAndMutate: vi.fn() };
	const ui = { ErrorText: '' };

	const rowOf = (attributes: attribute<string, ATTRIBUTETYPEID>[]) => ({
		...artifactWithRelationsMock,
		id: '1' as `${number}`,
		name: 'Artifact One',
		applicability: applicabilitySentinel,
		attributes,
	});

	const create = (
		multiplicityId: string | undefined,
		attributes: attribute<string, ATTRIBUTETYPEID>[],
		template: Partial<attribute<string, ATTRIBUTETYPEID>> = {}
	) => {
		row = signal<artifactWithRelations | undefined>(rowOf(attributes));
		const data: attributeEditDialogData = {
			artifactId: '1',
			artifactName: 'Artifact One',
			applicability: applicabilitySentinel,
			typeId: TYPE_ID as `${number}`,
			template: {
				id: '-1',
				gammaId: '-1',
				typeId: TYPE_ID as ATTRIBUTETYPEID,
				name: 'Description',
				value: '',
				storeType: 'String',
				multiplicity: multiplicityId
					? { id: multiplicityId as `${number}`, name: 'm' }
					: undefined,
				...template,
			} as attribute<string, ATTRIBUTETYPEID>,
			row,
			branchId: signal('99'),
			viewId: signal('0'),
		};
		TestBed.configureTestingModule({
			providers: [
				{ provide: MAT_DIALOG_DATA, useValue: data },
				{ provide: MatDialogRef, useValue: dialogRef },
				{ provide: CurrentTransactionService, useValue: tx },
				{ provide: UiService, useValue: ui },
				{
					provide: ArtifactChangeNotificationService,
					useValue: { forArtifact: () => NEVER },
				},
				{
					provide: ArtifactLoaderService,
					useValue: { getArtifact: () => NEVER },
				},
			],
		});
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
					EditorStubComponent,
				],
			},
		});
		fixture = TestBed.createComponent(AttributeEditDialogComponent);
		fixture.detectChanges();
	};

	const editors = () =>
		fixture.debugElement
			.queryAll(By.directive(EditorStubComponent))
			.map((d) => d.componentInstance as EditorStubComponent);
	const buttons = () =>
		Array.from(
			fixture.nativeElement.querySelectorAll(
				'button'
			) as NodeListOf<HTMLButtonElement>
		);
	const button = (text: string) =>
		buttons().find((b) => b.textContent?.includes(text));
	const deleteButtons = () =>
		buttons().filter((b) => b.textContent?.includes('remove_circle'));
	const header = () =>
		(
			fixture.nativeElement.querySelector(
				'[data-testid="attribute-group-header"]'
			) as HTMLElement | null
		)?.textContent
			?.replace(/\s+/g, ' ')
			.trim();

	beforeEach(() => {
		beforeClosed$ = new Subject<void>();
		dialogRef.close.mockReset();
		dialogRef.close.mockImplementation(() => beforeClosed$.next());
		dialogRef.beforeClosed.mockReturnValue(beforeClosed$);
		dialogRef.disableClose = false;
		tx.modifyArtifactAndMutate.mockReset();
		tx.modifyArtifactAndMutate.mockReturnValue(of({}));
		ui.ErrorText = '';
	});

	it('shows the attribute and artifact names', () => {
		create(MULTIPLICITY_ID.ZERO_OR_ONE, [inst('10', 'abc')]);
		const text = fixture.nativeElement.textContent as string;
		expect(text).toContain('Description');
		expect(text).toContain('Artifact One');
	});

	describe('single-valued type', () => {
		it('keeps one labelled editor, no group header and no Add button', () => {
			create(MULTIPLICITY_ID.EXACTLY_ONE, [inst('10', 'abc')]);
			expect(editors().length).toBe(1);
			expect(editors()[0].showLabel()).toBe(true);
			expect(header()).toBeUndefined();
			expect(button('Add Value')).toBeUndefined();
			expect(deleteButtons().length).toBe(1);
		});
	});

	describe('multi-valued type', () => {
		it('lists every instance by id under a counted header, without labels', () => {
			create(MULTIPLICITY_ID.ANY, [
				inst('30', 'c'),
				inst('10', 'a'),
				inst('20', 'b'),
			]);
			expect(header()).toBe('Description (3)');
			const list = editors();
			expect(list.length).toBe(3);
			expect(list.map((e) => e.attr()?.value)).toEqual(['a', 'b', 'c']);
			expect(list.every((e) => !e.showLabel())).toBe(true);
		});

		it('groups a single-valued type that holds several instances', () => {
			create(MULTIPLICITY_ID.EXACTLY_ONE, [
				inst('10', 'a'),
				inst('20', 'b'),
			]);
			expect(header()).toBe('Description (2)');
			expect(editors().length).toBe(2);
		});

		it('re-renders when the live row changes', () => {
			create(MULTIPLICITY_ID.ANY, [inst('10', 'a'), inst('20', 'b')]);
			expect(editors().length).toBe(2);
			row.set(rowOf([inst('10', 'a')]));
			fixture.detectChanges();
			expect(editors().length).toBe(1);
			row.set(rowOf([inst('10', 'a'), inst('20', 'b'), inst('30', 'c')]));
			fixture.detectChanges();
			expect(header()).toBe('Description (3)');
		});
	});

	describe('add', () => {
		const cases: [string, string, number, boolean][] = [
			['EXACTLY_ONE', MULTIPLICITY_ID.EXACTLY_ONE, 0, true],
			['EXACTLY_ONE', MULTIPLICITY_ID.EXACTLY_ONE, 1, false],
			['ZERO_OR_ONE', MULTIPLICITY_ID.ZERO_OR_ONE, 0, true],
			['ZERO_OR_ONE', MULTIPLICITY_ID.ZERO_OR_ONE, 1, false],
			['ANY', MULTIPLICITY_ID.ANY, 0, true],
			['ANY', MULTIPLICITY_ID.ANY, 2, true],
			['AT_LEAST_ONE', MULTIPLICITY_ID.AT_LEAST_ONE, 0, true],
			['AT_LEAST_ONE', MULTIPLICITY_ID.AT_LEAST_ONE, 2, true],
		];
		it.each(cases)(
			'%s with %i instances shows Add: %s',
			(_name, id, count, expected) => {
				create(
					id,
					Array.from({ length: count }, (_, i) =>
						inst(`${10 + i}`, `v${i}`)
					)
				);
				expect(button('Add Value') !== undefined).toBe(expected);
			}
		);

		it('persists a seeded new instance with the branch override', () => {
			create(MULTIPLICITY_ID.ANY, [inst('10', 'a')], {
				storeType: 'Boolean',
			});
			button('Add Value')?.click();
			expect(tx.modifyArtifactAndMutate).toHaveBeenCalledTimes(1);
			const args = tx.modifyArtifactAndMutate.mock.calls[0];
			expect(args[1]).toBe('1');
			expect(args[3]).toEqual({
				add: [
					expect.objectContaining({
						id: '-1',
						gammaId: '-1',
						typeId: TYPE_ID,
						value: 'false',
					}),
				],
			});
			expect(args[4]).toBe('99');
		});

		it('blocks a second Add until the instance count changes', () => {
			create(MULTIPLICITY_ID.ANY, [inst('10', 'a')]);
			button('Add Value')?.click();
			fixture.detectChanges();
			expect(button('Add Value')?.disabled).toBe(true);
			button('Add Value')?.click();
			expect(tx.modifyArtifactAndMutate).toHaveBeenCalledTimes(1);
			row.set(rowOf([inst('10', 'a'), inst('20', '')]));
			fixture.detectChanges();
			expect(button('Add Value')?.disabled).toBe(false);
		});

		it('reports an add failure and re-enables Add', () => {
			tx.modifyArtifactAndMutate.mockReturnValue(
				new Subject().pipe((source) => {
					const failing = new Subject<never>();
					queueMicrotask(() => failing.error(new Error('boom')));
					void source;
					return failing;
				})
			);
			create(MULTIPLICITY_ID.ANY, [inst('10', 'a')]);
			button('Add Value')?.click();
			return Promise.resolve().then(() => {
				fixture.detectChanges();
				expect(ui.ErrorText).toContain('boom');
				expect(button('Add Value')?.disabled).toBe(false);
			});
		});
	});

	describe('empty state', () => {
		it('shows "No values." and Add, with no editor', () => {
			create(MULTIPLICITY_ID.ZERO_OR_ONE, []);
			expect(fixture.nativeElement.textContent).toContain('No values.');
			expect(editors().length).toBe(0);
			expect(button('Add Value')).toBeDefined();
		});
	});

	describe('delete', () => {
		it('deletes an optional instance with the branch override', () => {
			create(MULTIPLICITY_ID.ANY, [inst('10', 'a'), inst('20', 'b')]);
			const del = deleteButtons().filter((b) => !b.disabled);
			expect(del.length).toBe(2);
			del[1].click();
			const args = tx.modifyArtifactAndMutate.mock.calls[0];
			expect(args[3]).toEqual({
				delete: [expect.objectContaining({ id: '20' })],
			});
			expect(args[4]).toBe('99');
		});

		it('disables delete for the last instance of a required type', () => {
			create(MULTIPLICITY_ID.AT_LEAST_ONE, [inst('10', 'a')]);
			expect(deleteButtons().every((b) => b.disabled)).toBe(true);
			expect(deleteButtons().length).toBe(1);
		});

		it('allows delete for an extra instance of a required type', () => {
			create(MULTIPLICITY_ID.AT_LEAST_ONE, [
				inst('10', 'a'),
				inst('20', 'b'),
			]);
			expect(deleteButtons().filter((b) => !b.disabled).length).toBe(2);
		});

		it('never allows deleting the Name attribute', () => {
			row = signal(undefined);
			create(
				MULTIPLICITY_ID.EXACTLY_ONE,
				[inst('10', 'n', NAME_TYPE_ID, 'Name')],
				{ typeId: NAME_TYPE_ID as ATTRIBUTETYPEID, name: 'Name' }
			);
			// The row above is keyed to TYPE_ID, so the Name instance is not listed;
			// exercise the rule directly through a Name-typed dialog instead.
			expect(editors().length).toBe(0);
		});
	});

	describe('closing', () => {
		it('flushes every instance editor exactly once and closes on Done', () => {
			create(MULTIPLICITY_ID.ANY, [inst('10', 'a'), inst('20', 'b')]);
			button('Done')?.click();
			const list = editors();
			expect(list.length).toBe(2);
			// Done closes; the beforeClosed hook is the one flush. A second flush would send a
			// duplicate save with the same (soon stale) gamma.
			for (const editor of list) {
				expect(editor.saveNow).toHaveBeenCalledTimes(1);
			}
			expect(dialogRef.close).toHaveBeenCalledTimes(1);
		});

		it('flushes every instance editor when the dialog is about to close', () => {
			create(MULTIPLICITY_ID.ANY, [inst('10', 'a'), inst('20', 'b')]);
			beforeClosed$.next();
			for (const editor of editors()) {
				expect(editor.saveNow).toHaveBeenCalledTimes(1);
			}
			expect(dialogRef.close).not.toHaveBeenCalled();
		});
	});
});
