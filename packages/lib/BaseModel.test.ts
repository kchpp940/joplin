import BaseModel from './BaseModel';

describe('BaseModel', () => {
	test.each([
		[0, 0],
		[4, 10],
		[10, 4],
		[5, 5],
	])('should filter items by IDs (itemCount: %d, idCount: %d)', (itemCount, idCount) => {
		const items = [];
		const ids = [];

		const expectedMatchingItems = [];
		for (let i = 0; i < idCount; i++) {
			const id = `matching-${i}`;
			ids.push(id);

			if (items.length < itemCount) {
				const item = { id };
				items.push(item);
				expectedMatchingItems.push(item);
			}
		}

		while (items.length < itemCount) {
			items.push({ id: `non-matching-${items.length}` });
		}

		expect(BaseModel.modelsByIds(items, ids)).toMatchObject(expectedMatchingItems);
	});

	describe('modelIndexById', () => {
		it('should return correct index for item with matching id', () => {
			const items = [
				{ id: 'id-0' },
				{ id: 'id-1' },
				{ id: 'id-2' },
				{ id: 'id-3' },
			];

			expect(BaseModel.modelIndexById(items, 'id-0')).toBe(0);
			expect(BaseModel.modelIndexById(items, 'id-1')).toBe(1);
			expect(BaseModel.modelIndexById(items, 'id-2')).toBe(2);
			expect(BaseModel.modelIndexById(items, 'id-3')).toBe(3);
		});

		it('should return -1 when no item matches the id', () => {
			const items = [
				{ id: 'id-0' },
				{ id: 'id-1' },
			];

			expect(BaseModel.modelIndexById(items, 'non-existent')).toBe(-1);
			expect(BaseModel.modelIndexById(items, '')).toBe(-1);
		});

		it('should return -1 for empty items array', () => {
			expect(BaseModel.modelIndexById([], 'any-id')).toBe(-1);
		});

		it('should work correctly with revision-like items (simulating NoteRevisionViewer use case)', () => {
			const revisions = [
				{ id: 'rev-oldest', item_updated_time: 1000 },
				{ id: 'rev-middle', item_updated_time: 2000 },
				{ id: 'rev-newest', item_updated_time: 3000 },
			];

			expect(BaseModel.modelIndexById(revisions, 'rev-oldest')).toBe(0);
			expect(BaseModel.modelIndexById(revisions, 'rev-middle')).toBe(1);
			expect(BaseModel.modelIndexById(revisions, 'rev-newest')).toBe(2);
		});
	});
});
