export {
	createRevisionIndexMapping,
	getDataIndexByRevId,
	getUiIndexByRevId,
	getDataIndexByUiIndex,
	getUiIndexByDataIndex,
	getLatestDataIndex,
	getLatestRevId,
	getOldestDataIndex,
	getOldestRevId,
	uiDisplayOrder,
	revIdToDataIndex,
	RevisionIndexMapping,
} from './revisionIndexMapping';

export { useRevisionNote, UseRevisionNoteResult } from './useRevisionNote';

export { default as useDeleteHistoryClick } from './useDeleteHistoryClick';
export { default as getHelpMessage } from './getHelpMessage';
