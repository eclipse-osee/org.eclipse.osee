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
import {
	ChangeDetectionStrategy,
	Component,
	inject,
	viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
	MAT_DIALOG_DATA,
	MatDialogActions,
	MatDialogContent,
	MatDialogRef,
	MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { applic } from '@osee/applicability/types';
import { attribute } from '@osee/attributes/types';
import { ATTRIBUTETYPEID } from '@osee/attributes/constants';
import { PendingAttributeValuesService } from '@osee/shared/conflict-resolution';
import { PersistedArtifactAttributeEditorComponent } from '../../persisted-artifact-attribute-editor/persisted-artifact-attribute-editor.component';

export type attributeEditDialogData = {
	artifactId: `${number}`;
	artifactName: string;
	applicability: applic;
	attr: attribute<string, ATTRIBUTETYPEID>;
	/** Branch to persist against (the table's bound branch). */
	branchId: string;
};

/**
 * Small dialog that hosts the shared single-attribute editor. Opened by ctrl-clicking a cell
 * in the artifact table. A dialog (not a menu) is used so the rich editor widgets (markdown,
 * enum, etc.) theme correctly and size to their content.
 *
 * `PendingAttributeValuesService` is editor-scoped (not root), so it is provided here for the
 * hosted editor.
 */
@Component({
	selector: 'osee-attribute-edit-dialog',
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		MatDialogTitle,
		MatDialogContent,
		MatDialogActions,
		MatButton,
		MatIcon,
		PersistedArtifactAttributeEditorComponent,
	],
	providers: [PendingAttributeValuesService],
	template: `
		<h1 mat-dialog-title>
			<div
				class="tw-flex tw-min-w-0 tw-flex-row tw-items-center tw-gap-2">
				<mat-icon class="tw-shrink-0">edit</mat-icon>
				<span class="tw-shrink-0 tw-whitespace-nowrap tw-font-medium">
					{{ data.attr.name ?? 'Attribute' }}
				</span>
				<span
					class="tw-min-w-0 tw-truncate tw-text-base tw-opacity-60"
					[title]="data.artifactName">
					{{ data.artifactName }}
				</span>
			</div>
		</h1>
		<mat-dialog-content class="tw-pt-4">
			<osee-persisted-artifact-attribute-editor
				#editor
				[attr]="data.attr"
				[artifactId]="data.artifactId"
				[artifactApplicability]="data.applicability"
				[branchId]="data.branchId" />
		</mat-dialog-content>
		<div
			mat-dialog-actions
			align="end"
			class="tw-gap-2">
			<button
				mat-stroked-button
				class="tw-text-foreground-text"
				(click)="done()">
				Done
			</button>
		</div>
	`,
})
export class AttributeEditDialogComponent {
	protected data = inject<attributeEditDialogData>(MAT_DIALOG_DATA);
	private dialogRef =
		inject<MatDialogRef<AttributeEditDialogComponent>>(MatDialogRef);
	private editor = viewChild.required(
		PersistedArtifactAttributeEditorComponent
	);

	constructor() {
		// The text input / markdown editor commit on a ~500ms debounced blur. Closing the
		// dialog would destroy the editor before that fires, losing the edit. Flush any pending
		// edit on every close path (Done button, backdrop click, Escape) before teardown.
		this.dialogRef.beforeClosed().subscribe(() => this.editor().saveNow());
	}

	protected done() {
		this.editor().saveNow();
		this.dialogRef.close();
	}
}
