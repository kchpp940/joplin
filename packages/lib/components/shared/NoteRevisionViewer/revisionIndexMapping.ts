import BaseModel from '../../../BaseModel';
import { RevisionEntity } from '../../../services/database/types';

export interface RevisionIndexMapping {
	dataIndexToUiIndex: Map<number, number>;
	uiIndexToDataIndex: Map<number, number>;
	revIdToDataIndex: Map<string, number>;
	revIdToUiIndex: Map<string, number>;
}

export function createRevisionIndexMapping(revisions: RevisionEntity[]): RevisionIndexMapping {
	const dataIndexToUiIndex = new Map<number, number>();
	const uiIndexToDataIndex = new Map<number, number>();
	const revIdToDataIndex = new Map<string, number>();
	const revIdToUiIndex = new Map<string, number>();

	const totalRevisions = revisions.length;

	for (let dataIndex = 0; dataIndex < totalRevisions; dataIndex++) {
		const uiIndex = totalRevisions - 1 - dataIndex;
		const revision = revisions[dataIndex];

		dataIndexToUiIndex.set(dataIndex, uiIndex);
		uiIndexToDataIndex.set(uiIndex, dataIndex);
		revIdToDataIndex.set(revision.id, dataIndex);
		revIdToUiIndex.set(revision.id, uiIndex);
	}

	return {
		dataIndexToUiIndex,
		uiIndexToDataIndex,
		revIdToDataIndex,
		revIdToUiIndex,
	};
}

export function getDataIndexByRevId(mapping: RevisionIndexMapping, revId: string): number {
	const index = mapping.revIdToDataIndex.get(revId);
	return index !== undefined ? index : -1;
}

export function getUiIndexByRevId(mapping: RevisionIndexMapping, revId: string): number {
	const index = mapping.revIdToUiIndex.get(revId);
	return index !== undefined ? index : -1;
}

export function getDataIndexByUiIndex(mapping: RevisionIndexMapping, uiIndex: number): number {
	const index = mapping.uiIndexToDataIndex.get(uiIndex);
	return index !== undefined ? index : -1;
}

export function getUiIndexByDataIndex(mapping: RevisionIndexMapping, dataIndex: number): number {
	const index = mapping.dataIndexToUiIndex.get(dataIndex);
	return index !== undefined ? index : -1;
}

export function getLatestDataIndex(revisions: RevisionEntity[]): number {
	return revisions.length > 0 ? revisions.length - 1 : -1;
}

export function getLatestRevId(revisions: RevisionEntity[]): string {
	return revisions.length > 0 ? revisions[revisions.length - 1].id : '';
}

export function getOldestDataIndex(_revisions: RevisionEntity[]): number {
	return 0;
}

export function getOldestRevId(revisions: RevisionEntity[]): string {
	return revisions.length > 0 ? revisions[0].id : '';
}

export function uiDisplayOrder(revisions: RevisionEntity[]): RevisionEntity[] {
	return revisions.slice().reverse();
}

export function revIdToDataIndex(revisions: RevisionEntity[], revId: string): number {
	return BaseModel.modelIndexById(revisions, revId);
}
