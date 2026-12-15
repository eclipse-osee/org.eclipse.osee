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
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AttributesEditorPanelComponent } from './attributes-editor-panel.component';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { tab } from '../../../types/artifact-explorer';
import { artifactWithRelationsMock } from '@osee/artifact-with-relations/testing';
import { artifactWithRelations } from '@osee/artifact-with-relations/types';
import {
	HttpResourceRef,
	provideHttpClient,
	withInterceptorsFromDi,
} from '@angular/common/http';
import { signal, WritableSignal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { attribute } from '@osee/attributes/types';
import {
	ATTRIBUTETYPEID,
	ATTRIBUTETYPEIDENUM,
	BASEATTRIBUTETYPEIDENUM,
} from '@osee/attributes/constants';
import { CurrentTransactionService } from '@osee/transactions/services';
import { NativeContentEditorComponent } from '../../../../../../shared/components/attributes-editor/native-content-editor/native-content-editor.component';
import { AttributeDeleteButtonComponent } from '@osee/shared/components';
import {
	EditorDirtyService,
	StagedAttributeService,
} from '@osee/shared/conflict-resolution';
import { UiService } from '@osee/shared/services';
import { MULTIPLICITY_ID } from '@osee/attributes/constants';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { ArtifactExplorerHttpService } from '../../../services/artifact-explorer-http.service';
import { addAttributeDialogData } from './add-attribute-dialog/add-attribute-dialog.component';

describe('AttributesEditorPanelComponent', () => {
	let component: AttributesEditorPanelComponent;
	let fixture: ComponentFixture<AttributesEditorPanelComponent>;
	let resourceValue: WritableSignal<artifactWithRelations | undefined>;
	let tx$: Subject<unknown>;
	let modifyArtifactAndMutate: ReturnType<typeof vi.fn>;
	let reloadArtifact: ReturnType<typeof vi.fn>;

	// Native content attributes; `gamma` stands in for the saved revision.
	const nativeAttrs = (
		gamma: `${number}`
	): attribute<string, ATTRIBUTETYPEID>[] => [
		{
			id: '11',
			name: 'Name',
			value: 'diagram',
			typeId: BASEATTRIBUTETYPEIDENUM.NAME,
			gammaId: gamma,
			storeType: 'String',
		},
		{
			id: '12',
			name: 'Extension',
			value: 'png',
			typeId: ATTRIBUTETYPEIDENUM.EXTENSION,
			gammaId: gamma,
			storeType: 'String',
		},
		{
			id: '13',
			name: 'Native Content',
			value: '',
			typeId: ATTRIBUTETYPEIDENUM.NATIVE_CONTENT,
			gammaId: gamma,
			storeType: 'Input Stream',
		},
	];
	const artifactAt = (gamma: `${number}`): artifactWithRelations => ({
		...artifactWithRelationsMock,
		attributes: nativeAttrs(gamma),
	});
	const replacement = (): attribute<string, ATTRIBUTETYPEID>[] => [
		{ ...nativeAttrs('1')[2], value: 'QUJD' },
	];

	const nativeEditor = () =>
		fixture.debugElement.query(By.directive(NativeContentEditorComponent));
	const editorInstance = () =>
		nativeEditor().componentInstance as NativeContentEditorComponent;
	const chooseReplacement = () => {
		nativeEditor().triggerEventHandler('updatedAttributes', replacement());
		fixture.detectChanges();
	};

	beforeEach(() => {
		tx$ = new Subject();
		modifyArtifactAndMutate = vi.fn(() => tx$.asObservable());
		TestBed.configureTestingModule({
			imports: [AttributesEditorPanelComponent, BrowserAnimationsModule],
			providers: [
				provideHttpClient(withInterceptorsFromDi()),
				provideHttpClientTesting(),
			],
		});

		// tab input
		const tabMock: tab = {
			tabId: '111',
			tabType: 'Artifact',
			tabTitle: '',
			artifact: artifactWithRelationsMock,
			branchId: '789',
			branchName: 'Some branch',
			viewId: '0',
		};

		// Minimal stub of the parent's shared resource: the component reads
		// artifactResource().value(); seed it with the mock artifact.
		resourceValue = signal<artifactWithRelations | undefined>(
			artifactWithRelationsMock
		);
		reloadArtifact = vi.fn();
		const artifactResourceStub = {
			value: resourceValue,
			reload: reloadArtifact,
		} as unknown as HttpResourceRef<artifactWithRelations | undefined>;

		fixture = TestBed.createComponent(AttributesEditorPanelComponent);
		component = fixture.componentInstance;
		fixture.componentRef.setInput('tab', tabMock);
		fixture.componentRef.setInput('artifactResource', artifactResourceStub);
		fixture.detectChanges();
	});

	it('should create', () => {
		expect(component).toBeTruthy();
	});

	describe('native content auto-save', () => {
		beforeEach(() => {
			// The panel's (scoped) transaction service is the one it injects.
			vi.spyOn(
				fixture.debugElement.injector.get(CurrentTransactionService),
				'modifyArtifactAndMutate'
			).mockImplementation(modifyArtifactAndMutate as never);
			resourceValue.set(artifactAt('1'));
			fixture.detectChanges();
		});

		it('saves as soon as a replacement file is chosen', () => {
			chooseReplacement();

			expect(modifyArtifactAndMutate).toHaveBeenCalledOnce();
			const [, , , changes] = modifyArtifactAndMutate.mock.calls[0];
			expect(changes).toEqual({ set: replacement() });
			expect(editorInstance().saveStatus()).toBe('saving');
			expect(editorInstance().pendingContent()).toBe('QUJD');
		});

		it('keeps showing the new file until the saved revision reloads', () => {
			chooseReplacement();
			tx$.next({});
			tx$.complete();
			fixture.detectChanges();

			// Transaction done, artifact not reloaded yet: no flash of the old file.
			expect(editorInstance().pendingContent()).toBe('QUJD');
			expect(editorInstance().saveStatus()).toBe('saving');

			resourceValue.set(artifactAt('2'));
			fixture.detectChanges();
			expect(editorInstance().pendingContent()).toBeNull();
			expect(editorInstance().saveStatus()).toBeNull();
			expect(editorInstance().hasUnsavedChanges()).toBe(false);
		});

		it('reloads and reports when the save is rejected as stale', () => {
			const errorText = vi.spyOn(
				fixture.debugElement.injector.get(UiService),
				'ErrorText',
				'set'
			);
			chooseReplacement();
			// Rejected for a stale gamma: a normal result, no error, no reload.
			tx$.next({ failedGammas: ['1'] });
			tx$.complete();
			fixture.detectChanges();

			expect(editorInstance().saveStatus()).toBe('error');
			expect(errorText).toHaveBeenCalledWith(
				'The file was changed by someone else, so yours was not saved. Showing the latest version.'
			);
			expect(reloadArtifact).toHaveBeenCalledOnce();

			// The other user's file arrives with a new revision and replaces the upload.
			resourceValue.set(artifactAt('2'));
			fixture.detectChanges();
			expect(editorInstance().saveStatus()).toBeNull();
			expect(editorInstance().pendingContent()).toBeNull();
		});

		it('reports a failed save and retries the same changes', () => {
			chooseReplacement();
			tx$.error(new Error('boom'));
			fixture.detectChanges();

			expect(editorInstance().saveStatus()).toBe('error');
			expect(editorInstance().pendingContent()).toBe('QUJD');

			tx$ = new Subject();
			nativeEditor().triggerEventHandler('retryRequested');
			fixture.detectChanges();
			expect(modifyArtifactAndMutate).toHaveBeenCalledTimes(2);
			expect(modifyArtifactAndMutate.mock.calls[1][3]).toEqual({
				set: replacement(),
			});
			expect(editorInstance().saveStatus()).toBe('saving');
		});

		it('discards a failed save and restores the stored file', () => {
			chooseReplacement();
			tx$.error(new Error('boom'));
			fixture.detectChanges();

			nativeEditor().triggerEventHandler('discardRequested');
			fixture.detectChanges();
			expect(editorInstance().saveStatus()).toBeNull();
			expect(editorInstance().pendingContent()).toBeNull();
			expect(editorInstance().hasUnsavedChanges()).toBe(false);
		});
	});

	describe('native content dirty and conflict handling', () => {
		const dirtyKey = `${artifactWithRelationsMock.id}-13`;
		let dirty: EditorDirtyService;

		beforeEach(() => {
			dirty = TestBed.inject(EditorDirtyService);
			vi.spyOn(
				fixture.debugElement.injector.get(CurrentTransactionService),
				'modifyArtifactAndMutate'
			).mockImplementation(modifyArtifactAndMutate as never);
			resourceValue.set(artifactAt('1'));
			fixture.detectChanges();
		});

		it('is dirty while saving and after a failure, clean once discarded', () => {
			expect(dirty.isDirty(dirtyKey)).toBe(false);
			chooseReplacement();
			expect(dirty.isDirty(dirtyKey)).toBe(true);

			tx$.error(new Error('boom'));
			fixture.detectChanges();
			expect(dirty.isDirty(dirtyKey)).toBe(true);

			nativeEditor().triggerEventHandler('discardRequested');
			fixture.detectChanges();
			expect(dirty.isDirty(dirtyKey)).toBe(false);
		});

		it('is clean once the saved revision reloads', () => {
			chooseReplacement();
			tx$.next({});
			tx$.complete();
			fixture.detectChanges();
			expect(dirty.isDirty(dirtyKey)).toBe(true);

			resourceValue.set(artifactAt('2'));
			fixture.detectChanges();
			expect(dirty.isDirty(dirtyKey)).toBe(false);
		});

		it('passes the conflict to the editor and never saves over it', () => {
			component.remoteChangeWhileDirty.set(true);
			fixture.detectChanges();
			expect(editorInstance().conflicted()).toBe(true);

			chooseReplacement();
			expect(modifyArtifactAndMutate).not.toHaveBeenCalled();
		});

		it('drops a failed file when the conflict is dismissed', () => {
			chooseReplacement();
			tx$.error(new Error('boom'));
			fixture.detectChanges();

			component.dismissAndRefresh();
			fixture.detectChanges();
			expect(editorInstance().saveStatus()).toBeNull();
			expect(editorInstance().pendingContent()).toBeNull();
			expect(dirty.isDirty(dirtyKey)).toBe(false);
		});
	});

	describe('native content delete', () => {
		const deleteButton = () =>
			nativeEditor().parent!.query(
				By.directive(AttributeDeleteButtonComponent)
			)?.componentInstance as AttributeDeleteButtonComponent | undefined;

		beforeEach(() => {
			vi.spyOn(
				fixture.debugElement.injector.get(CurrentTransactionService),
				'modifyArtifactAndMutate'
			).mockImplementation(modifyArtifactAndMutate as never);
			resourceValue.set(artifactAt('1'));
			fixture.detectChanges();
		});

		it('shows a delete button only in delete mode', () => {
			expect(deleteButton()).toBeUndefined();
			fixture.componentRef.setInput('deleteMode', true);
			fixture.detectChanges();
			expect(deleteButton()?.deletable()).toBe(true);
		});

		it('deletes the file together with its extension', () => {
			fixture.componentRef.setInput('deleteMode', true);
			fixture.detectChanges();
			nativeEditor()
				.parent!.query(By.directive(AttributeDeleteButtonComponent))
				.triggerEventHandler('delete');

			expect(modifyArtifactAndMutate).toHaveBeenCalledOnce();
			const [, , , config] = modifyArtifactAndMutate.mock.calls[0];
			expect(config).toEqual({
				delete: [nativeAttrs('1')[2], nativeAttrs('1')[1]],
			});
		});

		it('disables delete when the type requires its file', () => {
			const required = nativeAttrs('1').map((a) =>
				a.typeId === ATTRIBUTETYPEIDENUM.NATIVE_CONTENT
					? {
							...a,
							multiplicity: {
								id: MULTIPLICITY_ID.EXACTLY_ONE,
								name: 'EXACTLY_ONE',
							},
						}
					: a
			);
			resourceValue.set({
				...artifactWithRelationsMock,
				attributes: required,
			});
			fixture.componentRef.setInput('deleteMode', true);
			fixture.detectChanges();
			expect(deleteButton()?.deletable()).toBe(false);
		});
	});

	describe('adding native content', () => {
		let dialog: MatDialog;

		/**
		 * zone.js wraps FileReader by enumerating an instance's methods, but
		 * happy-dom's are non-enumerable class methods, so readAsDataURL is lost
		 * in this test environment. Stand in a minimal reader.
		 */
		class DataUrlFileReader {
			result: string | null = null;
			onload: (() => void) | null = null;
			onerror: (() => void) | null = null;
			readAsDataURL(blob: Blob): void {
				blob.arrayBuffer().then((buffer) => {
					const binary = String.fromCharCode(
						...new Uint8Array(buffer)
					);
					this.result = `data:${blob.type};base64,${btoa(binary)}`;
					this.onload?.();
				});
			}
		}

		beforeEach(() => {
			vi.stubGlobal('FileReader', DataUrlFileReader);
			dialog = fixture.debugElement.injector.get(MatDialog);
			vi.spyOn(
				fixture.debugElement.injector.get(CurrentTransactionService),
				'modifyArtifactAndMutate'
			).mockImplementation(modifyArtifactAndMutate as never);
		});

		afterEach(() => vi.unstubAllGlobals());

		it('offers no separate Extension in the add dialog', () => {
			const types = nativeAttrs('-1').slice(1);
			vi.spyOn(
				fixture.debugElement.injector.get(ArtifactExplorerHttpService),
				'getArtifactTypeAttributes'
			).mockReturnValue(of(types));
			const open = vi.spyOn(dialog, 'open').mockReturnValue({
				afterClosed: () => of(undefined),
			} as never);

			component.openAddAttributeDialog();

			const data = open.mock.calls[0][1]?.data as addAttributeDialogData;
			expect(data.allAttributeTypes.map((t) => t.typeId)).toEqual([
				ATTRIBUTETYPEIDENUM.NATIVE_CONTENT,
			]);
		});

		it('picks a file instead of adding an empty Native Content', async () => {
			const file = new File(['pdf-bytes'], 'plan.pdf', {
				type: 'application/pdf',
			});
			const open = vi.spyOn(dialog, 'open').mockReturnValue({
				afterClosed: () => of(file),
			} as never);

			component['addAttributes']([nativeAttrs('-1')[2]]);
			// Worded for adding a first file, not "Update File".
			expect(open.mock.calls[0][1]?.data).toMatchObject({
				mode: 'add',
				attributeName: 'Native Content',
			});

			await vi.waitFor(() =>
				expect(modifyArtifactAndMutate).toHaveBeenCalledOnce()
			);
			const [, , , config] = modifyArtifactAndMutate.mock.calls[0];
			expect(config.add).toEqual([
				expect.objectContaining({
					id: '-1',
					typeId: ATTRIBUTETYPEIDENUM.NATIVE_CONTENT,
					value: btoa('pdf-bytes'),
				}),
				expect.objectContaining({
					id: '-1',
					typeId: ATTRIBUTETYPEIDENUM.EXTENSION,
					value: 'pdf',
				}),
			]);
			expect(config.set).toBeUndefined();
		});

		const otherType: attribute<string, ATTRIBUTETYPEID> = {
			id: '-1',
			name: 'Annotation',
			value: '',
			typeId: '1152921504606847090' as ATTRIBUTETYPEID,
			gammaId: '-1',
			storeType: 'String',
		};

		it('adds the file and other chosen attributes in one transaction', async () => {
			const file = new File(['png'], 'logo.png', { type: 'image/png' });
			vi.spyOn(dialog, 'open').mockReturnValue({
				afterClosed: () => of(file),
			} as never);

			component['addAttributes']([nativeAttrs('-1')[2], otherType]);

			await vi.waitFor(() =>
				expect(modifyArtifactAndMutate).toHaveBeenCalled()
			);
			expect(modifyArtifactAndMutate).toHaveBeenCalledOnce();
			const [, , , config] = modifyArtifactAndMutate.mock.calls[0];
			expect(config.add.map((a: { typeId: string }) => a.typeId)).toEqual(
				[
					ATTRIBUTETYPEIDENUM.NATIVE_CONTENT,
					ATTRIBUTETYPEIDENUM.EXTENSION,
					otherType.typeId,
				]
			);
		});

		it('still adds the other attributes when the file picker is cancelled', async () => {
			vi.spyOn(dialog, 'open').mockReturnValue({
				afterClosed: () => of(undefined),
			} as never);

			component['addAttributes']([nativeAttrs('-1')[2], otherType]);

			await vi.waitFor(() =>
				expect(modifyArtifactAndMutate).toHaveBeenCalledOnce()
			);
			const [, , , config] = modifyArtifactAndMutate.mock.calls[0];
			expect(config.add).toEqual([
				expect.objectContaining({ typeId: otherType.typeId }),
			]);
		});

		it('refuses a file while conflicted but still stages the others', () => {
			const open = vi.spyOn(dialog, 'open');
			const errorText = vi.spyOn(
				fixture.debugElement.injector.get(UiService),
				'ErrorText',
				'set'
			);
			component.remoteChangeWhileDirty.set(true);

			component['addAttributes']([nativeAttrs('-1')[2], otherType]);

			expect(open).not.toHaveBeenCalled();
			expect(modifyArtifactAndMutate).not.toHaveBeenCalled();
			expect(errorText).toHaveBeenCalledWith(
				'Resolve the pending conflict before adding a file.'
			);
			const staged = fixture.debugElement.injector
				.get(StagedAttributeService)
				.getAll();
			expect(staged.map(({ attr }) => attr.typeId)).toEqual([
				otherType.typeId,
			]);
		});

		it('adds nothing when the file picker is cancelled', async () => {
			vi.spyOn(dialog, 'open').mockReturnValue({
				afterClosed: () => of(undefined),
			} as never);

			component['addAttributes']([nativeAttrs('-1')[2]]);
			await fixture.whenStable();
			expect(modifyArtifactAndMutate).not.toHaveBeenCalled();
		});
	});
});
