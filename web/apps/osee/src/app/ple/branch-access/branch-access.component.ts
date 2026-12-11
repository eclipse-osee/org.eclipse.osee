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
	computed,
	inject,
	signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import {
	MatFormField,
	MatLabel,
	MatSuffix,
} from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import {
	MatCell,
	MatCellDef,
	MatColumnDef,
	MatHeaderCell,
	MatHeaderCellDef,
	MatHeaderRow,
	MatHeaderRowDef,
	MatRow,
	MatRowDef,
	MatTable,
} from '@angular/material/table';
import { MatTooltip } from '@angular/material/tooltip';
import {
	BranchPickerComponent,
	HelpAnchorDirective,
	HelpButtonComponent,
	HelpTopicRegistryService,
} from '@osee/shared/components';
import {
	BranchAccessService,
	BranchRoutedUIService,
	UiService,
} from '@osee/shared/services';
import {
	branchAclEntry,
	branchAclSubject,
	COMMON_BRANCH_ID,
	permissionEnum,
} from '@osee/shared/types';
import {
	catchError,
	debounceTime,
	distinctUntilChanged,
	Observable,
	of,
	startWith,
	Subject,
	switchMap,
	take,
} from 'rxjs';
import { ActraPageTitleComponent } from '../../actra/actra-page-title/actra-page-title.component';

const PERMISSION_LABELS: Record<permissionEnum, string> = {
	[permissionEnum.NONE]: 'None',
	[permissionEnum.READ]: 'Read',
	[permissionEnum.WRITE]: 'Write',
	[permissionEnum.USER_LOCK]: 'Lock',
	[permissionEnum.FULLACCESS]: 'Full Access',
	[permissionEnum.DENY]: 'Deny',
};

