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
import { Component, forwardRef, input } from '@angular/core';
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
import { applicabilitySentinel, applic } from '@osee/applicability/types';
import { ATTRIBUTETYPEID } from '@osee/attributes/constants';
import { attribute } from '@osee/attributes/types';
import { Subject } from 'rxjs';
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
	readonly saveNow = vi.fn();
}

describe('AttributeEditDialogComponent', () => {
	let fixture: ComponentFixture<AttributeEditDialogComponent>;
	let beforeClosed$: Subject<void>;
	const dialogRef = { close: vi.fn(), beforeClosed: vi.fn() };
	const data: attributeEditDialogData = {
		artifactId: '1',
		artifactName: 'Artifact One',
		applicability: applicabilitySentinel,
		attr: {
			id: '10',
			gammaId: '1',
			typeId: '5' as ATTRIBUTETYPEID,
			name: 'Description',
			value: 'abc',
		},
		branchId: '99',
	};

	const editor = () =>
		fixture.debugElement.query(By.directive(EditorStubComponent))
			.componentInstance as EditorStubComponent;

	beforeEach(() => {
		beforeClosed$ = new Subject<void>();
		dialogRef.close.mockReset();
		dialogRef.beforeClosed.mockReturnValue(beforeClosed$);
		TestBed.configureTestingModule({
			providers: [
				{ provide: MAT_DIALOG_DATA, useValue: data },
				{ provide: MatDialogRef, useValue: dialogRef },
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
					EditorStubComponent,
				],
			},
		});
		fixture = TestBed.createComponent(AttributeEditDialogComponent);
		fixture.detectChanges();
	});

	it('shows the attribute and artifact names', () => {
		const title = fixture.nativeElement.textContent as string;
		expect(title).toContain('Description');
		expect(title).toContain('Artifact One');
	});

	it('flushes the editor and closes on Done', () => {
		const done = Array.from(
			fixture.nativeElement.querySelectorAll(
				'button'
			) as NodeListOf<HTMLButtonElement>
		).find((b) => b.textContent?.trim() === 'Done');
		done?.click();
		expect(editor().saveNow).toHaveBeenCalledTimes(1);
		expect(dialogRef.close).toHaveBeenCalledTimes(1);
	});

	it('flushes the editor when the dialog is about to close (backdrop or Escape)', () => {
		beforeClosed$.next();
		expect(editor().saveNow).toHaveBeenCalledTimes(1);
		expect(dialogRef.close).not.toHaveBeenCalled();
	});
});
