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
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
	MAT_DIALOG_DATA,
	MatDialogActions,
	MatDialogClose,
	MatDialogContent,
	MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

export type branchAccessConfirmData = {
	title: string;
	message: string;
	/** Consequences the user should weigh, e.g. losing their own access. */
	warnings: string[];
	confirmLabel: string;
	/** Styles the confirm button as destructive (removals). */
	destructive: boolean;
};

/** Closes with `true` when the user confirms. */
@Component({
	selector: 'osee-branch-access-confirm-dialog',
	imports: [
		MatButton,
		MatDialogActions,
		MatDialogClose,
		MatDialogContent,
		MatDialogTitle,
		MatIcon,
	],
	template: `
		<h1 mat-dialog-title>
			<div class="tw-flex tw-flex-row tw-items-center tw-gap-2">
				<mat-icon>lock</mat-icon>
				{{ data.title }}
			</div>
		</h1>
		<mat-dialog-content class="tw-flex tw-flex-col tw-gap-2">
			<p>{{ data.message }}</p>
			@for (warning of data.warnings; track warning) {
				<p class="tw-text-warning">{{ warning }}</p>
			}
		</mat-dialog-content>
		<div
			mat-dialog-actions
			align="end"
			class="tw-gap-2">
			<button
				mat-stroked-button
				class="tw-text-foreground-text"
				[mat-dialog-close]="false">
				Cancel
			</button>
			<button
				mat-stroked-button
				[class.tw-text-warning]="data.destructive"
				[mat-dialog-close]="true">
				{{ data.confirmLabel }}
			</button>
		</div>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BranchAccessConfirmDialogComponent {
	protected readonly data = inject<branchAccessConfirmData>(MAT_DIALOG_DATA);
}
