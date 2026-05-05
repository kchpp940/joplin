const { setupDatabaseAndSynchronizer, switchClient, revisionService } = require('../../../testing/test-utils');
const Note = require('../../../models/Note').default;
const Revision = require('../../../models/Revision').default;
const BaseModel = require('../../../BaseModel').default;
const RevisionService = require('../../../services/RevisionService').default;
const {
	revIdToDataIndex,
	getLatestRevId,
	getOldestRevId,
	uiDisplayOrder,
} = require('./revisionIndexMapping');
const attachedResources = require('../../../utils/attachedResources').default;

describe('NoteRevisionViewer Integration', () => {
	beforeEach(async () => {
		await setupDatabaseAndSynchronizer(1);
		await switchClient(1);
		jest.useFakeTimers({ advanceTimers: true });
	});

	const createNoteWithRevisions = async (revisionCount) => {
		const note = await Note.save({ title: 'Initial Title', body: 'Initial body content.' });

		for (let i = 0; i < revisionCount; i++) {
			jest.advanceTimersByTime(1000 * 60 * 10);
			await Note.save({
				id: note.id,
				title: `Title - Revision ${i + 1}`,
				body: `Body content for revision ${i + 1}.`,
			});
			await revisionService().collectRevisions();
		}

		const revisions = await Revision.allByType(BaseModel.TYPE_NOTE, note.id);
		return { note, revisions };
	};

	describe('Revision.allByType ASC ordering', () => {
		it('should return revisions in ascending order by item_updated_time', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			expect(revisions.length).toBe(3);

			for (let i = 1; i < revisions.length; i++) {
				expect(revisions[i].item_updated_time).toBeGreaterThan(revisions[i - 1].item_updated_time);
			}
		});

		it('should have oldest revision at index 0', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			const oldestTime = Math.min(...revisions.map(r => r.item_updated_time));
			expect(revisions[0].item_updated_time).toBe(oldestTime);
		});

		it('should have latest revision at last index', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			const latestTime = Math.max(...revisions.map(r => r.item_updated_time));
			expect(revisions[revisions.length - 1].item_updated_time).toBe(latestTime);
		});
	});

	describe('currentRevId to data index mapping', () => {
		it('should map revId to correct data index using revIdToDataIndex', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			for (let i = 0; i < revisions.length; i++) {
				const revId = revisions[i].id;
				const dataIndex = revIdToDataIndex(revisions, revId);
				expect(dataIndex).toBe(i);
			}
		});

		it('should return -1 for non-existent revId', async () => {
			const { revisions } = await createNoteWithRevisions(2);

			const dataIndex = revIdToDataIndex(revisions, 'non-existent-id');
			expect(dataIndex).toBe(-1);
		});

		it('getLatestRevId should return last revision id', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			const latestRevId = getLatestRevId(revisions);
			expect(latestRevId).toBe(revisions[revisions.length - 1].id);
		});

		it('getOldestRevId should return first revision id', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			const oldestRevId = getOldestRevId(revisions);
			expect(oldestRevId).toBe(revisions[0].id);
		});
	});

	describe('uiDisplayOrder', () => {
		it('should return revisions in reverse order (latest first)', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			const uiOrder = uiDisplayOrder(revisions);

			expect(uiOrder.length).toBe(revisions.length);
			expect(uiOrder[0].id).toBe(revisions[revisions.length - 1].id);
			expect(uiOrder[uiOrder.length - 1].id).toBe(revisions[0].id);
		});

		it('should not modify original array', async () => {
			const { revisions } = await createNoteWithRevisions(3);
			const originalIds = revisions.map(r => r.id);

			uiDisplayOrder(revisions);

			expect(revisions.map(r => r.id)).toEqual(originalIds);
		});

		it('should return empty array for empty input', async () => {
			const result = uiDisplayOrder([]);
			expect(result).toEqual([]);
		});
	});

	describe('RevisionService.revisionNote recovery', () => {
		it('should recover note at specific revision index', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			for (let i = 0; i < revisions.length; i++) {
				const recoveredNote = await RevisionService.instance().revisionNote(revisions, i);

				expect(recoveredNote).toBeTruthy();
				expect(recoveredNote.title).toContain(`Revision ${i + 1}`);
				expect(recoveredNote.body).toContain(`revision ${i + 1}`);
			}
		});

		it('should throw error for invalid index', async () => {
			const { revisions } = await createNoteWithRevisions(2);

			await expect(
				RevisionService.instance().revisionNote(revisions, -1)
			).rejects.toThrow();

			await expect(
				RevisionService.instance().revisionNote(revisions, revisions.length)
			).rejects.toThrow();
		});

		it('should recover note with correct metadata', async () => {
			const { revisions } = await createNoteWithRevisions(2);

			const recoveredNote = await RevisionService.instance().revisionNote(revisions, 1);

			expect(recoveredNote.type_).toBe(BaseModel.TYPE_NOTE);
			expect(recoveredNote.updated_time).toBeTruthy();
			expect(recoveredNote.created_time).toBeTruthy();
		});
	});

	describe('Full Revision Viewer Flow', () => {
		it('should simulate complete revision viewer workflow', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			const latestRevId = getLatestRevId(revisions);
			expect(latestRevId).toBeTruthy();

			const dataIndex = revIdToDataIndex(revisions, latestRevId);
			expect(dataIndex).toBe(revisions.length - 1);

			const recoveredNote = await RevisionService.instance().revisionNote(revisions, dataIndex);
			expect(recoveredNote).toBeTruthy();
			expect(recoveredNote.title).toContain('Revision 3');

			const uiOrder = uiDisplayOrder(revisions);
			expect(uiOrder[0].id).toBe(latestRevId);
		});

		it('should handle switching between revisions', async () => {
			const { revisions } = await createNoteWithRevisions(3);

			for (let i = 0; i < revisions.length; i++) {
				const revId = revisions[i].id;
				const dataIndex = revIdToDataIndex(revisions, revId);
				const recoveredNote = await RevisionService.instance().revisionNote(revisions, dataIndex);

				expect(recoveredNote.title).toContain(`Revision ${i + 1}`);
				expect(recoveredNote.body).toContain(`revision ${i + 1}`);
			}
		});
	});

	describe('attachedResources', () => {
		it('should return empty object for empty body', async () => {
			const result = await attachedResources('');
			expect(result).toEqual({});
		});

		it('should return empty object for body without resources', async () => {
			const result = await attachedResources('This is a simple note body without resources.');
			expect(result).toEqual({});
		});
	});
});