@Component({
	selector: 'osee-branch-access',
	imports: [
		ActraPageTitleComponent,
		BranchPickerComponent,
		HelpAnchorDirective,
		HelpButtonComponent,
		MatAutocompleteModule,
		MatButton,
		MatCell,
		MatCellDef,
		MatColumnDef,
		MatFormField,
		MatHeaderCell,
		MatHeaderCellDef,
		MatHeaderRow,
		MatHeaderRowDef,
		MatIcon,
		MatIconButton,
		MatInput,
		MatLabel,
		MatOption,
		MatRow,
		MatRowDef,
		MatSelect,
		MatSuffix,
		MatTable,
		MatTooltip,
	],
	template: `
		<div class="tw-flex tw-items-center tw-pr-6">
			<osee-actra-page-title
				title="Branch Access"
				icon="lock" />
			<span class="tw-flex-1"></span>
			<osee-help-button topicId="branch-access" />
		</div>
		<div class="tw-w-96 tw-max-w-full tw-px-6 tw-pb-4 tw-pt-2">
			<osee-branch-picker />
		</div>
		@if (!hasBranch()) {
			<div class="tw-p-6 tw-text-sm tw-opacity-50">
				Select a branch above to view and manage its access.
			</div>
		} @else if (isCommon()) {
			<div class="tw-p-6 tw-text-sm tw-opacity-50">
				Access can not be set on the Common branch. In the artifact
				explorer, only OSEE admins can edit it.
			</div>
		} @else {
			<div class="tw-flex tw-flex-col tw-gap-4 tw-px-6 tw-pb-6">
				<div
					class="tw-text-sm"
					oseeHelpAnchor="branch-access-summary">
					@if (myAccess(); as access) {
						Your access on this branch:
						<span class="tw-font-bold">{{
							permissionLabel(access.permission)
						}}</span>
						({{ access.canWrite ? 'can edit' : 'read only' }}).
					} @else {
						Checking your access on this branch.
					}
				</div>
				<div class="tw-text-sm tw-opacity-50">
					With no entries, working branches are open to everyone and
					baseline branches are read only. Once an entry exists, only
					the listed users and groups have access.
				</div>
				<table
					mat-table
					[dataSource]="aclRows()"
					oseeHelpAnchor="branch-access-table"
					aria-label="Branch access entries">
					<ng-container matColumnDef="subject">
						<th
							mat-header-cell
							*matHeaderCellDef>
							User or Group
						</th>
						<td
							mat-cell
							*matCellDef="let entry">
							{{ entry.subjectName }}
						</td>
					</ng-container>
					<ng-container matColumnDef="permission">
						<th
							mat-header-cell
							*matHeaderCellDef>
							Permission
						</th>
						<td
							mat-cell
							*matCellDef="let entry">
							<span
								[matTooltip]="
									canModify() ? '' : disabledReason()
								">
								<mat-form-field
									appearance="outline"
									subscriptSizing="dynamic"
									class="tw-w-40">
									<mat-select
										[value]="entry.permission"
										[disabled]="!canModify()"
										[attr.aria-label]="
											'Permission for ' +
											entry.subjectName
										"
										(selectionChange)="
											changePermission(
												entry,
												$event.value
											)
										">
										@for (
											permission of permissions;
											track permission
										) {
											<mat-option [value]="permission">{{
												permissionLabel(permission)
											}}</mat-option>
										}
									</mat-select>
								</mat-form-field>
							</span>
						</td>
					</ng-container>
					<ng-container matColumnDef="actions">
						<th
							mat-header-cell
							*matHeaderCellDef></th>
						<td
							mat-cell
							*matCellDef="let entry">
							<span
								[matTooltip]="
									canModify() ? 'Remove' : disabledReason()
								">
								<button
									mat-icon-button
									class="tw-text-warning"
									[disabled]="!canModify()"
									[attr.aria-label]="
										'Remove ' + entry.subjectName
									"
									(click)="removeEntry(entry)">
									<mat-icon>delete</mat-icon>
								</button>
							</span>
						</td>
					</ng-container>
					<tr
						mat-header-row
						*matHeaderRowDef="columns"></tr>
					<tr
						mat-row
						*matRowDef="let row; columns: columns"></tr>
				</table>
				@if (acl() === undefined) {
					<div class="tw-text-sm tw-text-warning">
						Access entries could not be loaded.
					</div>
				} @else if (acl()?.length === 0) {
					<div class="tw-text-sm tw-opacity-50">
						No access entries. This branch uses its default access.
					</div>
				}
				<div
					class="tw-flex tw-items-start tw-gap-4 tw-pt-2"
					oseeHelpAnchor="branch-access-add">
					<mat-form-field
						appearance="outline"
						subscriptSizing="dynamic"
						class="tw-w-80">
						<mat-label>User or Group</mat-label>
						<input
							matInput
							[matAutocomplete]="subjectAuto"
							[value]="subjectFilter()"
							[disabled]="!canModify()"
							(input)="updateSubjectFilter($event)" />
						@if (selectedSubject()) {
							<button
								matSuffix
								mat-icon-button
								aria-label="Clear selection"
								(mousedown)="clearSubject($event)">
								<mat-icon>close</mat-icon>
							</button>
						}
						<mat-autocomplete
							#subjectAuto="matAutocomplete"
							[displayWith]="displaySubject"
							(optionSelected)="
								selectSubject($event.option.value)
							">
							@for (subject of subjects(); track subject.id) {
								<mat-option [value]="subject">
									<mat-icon>{{
										subject.group ? 'group' : 'person'
									}}</mat-icon>
									{{ subject.name }}
								</mat-option>
							}
						</mat-autocomplete>
					</mat-form-field>
					<mat-form-field
						appearance="outline"
						subscriptSizing="dynamic"
						class="tw-w-40">
						<mat-label>Permission</mat-label>
						<mat-select
							[value]="newPermission()"
							[disabled]="!canModify()"
							(selectionChange)="newPermission.set($event.value)">
							@for (permission of permissions; track permission) {
								<mat-option [value]="permission">{{
									permissionLabel(permission)
								}}</mat-option>
							}
						</mat-select>
					</mat-form-field>
					<span
						class="tw-pt-2"
						[matTooltip]="addDisabledReason()">
						<button
							mat-stroked-button
							[disabled]="addDisabledReason() !== ''"
							(click)="addEntry()">
							Add
						</button>
					</span>
				</div>
			</div>
		}
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BranchAccessComponent {
	private readonly uiService = inject(UiService);
	private readonly accessService = inject(BranchAccessService);
	// Load-bearing: instantiating BranchRoutedUIService wires up the sync that
	// reads branchId/branchType from the URL query params into uiService.
	private readonly _branchRouter = inject(BranchRoutedUIService);
	private readonly helpRegistry = inject(HelpTopicRegistryService);

	private readonly _registerHelp = this.helpRegistry.register({
		id: 'branch-access',
		label: 'Branch Access',
		markdownPath: 'assets/help/branch-access/overview.md',
		sections: [
			{
				id: 'your-access',
				label: 'Your Access',
				anchorId: 'branch-access-summary',
			},
			{ id: 'default-access', label: 'Default Access', anchorId: '' },
			{
				id: 'who-can-change-access',
				label: 'Who Can Change Access',
				anchorId: '',
			},
			{
				id: 'permissions',
				label: 'Permissions',
				anchorId: 'branch-access-table',
			},
			{
				id: 'adding-an-entry',
				label: 'Adding an Entry',
				anchorId: 'branch-access-add',
			},
			{
				id: 'changing-or-removing-an-entry',
				label: 'Changing or Removing an Entry',
				anchorId: 'branch-access-table',
			},
			{
				id: 'the-common-branch',
				label: 'The Common Branch',
				anchorId: '',
			},
			{
				id: 'effect-on-the-artifact-explorer',
				label: 'Effect on the Artifact Explorer',
				anchorId: '',
			},
		],
	});

	protected readonly columns = ['subject', 'permission', 'actions'];
	protected readonly permissions = Object.values(permissionEnum);

	protected readonly branchId = toSignal(this.uiService.id, {
		initialValue: '',
	});
	protected readonly hasBranch = computed(() => {
		const id = this.branchId();
		return id !== '' && id !== '-1' && id !== '0';
	});
	protected readonly isCommon = computed(
		() => this.branchId() === COMMON_BRANCH_ID
	);
	private readonly aclBranchId = computed(() =>
		this.hasBranch() && !this.isCommon() ? this.branchId() : ''
	);

	/** Re-reads entries after a failed change so controls drop the value the user picked. */
	private readonly aclReload = new Subject<void>();

	/**
	 * Entries and the user's own access are event-driven: any change to this branch's access, by
	 * this user or another, refreshes them. `null` while loading, `undefined` if the load failed.
	 */
	protected readonly acl = toSignal(
		toObservable(this.aclBranchId).pipe(
			switchMap((branchId) =>
				branchId
					? this.accessService
							.watchAcl(branchId, this.aclReload)
							.pipe(startWith(null))
					: of([] as branchAclEntry[])
			)
		),
		{ initialValue: null }
	);
	protected readonly aclRows = computed(() => this.acl() ?? []);

	protected readonly myAccess = toSignal(
		toObservable(this.aclBranchId).pipe(
			switchMap((branchId) =>
				branchId
					? this.accessService.watchEffectiveAccess(branchId)
					: of(undefined)
			)
		)
	);

	protected readonly canModify = computed(
		() => this.myAccess()?.canModifyAccess === true
	);
	protected readonly disabledReason = computed(() =>
		this.myAccess() === undefined
			? 'Checking your access on this branch.'
			: 'Changing access requires the Osee Access Admin role, or full access on a branch that already has entries.'
	);

	protected readonly subjectFilter = signal('');
	protected readonly selectedSubject = signal<branchAclSubject | undefined>(
		undefined
	);
	protected readonly newPermission = signal<permissionEnum>(
		permissionEnum.READ
	);
	protected readonly subjects = toSignal(
		toObservable(this.subjectFilter).pipe(
			debounceTime(250),
			distinctUntilChanged(),
			switchMap((filter) =>
				this.accessService
					.searchSubjects(filter.trim())
					.pipe(catchError(() => of([] as branchAclSubject[])))
			)
		),
		{ initialValue: [] as branchAclSubject[] }
	);
	protected readonly addDisabledReason = computed(() => {
		if (!this.canModify()) {
			return this.disabledReason();
		}
		return this.selectedSubject() ? '' : 'Select a user or group to add.';
	});

	protected permissionLabel(permission: permissionEnum) {
		return PERMISSION_LABELS[permission] ?? permission;
	}

	protected displaySubject(subject: branchAclSubject | string | null) {
		return typeof subject === 'string' ? subject : (subject?.name ?? '');
	}

	protected updateSubjectFilter(event: Event) {
		this.subjectFilter.set((event.target as HTMLInputElement).value);
		this.selectedSubject.set(undefined);
	}

	protected selectSubject(subject: branchAclSubject) {
		this.selectedSubject.set(subject);
		this.subjectFilter.set(subject.name);
	}

	protected clearSubject(event: Event) {
		event.preventDefault();
		event.stopPropagation();
		this.resetSubject();
	}

	private resetSubject() {
		this.selectedSubject.set(undefined);
		this.subjectFilter.set('');
	}

	protected addEntry() {
		const subject = this.selectedSubject();
		if (!subject) {
			return;
		}
		this.applyChange(
			this.accessService.setAcl(
				this.branchId(),
				subject.id,
				this.newPermission()
			),
			`add ${subject.name}`
		);
		this.resetSubject();
	}

	protected changePermission(
		entry: branchAclEntry,
		permission: permissionEnum
	) {
		this.applyChange(
			this.accessService.setAcl(
				this.branchId(),
				entry.subjectId,
				permission
			),
			`change ${entry.subjectName}`
		);
	}

	protected removeEntry(entry: branchAclEntry) {
		this.applyChange(
			this.accessService.removeAcl(this.branchId(), entry.subjectId),
			`remove ${entry.subjectName}`
		);
	}

	// On success the access_changed event (emitted locally by the mutation) refreshes every view.
	private applyChange(request: Observable<void>, action: string) {
		request.pipe(take(1)).subscribe({
			error: (err) => {
				this.aclReload.next();
				this.uiService.setErrorTextAndDetails(
					`Failed to ${action}.`,
					summarizeServerError(err)
				);
			},
		});
	}
}

const MAX_ERROR_DETAILS_LENGTH = 300;

/**
 * A short, readable reason for a failed request. Server exceptions return the full Java stack trace
 * as the body; only its leading message lines are useful to a user, so frames are dropped and the
 * text is capped.
 */
export function summarizeServerError(err: unknown): string {
	const response = err as { error?: unknown; message?: string };
	const body =
		typeof response.error === 'string' ? response.error.trim() : '';
	if (body === '') {
		return response.message ?? 'Unknown error';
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

export default BranchAccessComponent;
