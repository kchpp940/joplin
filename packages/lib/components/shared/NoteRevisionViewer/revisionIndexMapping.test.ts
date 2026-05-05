import {
	createRevisionIndexMapping,
	getDataIndexByRevId,
	getUiIndexByRevId,
	getDataIndexByUiIndex,
	getUiIndexByDataIndex,
	getLatestRevId,
	getOldestRevId,
	getLatestDataIndex,
	getOldestDataIndex,
	uiDisplayOrder,
	revIdToDataIndex,
	RevisionIndexMapping,
} from './revisionIndexMapping';
import { RevisionEntity } from '../../../services/database/types';

describe('revisionIndexMapping', () => {
	const createTestRevision = (id: string, index: number): RevisionEntity => ({
		id,
		parent_id: index > 0 ? `rev-${index - 1}` : '',
		item_type: 1,
		item_id: 'note-1',
		item_updated_time: 1000 + index * 1000,
		title_diff: '[]',
		body_diff: '[]',
		metadata_diff: '{"new":{},"deleted":[]}',
		encryption_applied: 0,
		type_: 13,
	});

	const createTestRevisions = (count: number): RevisionEntity[] => {
		const revisions: RevisionEntity[] = [];
		for (let i = 0; i < count; i++) {
			revisions.push(createTestRevision(`rev-${i}`, i));
		}
		return revisions;
	};

	describe('createRevisionIndexMapping', () => {
		it('should create mapping for empty revisions array', () => {
			const mapping = createRevisionIndexMapping([]);
			expect(mapping.dataIndexToUiIndex.size).toBe(0);
			expect(mapping.uiIndexToDataIndex.size).toBe(0);
			expect(mapping.revIdToDataIndex.size).toBe(0);
			expect(mapping.revIdToUiIndex.size).toBe(0);
		});

		it('should create correct mapping for single revision', () => {
			const revisions = createTestRevisions(1);
			const mapping = createRevisionIndexMapping(revisions);

			expect(mapping.dataIndexToUiIndex.get(0)).toBe(0);
			expect(mapping.uiIndexToDataIndex.get(0)).toBe(0);
			expect(mapping.revIdToDataIndex.get('rev-0')).toBe(0);
			expect(mapping.revIdToUiIndex.get('rev-0')).toBe(0);
		});

		it('should create correct mapping for multiple revisions', () => {
			const revisions = createTestRevisions(3);
			const mapping = createRevisionIndexMapping(revisions);

			expect(mapping.dataIndexToUiIndex.get(0)).toBe(2);
			expect(mapping.dataIndexToUiIndex.get(1)).toBe(1);
			expect(mapping.dataIndexToUiIndex.get(2)).toBe(0);

			expect(mapping.uiIndexToDataIndex.get(0)).toBe(2);
			expect(mapping.uiIndexToDataIndex.get(1)).toBe(1);
			expect(mapping.uiIndexToDataIndex.get(2)).toBe(0);

			expect(mapping.revIdToDataIndex.get('rev-0')).toBe(0);
			expect(mapping.revIdToDataIndex.get('rev-1')).toBe(1);
			expect(mapping.revIdToDataIndex.get('rev-2')).toBe(2);

			expect(mapping.revIdToUiIndex.get('rev-0')).toBe(2);
			expect(mapping.revIdToUiIndex.get('rev-1')).toBe(1);
			expect(mapping.revIdToUiIndex.get('rev-2')).toBe(0);
		});
	});

	describe('getDataIndexByRevId', () => {
		it('should return correct data index for existing revId', () => {
			const revisions = createTestRevisions(3);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getDataIndexByRevId(mapping, 'rev-0')).toBe(0);
			expect(getDataIndexByRevId(mapping, 'rev-1')).toBe(1);
			expect(getDataIndexByRevId(mapping, 'rev-2')).toBe(2);
		});

		it('should return -1 for non-existing revId', () => {
			const revisions = createTestRevisions(2);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getDataIndexByRevId(mapping, 'non-existent')).toBe(-1);
		});
	});

	describe('getUiIndexByRevId', () => {
		it('should return correct UI index for existing revId', () => {
			const revisions = createTestRevisions(3);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getUiIndexByRevId(mapping, 'rev-0')).toBe(2);
			expect(getUiIndexByRevId(mapping, 'rev-1')).toBe(1);
			expect(getUiIndexByRevId(mapping, 'rev-2')).toBe(0);
		});

		it('should return -1 for non-existing revId', () => {
			const revisions = createTestRevisions(2);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getUiIndexByRevId(mapping, 'non-existent')).toBe(-1);
		});
	});

	describe('getDataIndexByUiIndex', () => {
		it('should return correct data index for UI index', () => {
			const revisions = createTestRevisions(3);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getDataIndexByUiIndex(mapping, 0)).toBe(2);
			expect(getDataIndexByUiIndex(mapping, 1)).toBe(1);
			expect(getDataIndexByUiIndex(mapping, 2)).toBe(0);
		});

		it('should return -1 for non-existing UI index', () => {
			const revisions = createTestRevisions(2);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getDataIndexByUiIndex(mapping, 5)).toBe(-1);
		});
	});

	describe('getUiIndexByDataIndex', () => {
		it('should return correct UI index for data index', () => {
			const revisions = createTestRevisions(3);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getUiIndexByDataIndex(mapping, 0)).toBe(2);
			expect(getUiIndexByDataIndex(mapping, 1)).toBe(1);
			expect(getUiIndexByDataIndex(mapping, 2)).toBe(0);
		});

		it('should return -1 for non-existing data index', () => {
			const revisions = createTestRevisions(2);
			const mapping = createRevisionIndexMapping(revisions);

			expect(getUiIndexByDataIndex(mapping, 5)).toBe(-1);
		});
	});

	describe('getLatestRevId', () => {
		it('should return empty string for empty array', () => {
			expect(getLatestRevId([])).toBe('');
		});

		it('should return last revision id (latest in data order)', () => {
			const revisions = createTestRevisions(3);
			expect(getLatestRevId(revisions)).toBe('rev-2');
		});
	});

	describe('getOldestRevId', () => {
		it('should return empty string for empty array', () => {
			expect(getOldestRevId([])).toBe('');
		});

		it('should return first revision id (oldest in data order)', () => {
			const revisions = createTestRevisions(3);
			expect(getOldestRevId(revisions)).toBe('rev-0');
		});
	});

	describe('getLatestDataIndex', () => {
		it('should return -1 for empty array', () => {
			expect(getLatestDataIndex([])).toBe(-1);
		});

		it('should return last index for non-empty array', () => {
			const revisions = createTestRevisions(3);
			expect(getLatestDataIndex(revisions)).toBe(2);
		});
	});

	describe('getOldestDataIndex', () => {
		it('should return 0 regardless of array', () => {
			expect(getOldestDataIndex([])).toBe(0);
			expect(getOldestDataIndex(createTestRevisions(3))).toBe(0);
		});
	});

	describe('uiDisplayOrder', () => {
		it('should return empty array for empty input', () => {
			expect(uiDisplayOrder([])).toEqual([]);
		});

		it('should return reversed array (latest first)', () => {
			const revisions = createTestRevisions(3);
			const uiOrder = uiDisplayOrder(revisions);

			expect(uiOrder.length).toBe(3);
			expect(uiOrder[0].id).toBe('rev-2');
			expect(uiOrder[1].id).toBe('rev-1');
			expect(uiOrder[2].id).toBe('rev-0');
		});

		it('should not modify original array', () => {
			const revisions = createTestRevisions(3);
			const originalIds = revisions.map(r => r.id);
			uiDisplayOrder(revisions);

			expect(revisions.map(r => r.id)).toEqual(originalIds);
		});
	});

	describe('revIdToDataIndex', () => {
		it('should return correct data index using BaseModel.modelIndexById', () => {
			const revisions = createTestRevisions(3);
			expect(revIdToDataIndex(revisions, 'rev-0')).toBe(0);
			expect(revIdToDataIndex(revisions, 'rev-1')).toBe(1);
			expect(revIdToDataIndex(revisions, 'rev-2')).toBe(2);
		});

		it('should return -1 for non-existing revId', () => {
			const revisions = createTestRevisions(2);
			expect(revIdToDataIndex(revisions, 'non-existent')).toBe(-1);
		});
	});

	describe('UI index vs Data index relationship', () => {
		it('should maintain correct relationship for 5 revisions', () => {
			const revisions = createTestRevisions(5);
			const mapping = createRevisionIndexMapping(revisions);

			for (let dataIndex = 0; dataIndex < 5; dataIndex++) {
				const expectedUiIndex = 4 - dataIndex;
				const revId = `rev-${dataIndex}`;

				expect(getUiIndexByDataIndex(mapping, dataIndex)).toBe(expectedUiIndex);
				expect(getDataIndexByUiIndex(mapping, expectedUiIndex)).toBe(dataIndex);
				expect(getUiIndexByRevId(mapping, revId)).toBe(expectedUiIndex);
				expect(getDataIndexByRevId(mapping, revId)).toBe(dataIndex);
			}
		});

		it('should have UI index 0 pointing to latest revision', () => {
			const revisions = createTestRevisions(5);
			const mapping = createRevisionIndexMapping(revisions);

			const latestDataIndex = getDataIndexByUiIndex(mapping, 0);
			expect(latestDataIndex).toBe(4);
			expect(revisions[latestDataIndex].id).toBe('rev-4');
		});

		it('should have last UI index pointing to oldest revision', () => {
			const revisions = createTestRevisions(5);
			const mapping = createRevisionIndexMapping(revisions);

			const oldestDataIndex = getDataIndexByUiIndex(mapping, 4);
			expect(oldestDataIndex).toBe(0);
			expect(revisions[oldestDataIndex].id).toBe('rev-0');
		});
	});
});
