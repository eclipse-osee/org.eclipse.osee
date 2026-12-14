/*********************************************************************
 * Copyright (c) 2023 Boeing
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
import { CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { AsyncPipe, NgClass } from '@angular/common';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	input,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { HttpResourceRef } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatList } from '@angular/material/list';
import { ExpandIconComponent } from '@osee/shared/components';
import { UiService } from '@osee/shared/services';
import { CurrentTransactionService } from '@osee/transactions/services';
import { RELATIONTYPEID } from '@osee/shared/types/constants';
import {
	BehaviorSubject,
	filter,
	iif,
	of,
	shareReplay,
	switchMap,
	take,
	tap,
} from 'rxjs';
import { ArtifactExplorerHttpService } from '../../../services/artifact-explorer-http.service';
import { ArtifactExplorerTabService } from '../../../services/artifact-explorer-tab.service';
import { ArtifactIconService } from '../../../services/artifact-icon.service';
import {
	artifactWithRelations,
	artifactTypeIcon,
	artifactRelation,
	artifactRelationSide,
} from '@osee/artifact-with-relations/types';
import { ArtifactExplorerEditAccessService } from '../../../services/artifact-explorer-edit-access.service';
import { RelationDeleteDialogComponent } from '../relation-delete-dialog/relation-delete-dialog.component';
import { RelationDropListDirective } from './relation-drop-list.directive';

@Component({
	selector: 'osee-relations-editor-panel',
	imports: [
		NgClass,
		AsyncPipe,
		MatIcon,
		CdkDropList,
		RelationDropListDirective,
		MatList,
		ExpandIconComponent,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './relations-editor-panel.component.html',
})
export class RelationsEditorPanelComponent {
	private artExpHttpService = inject(ArtifactExplorerHttpService);
	private tabService = inject(ArtifactExplorerTabService);
	private currentTxService = inject(CurrentTransactionService);
	private uiService = inject(UiService);
	private dialog = inject(MatDialog);
	private artifactIconService = inject(ArtifactIconService);

	artifactId = input.required<`${number}`>();
	branchId = input.required<string>();
	/** Why this tab's branch is read-only; the tab's branch can differ from the selected one. */
	private readonly readOnlyReason = inject(
		ArtifactExplorerEditAccessService
	).readOnlyReasonFor(this.branchId);
	viewId = input.required<string>();
	editable = input.required<boolean>();
	/** Shared artifact resource from parent (includes relations). */
	artifactResource =
		input.required<HttpResourceRef<artifactWithRelations | undefined>>();

	private _hierarchyEditable = computed(() => this.editable());

	/** Derived from parent's shared resource — no separate HTTP call. */
	artWithRelation$ = toObservable(
		computed(() => this.artifactResource().value())
	).pipe(
		filter(
			(art): art is artifactWithRelations =>
				art !== undefined && art !== null
		),
		shareReplay({ bufferSize: 1, refCount: true }),
		takeUntilDestroyed()
	);

	getIconClasses(icon: artifactTypeIcon) {
		return (
			this.artifactIconService.getIconClass(icon) +
			' ' +
			this.artifactIconService.getIconVariantClass(icon)
		);
	}

	toggleExpand(identifier: string) {
		const newArray = this.dropdownsOpen.value;
		const index = newArray.indexOf(identifier);
		if (index !== -1) {
			newArray.splice(index, 1);
			this.dropdownsOpen.next(newArray);
		} else {
			this.dropdownsOpen.value.push(identifier);
		}
	}

	addRelationOnItemDropped(
		event: CdkDragDrop<artifactWithRelations[]>,
		relation: artifactRelation,
		side: artifactRelationSide
	): void {
		const droppedArt: artifactWithRelations = event.item.data;
		if (!this.editable() || !this._hierarchyEditable()) {
			const reason = this.readOnlyReason();
			this.uiService.ErrorText = reason
				? `Relations can not be changed: ${reason}`
				: 'Relations can not be changed on this artifact.';
			return;
		}
		this.currentTxService
			.addRelationAndMutate('Adding relation in artifact explorer', {
				typeId: relation.relationTypeToken.id as RELATIONTYPEID,
				aArtId: side.isSideA ? droppedArt.id : this.artifactId(),
				bArtId: side.isSideA ? this.artifactId() : droppedArt.id,
				afterArtifact: 'end',
			})
			.pipe(
				take(1),
				tap(() => {
					this.uiService.updatedArtifact = this.artifactId();
				})
			)
			.subscribe();
	}

	deleteRelation(
		otherArt: artifactWithRelations,
		relation: artifactRelation,
		side: artifactRelationSide
	) {
		this.artWithRelation$
			.pipe(
				take(1),
				switchMap((art) =>
					this.dialog
						.open(RelationDeleteDialogComponent, {
							data: {
								sideAName: otherArt.name,
								sideBName: art.name,
							},
						})
						.afterClosed()
						.pipe(
							take(1),
							switchMap((dialogResult: string) =>
								iif(
									() => dialogResult === 'ok',
									this.currentTxService
										.deleteRelationAndMutate(
											'Deleting relation in artifact explorer',
											{
												typeId: relation
													.relationTypeToken
													.id as RELATIONTYPEID,
												aArtId: side.isSideA
													? otherArt.id
													: art.id,
												bArtId: side.isSideA
													? art.id
													: otherArt.id,
											}
										)
										.pipe(
											take(1),
											tap(() => {
												this.uiService.updatedArtifact =
													this.artifactId();
											})
										),
									of()
								)
							)
						)
				)
			)
			.subscribe();
	}

	// track the state of the UI as relation dropdowns expand and collapse
	dropdownsOpen = new BehaviorSubject<string[]>([]);

	addTab(artifact: artifactWithRelations) {
		this.tabService.addArtifactTabOnBranch(
			{
				...artifact,
				editable: this.editable(),
			},
			this.branchId(),
			this.viewId()
		);
	}
}
