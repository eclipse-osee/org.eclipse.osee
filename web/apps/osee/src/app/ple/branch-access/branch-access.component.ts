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
import {
	MatAutocomplete,
	MatAutocompleteTrigger,
} from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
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
import { UserDataAccountService } from '@osee/auth';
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
import { isValidBranchId, summarizeServerError } from '@osee/shared/utils';
import {
	catchError,
	debounceTime,
	distinctUntilChanged,
	filter,
	map,
	Observable,
	of,
	startWith,
	Subject,
	switchMap,
	take,
	tap,
} from 'rxjs';
import { ActraPageTitleComponent } from '../../actra/actra-page-title/actra-page-title.component';
import {
	BranchAccessConfirmDialogComponent,
	branchAccessConfirmData,
} from './branch-access-confirm-dialog.component';

const PERMISSION_LABELS: Record<permissionEnum, string> = {
	[permissionEnum.NONE]: 'None',
	[permissionEnum.READ]: 'Read',
	[permissionEnum.WRITE]: 'Write',
	[permissionEnum.USER_LOCK]: 'Lock',
	[permissionEnum.FULLACCESS]: 'Full Access',
	[permissionEnum.DENY]: 'Deny',
};

/**
 * Permissions a branch entry can be given. Lock is an artifact concept the access cache skips for
 * branches, and None is easy to confuse with Deny, so neither is offered.
 */
const PERMISSION_CHOICES: readonly permissionEnum[] = [
	permissionEnum.READ,
	permissionEnum.WRITE,
	permissionEnum.FULLACCESS,
	permissionEnum.DENY,
];

/** How much a permission allows, for spotting a change that takes access away. */
const ACCESS_LEVEL: Record<permissionEnum, number> = {
	[permissionEnum.NONE]: 0,
	[permissionEnum.DENY]: 0,
	[permissionEnum.READ]: 1,
	[permissionEnum.WRITE]: 2,
	[permissionEnum.USER_LOCK]: 2,
	[permissionEnum.FULLACCESS]: 3,
};

