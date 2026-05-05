import { setupDatabaseAndSynchronizer, switchClient, revisionService } from '../testing/test-utils';
import Setting from '../models/Setting';
import Note from '../models/Note';
import Revision from '../models/Revision';
import BaseModel from '../BaseModel';
import RevisionDiffService, { DiffType, NoteDiffResult, DiffError, TextDiffResult } from './RevisionDiffService';
import { NoteEntity } from './database/types';

describe('services/RevisionDiffService', () => {

	beforeEach(async () => {
		await setupDatabaseAndSynchronizer(1);
		await switchClient(1);
		Setting.setValue('revisionService.intervalBetweenRevisions', 0);
		Setting.setValue('revisionService.oldNoteInterval', 1000 * 60 * 60 * 24 * 7);
		jest.useFakeTimers({ advanceTimers: true });
	});

	describe('computeTextDiff', () => {
		it('should return empty result for identical texts', () => {
			const service = RevisionDiffService.instance();
			const result = service.computeTextDiff('hello', 'hello');

			expect(result.addedCount).toBe(0);
			expect(result.removedCount).toBe(0);
			expect(result.segments.length).toBe(1);
			expect(result.segments[0].type).toBe(DiffType.Unchanged);
			expect(result.segments[0].content).toBe('hello');
		});

		it('should handle empty strings', () => {
			const service = RevisionDiffService.instance();

			let result = service.computeTextDiff('', '');
			expect(result.addedCount).toBe(0);
			expect(result.removedCount).toBe(0);
			expect(result.segments.length).toBe(0);

			result = service.computeTextDiff('', 'new text');
			expect(result.addedCount).toBe(8);
			expect(result.removedCount).toBe(0);

			result = service.computeTextDiff('old text', '');
			expect(result.addedCount).toBe(0);
			expect(result.removedCount).toBe(8);
		});

		it('should detect added text', () => {
			const service = RevisionDiffService.instance();
			const result = service.computeTextDiff('hello', 'hello world');

			expect(result.addedCount).toBe(6);
			expect(result.removedCount).toBe(0);
		});

		it('should detect removed text', () => {
			const service = RevisionDiffService.instance();
			const result = service.computeTextDiff('hello world', 'hello');

			expect(result.addedCount).toBe(0);
			expect(result.removedCount).toBe(6);
		});

		it('should detect both added and removed text', () => {
			const service = RevisionDiffService.instance();
			const result = service.computeTextDiff('hello world', 'hi there');

			expect(result.addedCount).toBeGreaterThan(0);
			expect(result.removedCount).toBeGreaterThan(0);
		});

		it('should handle multiline text', () => {
			const service = RevisionDiffService.instance();
			const oldText = 'line1\nline2\nline3';
			const newText = 'line1\nmodified\nline3';

			const result = service.computeTextDiff(oldText, newText);
			expect(result.addedCount).toBeGreaterThan(0);
			expect(result.removedCount).toBeGreaterThan(0);
		});
	});

	describe('mergeConsecutiveDiffs', () => {
		it('should merge consecutive segments of same type', () => {
			const service = RevisionDiffService.instance();
			const input: TextDiffResult = {
				segments: [
					{ type: DiffType.Added, content: 'a' },
					{ type: DiffType.Added, content: 'b' },
					{ type: DiffType.Removed, content: 'c' },
					{ type: DiffType.Removed, content: 'd' },
					{ type: DiffType.Unchanged, content: 'e' },
				],
				addedCount: 2,
				removedCount: 2,
			};

			const result = service.mergeConsecutiveDiffs(input);
			expect(result.segments.length).toBe(3);
			expect(result.segments[0].type).toBe(DiffType.Added);
			expect(result.segments[0].content).toBe('ab');
			expect(result.segments[1].type).toBe(DiffType.Removed);
			expect(result.segments[1].content).toBe('cd');
			expect(result.segments[2].type).toBe(DiffType.Unchanged);
			expect(result.segments[2].content).toBe('e');
		});

		it('should return same result for single segment', () => {
			const service = RevisionDiffService.instance();
			const input: TextDiffResult = {
				segments: [{ type: DiffType.Unchanged, content: 'test' }],
				addedCount: 0,
				removedCount: 0,
			};

			const result = service.mergeConsecutiveDiffs(input);
			expect(result.segments.length).toBe(1);
			expect(result.segments[0].content).toBe('test');
		});
	});

	describe('formatDiffForMarkdown', () => {
		it('should format diff with HTML spans', () => {
			const service = RevisionDiffService.instance();
			const input: TextDiffResult = {
				segments: [
					{ type: DiffType.Unchanged, content: 'hello ' },
					{ type: DiffType.Added, content: 'new' },
					{ type: DiffType.Removed, content: 'old' },
					{ type: DiffType.Unchanged, content: ' world' },
				],
				addedCount: 3,
				removedCount: 3,
			};

			const result = service.formatDiffForMarkdown(input);
			expect(result).toContain('hello ');
			expect(result).toContain('<span style="background-color: #e6ffec; color: #24292f;">new</span>');
			expect(result).toContain('<span style="background-color: #ffebe9; color: #24292f; text-decoration: line-through;">old</span>');
			expect(result).toContain(' world');
		});

		it('should escape HTML special characters', () => {
			const service = RevisionDiffService.instance();
			const input: TextDiffResult = {
				segments: [
					{ type: DiffType.Added, content: '<script>alert("xss")</script>' },
				],
				addedCount: 25,
				removedCount: 0,
			};

			const result = service.formatDiffForMarkdown(input);
			expect(result).not.toContain('<script>');
			expect(result).toContain('&lt;script&gt;');
		});
	});

	describe('compareNotes', () => {
		it('should compare two notes and detect differences', async () => {
			const service = RevisionDiffService.instance();

			const oldNote: NoteEntity = {
				title: 'Old Title',
				body: 'This is the old body.\nWith two lines.',
				markup_language: 1,
			};

			const newNote: NoteEntity = {
				title: 'New Title',
				body: 'This is the new body.\nWith two lines and more.',
				markup_language: 1,
			};

			const result = await service.compareNotes(oldNote, newNote) as NoteDiffResult;

			expect(result.hasDifferences).toBe(true);
			expect(result.title.addedCount).toBeGreaterThan(0);
			expect(result.title.removedCount).toBeGreaterThan(0);
			expect(result.body.addedCount).toBeGreaterThan(0);
			expect(result.body.removedCount).toBeGreaterThan(0);
		});

		it('should return hasDifferences false for identical notes', async () => {
			const service = RevisionDiffService.instance();

			const note: NoteEntity = {
				title: 'Same Title',
				body: 'Same body content.',
				markup_language: 1,
			};

			const result = await service.compareNotes(note, note) as NoteDiffResult;

			expect(result.hasDifferences).toBe(false);
		});
	});

	describe('compareRevisions', () => {
		it('should return error for empty revisions', async () => {
			const service = RevisionDiffService.instance();

			const result = await service.compareRevisions([], 0, 1) as DiffError;

			expect('type' in result).toBe(true);
			expect(result.type).toBe('no_history');
		});

		it('should return error for single revision', async () => {
			const service = RevisionDiffService.instance();

			const revisions = [{
				id: 'rev1',
				item_type: BaseModel.TYPE_NOTE,
				item_id: 'test-note-id',
				item_updated_time: Date.now(),
			}];

			const result = await service.compareRevisions(revisions as any, 0, 1) as DiffError;

			expect('type' in result).toBe(true);
			expect(result.type).toBe('not_enough_versions');
		});

		it('should return error for invalid indices', async () => {
			const service = RevisionDiffService.instance();

			const revisions = [
				{ id: 'rev1', item_type: BaseModel.TYPE_NOTE, item_id: 'test', item_updated_time: Date.now() },
				{ id: 'rev2', item_type: BaseModel.TYPE_NOTE, item_id: 'test', item_updated_time: Date.now() + 1000 },
			];

			let result = await service.compareRevisions(revisions as any, -1, 1) as DiffError;
			expect('type' in result).toBe(true);
			expect(result.type).toBe('general');

			result = await service.compareRevisions(revisions as any, 0, 5) as DiffError;
			expect('type' in result).toBe(true);
			expect(result.type).toBe('general');
		});

		it('should compare two actual revisions', async () => {
			const note = await Note.save({ title: 'Initial Title', body: 'Initial body.' });

			await Note.save({ id: note.id, title: 'Modified Title', body: 'Modified body with more content.' });
			await revisionService().collectRevisions();

			const revisions = await Revision.allByType(BaseModel.TYPE_NOTE, note.id);
			expect(revisions.length).toBeGreaterThanOrEqual(1);

			await Note.save({ id: note.id, title: 'Final Title', body: 'Final body with even more content.' });
			await revisionService().collectRevisions();

			const revisions2 = await Revision.allByType(BaseModel.TYPE_NOTE, note.id);
			expect(revisions2.length).toBeGreaterThanOrEqual(2);

			const service = RevisionDiffService.instance();
			const result = await service.compareRevisions(revisions2, 0, revisions2.length - 1);

			if ('type' in result) {
				const errorResult = result as DiffError;
				expect(errorResult.type).not.toBe('no_history');
				expect(errorResult.type).not.toBe('not_enough_versions');
			} else {
				const diffResult = result as NoteDiffResult;
				expect(diffResult.hasDifferences).toBe(true);
			}
		});
	});

	describe('generateDiffHtmlBody', () => {
		it('should generate HTML with title changes section', () => {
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
					segments: [{ type: DiffType.Unchanged, content: 'No changes here.' }],
					addedCount: 0,
					removedCount: 0,
				},
				resources: [],
				hasDifferences: true,
			};

			const html = service.generateDiffHtmlBody(diffResult);
			expect(html).toContain('Title Changes');
			expect(html).toContain('Content Changes');
			expect(html).toContain('+4');
			expect(html).toContain('-4');
		});

		it('should show "No changes" when no differences', () => {
			const service = RevisionDiffService.instance();

			const diffResult: NoteDiffResult = {
				title: {
					segments: [{ type: DiffType.Unchanged, content: 'Same Title' }],
					addedCount: 0,
					removedCount: 0,
				},
				body: {
					segments: [{ type: DiffType.Unchanged, content: 'Same body.' }],
					addedCount: 0,
					removedCount: 0,
				},
				resources: [],
				hasDifferences: false,
			};

			const html = service.generateDiffHtmlBody(diffResult);
			expect(html).toContain('No changes');
		});

		it('should include resource changes when present', () => {
			const service = RevisionDiffService.instance();

			const diffResult: NoteDiffResult = {
				title: { segments: [], addedCount: 0, removedCount: 0 },
				body: { segments: [], addedCount: 0, removedCount: 0 },
				resources: [
					{ id: 'res1', type: DiffType.Added, title: 'New Image.png' },
					{ id: 'res2', type: DiffType.Removed, title: 'Old Image.jpg' },
				],
				hasDifferences: true,
			};

			const html = service.generateDiffHtmlBody(diffResult);
			expect(html).toContain('Attachment Changes');
			expect(html).toContain('New Image.png');
			expect(html).toContain('Old Image.jpg');
			expect(html).toContain('+');
			expect(html).toContain('-');
		});
	});

	describe('formatDiffForPlainText', () => {
		it('should format diff with brackets', () => {
			const service = RevisionDiffService.instance();
			const input: TextDiffResult = {
				segments: [
					{ type: DiffType.Unchanged, content: 'hello ' },
					{ type: DiffType.Added, content: 'new' },
					{ type: DiffType.Removed, content: 'old' },
					{ type: DiffType.Unchanged, content: ' world' },
				],
				addedCount: 3,
				removedCount: 3,
			};

			const result = service.formatDiffForPlainText(input);
			expect(result).toBe('hello [+new+][-old-] world');
		});
	});

	describe('DiffType enum', () => {
		it('should have correct values', () => {
			expect(DiffType.Added).toBe('added');
			expect(DiffType.Removed).toBe('removed');
			expect(DiffType.Unchanged).toBe('unchanged');
		});

		it('should not have Modified enum value (not used)', () => {
			expect((DiffType as any).Modified).toBeUndefined();
		});
	});
});
