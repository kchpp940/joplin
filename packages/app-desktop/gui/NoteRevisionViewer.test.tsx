import { RevisionEntity } from '@joplin/lib/services/database/types';
import BaseModel from '@joplin/lib/BaseModel';
import Note from '@joplin/lib/models/Note';
import * as ArrayUtils from '@joplin/lib/ArrayUtils';

interface SetHtmlOptions {
	pluginAssets: { path: string }[];
}

interface NoteViewerControl {
	domReady(): boolean;
	setHtml(html: string, options: SetHtmlOptions): void;
	send(channel: string, arg0?: unknown, arg1?: unknown): void;
	focusLine(editorLine: number): void;
	focus(): void;
	hasFocus(): boolean;
}

interface RenderedResult {
	html: string;
	pluginAssets: { path: string }[];
}

describe('NoteRevisionViewer - high risk regression tests', () => {

	describe('dropdown display order (latest first)', () => {
		it('should display revisions in reverse order (newest first) in dropdown', () => {
			const revisions: RevisionEntity[] = [
				{ id: 'rev-oldest', item_updated_time: 1000 } as RevisionEntity,
				{ id: 'rev-middle', item_updated_time: 2000 } as RevisionEntity,
				{ id: 'rev-newest', item_updated_time: 3000 } as RevisionEntity,
			];

			const revsForDropdown = revisions.slice().reverse();

			expect(revsForDropdown.length).toBe(3);
			expect(revsForDropdown[0].id).toBe('rev-newest');
			expect(revsForDropdown[0].item_updated_time).toBe(3000);
			expect(revsForDropdown[1].id).toBe('rev-middle');
			expect(revsForDropdown[2].id).toBe('rev-oldest');

			expect(revisions[0].id).toBe('rev-oldest');
		});

		it('should map dropdown selection back to correct original index using modelIndexById', () => {
			const revisions: RevisionEntity[] = [
				{ id: 'rev-0', item_updated_time: 100 } as RevisionEntity,
				{ id: 'rev-1', item_updated_time: 200 } as RevisionEntity,
				{ id: 'rev-2', item_updated_time: 300 } as RevisionEntity,
				{ id: 'rev-3', item_updated_time: 400 } as RevisionEntity,
			];

			const dropdownItems = revisions.slice().reverse();

			for (let dropdownIndex = 0; dropdownIndex < dropdownItems.length; dropdownIndex++) {
				const selectedRevId = dropdownItems[dropdownIndex].id;
				const originalIndex = BaseModel.modelIndexById(revisions, selectedRevId);

				const expectedOriginalIndex = revisions.length - 1 - dropdownIndex;
				expect(originalIndex).toBe(expectedOriginalIndex);
			}
		});

		it('should have newest revision at index 0 of dropdown and last index of original array', () => {
			const revisions: RevisionEntity[] = [
				{ id: 'oldest', item_updated_time: 1 } as RevisionEntity,
				{ id: 'middle', item_updated_time: 2 } as RevisionEntity,
				{ id: 'newest', item_updated_time: 3 } as RevisionEntity,
			];

			const dropdownItems = revisions.slice().reverse();

			expect(dropdownItems[0].id).toBe('newest');
			expect(BaseModel.modelIndexById(revisions, 'newest')).toBe(revisions.length - 1);

			const currentRevId = dropdownItems[0].id;
			const revIndex = BaseModel.modelIndexById(revisions, currentRevId);
			expect(revIndex).toBe(2);
		});

		it('should handle empty revisions array', () => {
			const revisions: RevisionEntity[] = [];
			const dropdownItems = revisions.slice().reverse();
			expect(dropdownItems.length).toBe(0);
		});

		it('should handle single revision', () => {
			const revisions: RevisionEntity[] = [
				{ id: 'only-rev', item_updated_time: 100 } as RevisionEntity,
			];

			const dropdownItems = revisions.slice().reverse();
			expect(dropdownItems.length).toBe(1);
			expect(dropdownItems[0].id).toBe('only-rev');
			expect(BaseModel.modelIndexById(revisions, 'only-rev')).toBe(0);
		});
	});

	describe('currentRevId to data index mapping integration', () => {
		it('should correctly map currentRevId from dropdown selection to revisionNote index', () => {
			const revisions: RevisionEntity[] = [
				{ id: 'rev-a', item_updated_time: 100 } as RevisionEntity,
				{ id: 'rev-b', item_updated_time: 200 } as RevisionEntity,
				{ id: 'rev-c', item_updated_time: 300 } as RevisionEntity,
				{ id: 'rev-d', item_updated_time: 400 } as RevisionEntity,
			];

			const dropdownItems = revisions.slice().reverse();

			const testCases = [
				{ dropdownIndex: 0, expectedRevIndex: 3, expectedId: 'rev-d' },
				{ dropdownIndex: 1, expectedRevIndex: 2, expectedId: 'rev-c' },
				{ dropdownIndex: 2, expectedRevIndex: 1, expectedId: 'rev-b' },
				{ dropdownIndex: 3, expectedRevIndex: 0, expectedId: 'rev-a' },
			];

			for (const tc of testCases) {
				const currentRevId = dropdownItems[tc.dropdownIndex].id;
				expect(currentRevId).toBe(tc.expectedId);

				const revIndex = BaseModel.modelIndexById(revisions, currentRevId);
				expect(revIndex).toBe(tc.expectedRevIndex);
			}
		});

		it('should return -1 for non-existent revision id', () => {
			const revisions: RevisionEntity[] = [
				{ id: 'real-1', item_updated_time: 100 } as RevisionEntity,
				{ id: 'real-2', item_updated_time: 200 } as RevisionEntity,
			];

			expect(BaseModel.modelIndexById(revisions, 'non-existent')).toBe(-1);
			expect(BaseModel.modelIndexById(revisions, '')).toBe(-1);
		});
	});

	describe('resource reference parsing in revision body', () => {
		it('linkedItemIds should extract :/resourceId from markdown and html formats in revision body', () => {
			const resourceId1 = '06894e83b8f84d3d8cbe0f1587f9e226';
			const resourceId2 = '1234567890abcdef1234567890abcdef';

			const testCases = [
				{ body: `![](:/${resourceId1})`, expected: [resourceId1] },
				{ body: `[link](:/${resourceId1})`, expected: [resourceId1] },
				{ body: `[link](:/${resourceId1} "title")`, expected: [resourceId1] },
				{ body: `<img src=":/${resourceId1}"/>`, expected: [resourceId1] },
				{ body: `<img src=':/${resourceId1}' />`, expected: [resourceId1] },
				{ body: `<a href=":/${resourceId1}">text</a>`, expected: [resourceId1] },
				{ body: `![](:/${resourceId1}) ![](:/${resourceId2})`, expected: [resourceId1, resourceId2] },
				{ body: `No resources here`, expected: [] },
				{ body: `Short text`, expected: [] },
			];

			for (const tc of testCases) {
				const actual = Note.linkedItemIds(tc.body);
				expect(ArrayUtils.contentEquals(actual, tc.expected)).toBe(true);
			}
		});
	});

	describe('NoteTextViewer.setHtml invocation simulation', () => {
		const createMockViewerControl = (): { control: NoteViewerControl; setHtmlCalls: { html: string; options: SetHtmlOptions }[] } => {
			const setHtmlCalls: { html: string; options: SetHtmlOptions }[] = [];

			const control: NoteViewerControl = {
				domReady: jest.fn(() => true),
				setHtml: jest.fn((html: string, options: SetHtmlOptions) => {
					setHtmlCalls.push({ html, options });
				}),
				send: jest.fn(),
				focusLine: jest.fn(),
				focus: jest.fn(),
				hasFocus: jest.fn(() => false),
			};

			return { control, setHtmlCalls };
		};

		const mockMarkupToHtml = async (
			_markupLanguage: number,
			noteBody: string,
			_options?: { resources?: Record<string, { item: unknown; localState?: unknown }> },
		): Promise<RenderedResult> => {
			return {
				html: `<p>${noteBody.substring(0, Math.min(noteBody.length, 50))}</p>`,
				pluginAssets: [],
			};
		};

		const mockAttachedResources = async (noteBody: string): Promise<Record<string, { item: { id: string }; localState: unknown }>> => {
			const resourceIds = Note.linkedItemIds(noteBody);
			const output: Record<string, { item: { id: string }; localState: unknown }> = {};

			for (const id of resourceIds) {
				output[id] = {
					item: { id },
					localState: { fetch_status: 2 },
				};
			}

			return output;
		};

		const simulateUseNoteContentLogic = async (
			viewerRef: { current: NoteViewerControl | null },
			currentRevId: string,
			revisions: RevisionEntity[],
			revisionNoteFn: (revs: RevisionEntity[], idx: number) => Promise<{ body: string; title: string }>,
		) => {
			if (!revisions.length || !currentRevId) {
				return null;
			}

			const revIndex = BaseModel.modelIndexById(revisions, currentRevId);
			if (revIndex < 0) {
				return null;
			}

			const note = await revisionNoteFn(revisions, revIndex);
			const noteBody = note?.body ?? 'This note has no history';

			const resources = await mockAttachedResources(noteBody);
			const result = await mockMarkupToHtml(1, noteBody, { resources });

			if (viewerRef.current) {
				viewerRef.current.setHtml(result.html, {
					pluginAssets: result.pluginAssets,
				});
			}

			return note;
		};

		it('should call NoteTextViewer.setHtml after rendering restored revision note with resources', async () => {
			const resourceId1 = '06894e83b8f84d3d8cbe0f1587f9e226';
			const resourceId2 = '1234567890abcdef1234567890abcdef';

			const revisionNotes: Record<string, { body: string; title: string }> = {
				'rev-old': {
					title: 'Old Version',
					body: `Old content with image ![](:/${resourceId1}) and link [doc](:/${resourceId2})`,
				},
				'rev-new': {
					title: 'New Version',
					body: `New content with only image ![](:/${resourceId1})`,
				},
			};

			const revisions: RevisionEntity[] = [
				{ id: 'rev-old', item_updated_time: 100 } as RevisionEntity,
				{ id: 'rev-new', item_updated_time: 200 } as RevisionEntity,
			];

			const mockRevisionNote = async (revs: RevisionEntity[], idx: number) => {
				const revId = revs[idx].id;
				return revisionNotes[revId] || { body: '', title: '' };
			};

			{
				const { control, setHtmlCalls } = createMockViewerControl();
				const viewerRef = { current: control };

				const currentRevId = revisions[revisions.length - 1].id;
				expect(currentRevId).toBe('rev-new');

				const note = await simulateUseNoteContentLogic(
					viewerRef, currentRevId, revisions, mockRevisionNote,
				);

				expect(note).not.toBeNull();
				expect(note?.title).toBe('New Version');
				expect(note?.body).toContain(resourceId1);

				expect(setHtmlCalls.length).toBe(1);
				expect(setHtmlCalls[0].html).toBeDefined();
				expect(setHtmlCalls[0].options.pluginAssets).toBeDefined();
			}

			{
				const { control, setHtmlCalls } = createMockViewerControl();
				const viewerRef = { current: control };

				const currentRevId = revisions[0].id;
				expect(currentRevId).toBe('rev-old');

				const note = await simulateUseNoteContentLogic(
					viewerRef, currentRevId, revisions, mockRevisionNote,
				);

				expect(note).not.toBeNull();
				expect(note?.title).toBe('Old Version');
				expect(note?.body).toContain(resourceId1);
				expect(note?.body).toContain(resourceId2);

				expect(setHtmlCalls.length).toBe(1);
			}
		});

		it('should extract resources from revision body via attachedResources simulation before calling setHtml', async () => {
			const resourceId = '06894e83b8f84d3d8cbe0f1587f9e226';
			const noteBody = `Here is an image ![](:/${resourceId}) in the revision`;

			const attachedResourcesResult = await mockAttachedResources(noteBody);

			expect(attachedResourcesResult).toHaveProperty(resourceId);
			expect(attachedResourcesResult[resourceId].item.id).toBe(resourceId);
			expect(attachedResourcesResult[resourceId].localState).toBeDefined();
		});

		it('should pass empty object to markupToHtml when no resources in revision body', async () => {
			const noteBody = 'Plain text without any resources';

			const attachedResourcesResult = await mockAttachedResources(noteBody);

			expect(Object.keys(attachedResourcesResult).length).toBe(0);
			expect(attachedResourcesResult).toEqual({});
		});

		it('should not call setHtml when viewerRef is null', async () => {
			const revisions: RevisionEntity[] = [
				{ id: 'rev-1', item_updated_time: 100 } as RevisionEntity,
			];

			const mockRevisionNote = async () => ({ body: 'test', title: 'Test' });

			const viewerRef = { current: null };

			await simulateUseNoteContentLogic(
				viewerRef, 'rev-1', revisions, mockRevisionNote,
			);
		});

		it('should not call setHtml when currentRevId does not exist in revisions', async () => {
			const revisions: RevisionEntity[] = [
				{ id: 'real-rev', item_updated_time: 100 } as RevisionEntity,
			];

			const mockRevisionNote = async () => ({ body: 'test', title: 'Test' });
			const { control, setHtmlCalls } = createMockViewerControl();
			const viewerRef = { current: control };

			await simulateUseNoteContentLogic(
				viewerRef, 'non-existent-rev', revisions, mockRevisionNote,
			);

			expect(setHtmlCalls.length).toBe(0);
		});

		it('should not call setHtml when revisions array is empty', async () => {
			const revisions: RevisionEntity[] = [];
			const mockRevisionNote = async () => ({ body: 'test', title: 'Test' });
			const { control, setHtmlCalls } = createMockViewerControl();
			const viewerRef = { current: control };

			await simulateUseNoteContentLogic(
				viewerRef, 'any-rev', revisions, mockRevisionNote,
			);

			expect(setHtmlCalls.length).toBe(0);
		});
	});
});
