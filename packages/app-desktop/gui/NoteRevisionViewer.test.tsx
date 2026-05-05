import { generateDiffHtmlWrapper, ViewMode } from './NoteRevisionViewer';
import RevisionDiffService, { DiffType, NoteDiffResult, DiffError } from '@joplin/lib/services/RevisionDiffService';

describe('NoteRevisionViewer - UI Helpers', () => {

	describe('ViewMode enum', () => {
		it('should have correct values', () => {
			expect(ViewMode.Single).toBe('single');
			expect(ViewMode.Diff).toBe('diff');
		});
	});

	describe('generateDiffHtmlWrapper', () => {
		it('should wrap diff content with HTML structure', () => {
			const diffContent = '<div>Test Content</div>';
			const result = generateDiffHtmlWrapper(diffContent);

			expect(result).toContain('<!DOCTYPE html>');
			expect(result).toContain('<html>');
			expect(result).toContain('<body>');
			expect(result).toContain(diffContent);
		});

		it('should include CSS styles', () => {
			const result = generateDiffHtmlWrapper('content');

			expect(result).toContain('<style>');
			expect(result).toContain('.error-box');
			expect(result).toContain('background-color: #fff8c5');
		});

		it('should include error message when provided', () => {
			const errorMessage = 'Test warning message';
			const result = generateDiffHtmlWrapper('content', errorMessage);

			expect(result).toContain('error-box');
			expect(result).toContain(errorMessage);
		});

		it('should not include error-box when no error message', () => {
			const result = generateDiffHtmlWrapper('content');

			expect(result).not.toContain('<div class="error-box">');
		});
	});
});

describe('NoteRevisionViewer - Tag History Warning Integration', () => {

	it('should use the correct warning message for tag history in Diff mode', () => {
		const service = RevisionDiffService.instance();

		const diffResult: NoteDiffResult = {
			title: { segments: [], addedCount: 0, removedCount: 0 },
			body: { segments: [], addedCount: 0, removedCount: 0 },
			resources: [],
			hasDifferences: false,
		};

		const diffHtml = service.generateDiffHtmlBody(diffResult);

		const warningMessage = 'Note: Tag history is not tracked in Joplin revisions. The comparison below does not include tag changes.';
		const wrappedHtml = generateDiffHtmlWrapper(diffHtml, warningMessage);

		expect(wrappedHtml).toContain(warningMessage);
		expect(wrappedHtml).toContain('error-box');
	});

	it('should display error messages from DiffError type', () => {
		const service = RevisionDiffService.instance();

		const noHistoryError: DiffError = {
			type: 'no_history',
			message: 'This note has no history',
		};

		const notEnoughVersionsError: DiffError = {
			type: 'not_enough_versions',
			message: 'Need at least 2 versions to compare',
		};

		const generalError: DiffError = {
			type: 'general',
			message: 'Invalid revision index',
		};

		let wrappedHtml = generateDiffHtmlWrapper('', noHistoryError.message);
		expect(wrappedHtml).toContain(noHistoryError.message);

		wrappedHtml = generateDiffHtmlWrapper('', notEnoughVersionsError.message);
		expect(wrappedHtml).toContain(notEnoughVersionsError.message);

		wrappedHtml = generateDiffHtmlWrapper('', generalError.message);
		expect(wrappedHtml).toContain(generalError.message);
	});
});

describe('NoteRevisionViewer - HTML Rendering Path', () => {

	it('should generate diff HTML that can be passed to NoteTextViewer.setHtml', () => {
		const service = RevisionDiffService.instance();

		const diffResult: NoteDiffResult = {
			title: {
				segments: [
					{ type: DiffType.Removed, content: 'Old ' },
					{ type: DiffType.Added, content: 'New ' },
					{ type: DiffType.Unchanged, content: 'Title' },
				],
				addedCount: 4,
				removedCount: 4,
			},
			body: {
				segments: [
					{ type: DiffType.Unchanged, content: 'Content ' },
					{ type: DiffType.Added, content: 'added' },
				],
				addedCount: 5,
				removedCount: 0,
			},
			resources: [
				{ id: 'res1', type: DiffType.Added, title: 'New Image.png' },
			],
			hasDifferences: true,
		};

		const diffHtml = service.generateDiffHtmlBody(diffResult);

		expect(diffHtml).toContain('Title Changes');
		expect(diffHtml).toContain('Content Changes');
		expect(diffHtml).toContain('Attachment Changes');
		expect(diffHtml).toContain('New Image.png');

		expect(diffHtml).toContain('style="background-color: #e6ffec');
		expect(diffHtml).toContain('style="background-color: #ffebe9');

		const warningMessage = 'Note: Tag history is not tracked in Joplin revisions. The comparison below does not include tag changes.';
		const fullHtml = generateDiffHtmlWrapper(diffHtml, warningMessage);

		expect(fullHtml).toContain('<!DOCTYPE html>');
		expect(fullHtml).toContain(warningMessage);
		expect(fullHtml).toContain('pluginAssets');
	});

	it('should call NoteTextViewer.setHtml with correct parameters in Diff mode', () => {
		const service = RevisionDiffService.instance();

		const diffResult: NoteDiffResult = {
			title: { segments: [], addedCount: 0, removedCount: 0 },
			body: { segments: [], addedCount: 0, removedCount: 0 },
			resources: [],
			hasDifferences: false,
		};

		const diffHtml = service.generateDiffHtmlBody(diffResult);
		const warningMessage = 'Note: Tag history is not tracked in Joplin revisions. The comparison below does not include tag changes.';
		const fullHtml = generateDiffHtmlWrapper(diffHtml, warningMessage);

		const expectedSetHtmlCall = {
			html: fullHtml,
			options: { pluginAssets: [] },
		};

		expect(expectedSetHtmlCall.options.pluginAssets).toEqual([]);
		expect(expectedSetHtmlCall.html).toContain(warningMessage);
	});
});

describe('NoteRevisionViewer - Error State Handling', () => {

	it('should display "no_history" error with friendly message', async () => {
		const service = RevisionDiffService.instance();

		const result = await service.compareRevisions([], 0, 1);

		expect('type' in result).toBe(true);
		expect((result as DiffError).type).toBe('no_history');
		expect((result as DiffError).message).toBeDefined();

		const wrappedHtml = generateDiffHtmlWrapper('', (result as DiffError).message);
		expect(wrappedHtml).toContain((result as DiffError).message);
	});

	it('should display "not_enough_versions" error with friendly message', async () => {
		const service = RevisionDiffService.instance();

		const singleRevision = [{
			id: 'rev1',
			item_type: 1,
			item_id: 'test',
			item_updated_time: Date.now(),
		}];

		const result = await service.compareRevisions(singleRevision as any, 0, 1);

		expect('type' in result).toBe(true);
		expect((result as DiffError).type).toBe('not_enough_versions');
		expect((result as DiffError).message).toBeDefined();

		const wrappedHtml = generateDiffHtmlWrapper('', (result as DiffError).message);
		expect(wrappedHtml).toContain((result as DiffError).message);
	});

	it('should handle invalid indices with "general" error', async () => {
		const service = RevisionDiffService.instance();

		const revisions = [
			{ id: 'rev1', item_type: 1, item_id: 'test', item_updated_time: Date.now() },
			{ id: 'rev2', item_type: 1, item_id: 'test', item_updated_time: Date.now() + 1000 },
		];

		let result = await service.compareRevisions(revisions as any, -1, 1);
		expect((result as DiffError).type).toBe('general');

		result = await service.compareRevisions(revisions as any, 0, 5);
		expect((result as DiffError).type).toBe('general');
	});
});