@Component({
	selector: 'osee-branch-access',
	imports: [
		ActraPageTitleComponent,
		BranchPickerComponent,
		HelpAnchorDirective,
		HelpButtonComponent,
		MatAutocomplete,
		MatAutocompleteTrigger,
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
	templateUrl: './branch-access.component.html',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BranchAccessComponent {
	private readonly uiService = inject(UiService);
	private readonly accessService = inject(BranchAccessService);
	private readonly dialog = inject(MatDialog);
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
	protected readonly permissionChoices = PERMISSION_CHOICES;

	private readonly currentUserId = toSignal(
		inject(UserDataAccountService).user.pipe(
			map((user): string => user.id)
		),
		{ initialValue: '' }
	);

	protected readonly branchId = toSignal(this.uiService.id, {
		initialValue: '',
	});
	protected readonly hasBranch = computed(() =>
		isValidBranchId(this.branchId())
	);
	protected readonly isCommon = computed(
		() => this.branchId() === COMMON_BRANCH_ID
	);
	private readonly accessBranchId = computed(() =>
		this.hasBranch() && !this.isCommon() ? this.branchId() : ''
	);

	/** The user's own access, kept current. `null` while loading, `undefined` if the load failed. */
	protected readonly myAccess = toSignal(
		toObservable(this.accessBranchId).pipe(
			switchMap((branchId) =>
				branchId
					? this.accessService
							.watchEffectiveAccess(branchId)
							.pipe(startWith(null))
					: of(null)
			)
		),
		{ initialValue: null }
	);

	/** Viewing and changing entries is limited to Osee Admins (enforced by the server too). */
	protected readonly canModify = computed(
		() => this.myAccess()?.canModifyAccess === true
	);

	/** Re-reads entries after a failed or cancelled change so controls drop the value the user picked. */
	private readonly aclReload = new Subject<void>();
	private readonly aclBranchId = computed(() =>
		this.canModify() ? this.accessBranchId() : ''
	);

	/** Entries, kept current. `null` while loading, `undefined` if the load failed. */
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

	protected readonly subjectFilter = signal('');
	protected readonly selectedSubject = signal<branchAclSubject | undefined>(
		undefined
	);
	protected readonly newPermission = signal<permissionEnum>(
		permissionEnum.READ
	);

	/** Only admins can search users and groups, so nothing is requested for anyone else. */
	private readonly subjectSearch = computed(() =>
		this.canModify() ? this.subjectFilter().trim() : null
	);
	protected readonly subjects = toSignal(
		toObservable(this.subjectSearch).pipe(
			debounceTime(250),
			distinctUntilChanged(),
			switchMap((search) =>
				search === null
					? of([] as branchAclSubject[])
					: this.accessService
							.searchSubjects(search)
							.pipe(
								catchError(() => of([] as branchAclSubject[]))
							)
			)
		),
		{ initialValue: [] as branchAclSubject[] }
	);
	protected readonly addDisabledReason = computed(() =>
		this.selectedSubject() ? '' : 'Select a user or group to add.'
	);

	protected permissionLabel(permission: permissionEnum) {
		return PERMISSION_LABELS[permission] ?? permission;
	}

	/** The offered choices, plus the entry's own value if it was set elsewhere (e.g. Lock). */
	protected rowPermissions(entry: branchAclEntry): readonly permissionEnum[] {
		return PERMISSION_CHOICES.includes(entry.permission)
			? PERMISSION_CHOICES
			: [entry.permission, ...PERMISSION_CHOICES];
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
		// An existing entry goes through the change path so lowering it still asks first.
		const existing = this.aclRows().find(
			(row) => row.subjectId === subject.id
		);
		if (existing) {
			if (existing.permission === this.newPermission()) {
				this.resetSubject();
			} else {
				this.changePermission(existing, this.newPermission(), () =>
					this.resetSubject()
				);
			}
			return;
		}
		this.runChange(
			this.accessService.setAcl(
				this.branchId(),
				subject.id,
				this.newPermission()
			),
			`add ${subject.name}`,
			() => this.resetSubject()
		);
	}

	protected changePermission(
		entry: branchAclEntry,
		permission: permissionEnum,
		onSuccess?: () => void
	) {
		const request = () =>
			this.accessService.setAcl(
				this.branchId(),
				entry.subjectId,
				permission
			);
		const action = `change ${entry.subjectName}`;
		const lowers =
			ACCESS_LEVEL[permission] < ACCESS_LEVEL[entry.permission];
		const warnings = lowers ? this.accessLossWarnings(entry) : [];
		if (warnings.length === 0) {
			this.runChange(request(), action, onSuccess);
			return;
		}
		this.confirmThenRun(
			{
				title: 'Lower Access',
				message: `Change ${entry.subjectName} from ${this.permissionLabel(entry.permission)} to ${this.permissionLabel(permission)}?`,
				warnings,
				confirmLabel: 'Change',
				destructive: false,
			},
			request,
			action,
			onSuccess
		);
	}

	protected removeEntry(entry: branchAclEntry) {
		const warnings = this.accessLossWarnings(entry);
		if (this.aclRows().length === 1) {
			warnings.push(
				'This is the last entry. The branch will return to its default access.'
			);
		}
		this.confirmThenRun(
			{
				title: 'Remove Access',
				message: `Remove ${entry.subjectName}'s access to this branch?`,
				warnings,
				confirmLabel: 'Remove',
				destructive: true,
			},
			() =>
				this.accessService.removeAcl(this.branchId(), entry.subjectId),
			`remove ${entry.subjectName}`
		);
	}

	/** Consequences of taking access away from `entry`. Group membership is not known here. */
	private accessLossWarnings(entry: branchAclEntry): string[] {
		const warnings: string[] = [];
		if (entry.subjectId === this.currentUserId()) {
			warnings.push(
				'This is your own entry. You may lose the ability to edit this branch.'
			);
		}
		const fullAccessCount = this.aclRows().filter(
			(row) => row.permission === permissionEnum.FULLACCESS
		).length;
		if (
			entry.permission === permissionEnum.FULLACCESS &&
			fullAccessCount === 1
		) {
			warnings.push('This is the last Full Access entry on this branch.');
		}
		return warnings;
	}

	private confirmThenRun(
		data: branchAccessConfirmData,
		request: () => Observable<void>,
		action: string,
		onSuccess?: () => void
	) {
		const confirmed$ = this.dialog
			.open(BranchAccessConfirmDialogComponent, { data })
			.afterClosed()
			.pipe(
				take(1),
				// Cancelled: re-read so a permission dropdown drops the value just picked.
				tap((ok) => {
					if (ok !== true) {
						this.aclReload.next();
					}
				}),
				filter((ok) => ok === true),
				switchMap(() => request())
			);
		this.runChange(confirmed$, action, onSuccess);
	}

	// On success the access_changed event (emitted locally by the mutation) refreshes every view.
	private runChange(
		request: Observable<void>,
		action: string,
		onSuccess?: () => void
	) {
		request.pipe(take(1)).subscribe({
			next: () => onSuccess?.(),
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

export default BranchAccessComponent;
