import { useCallback, useState } from 'react';
import { NoteEntity, RevisionEntity } from '../../../services/database/types';
import RevisionService from '../../../services/RevisionService';
import { revIdToDataIndex } from './revisionIndexMapping';
import useAsyncEffect from '../../../hooks/useAsyncEffect';

export interface UseRevisionNoteResult {
	note: NoteEntity | null;
	isLoading: boolean;
	error: Error | null;
}

export function useRevisionNote(
	revisions: RevisionEntity[],
	currentRevId: string,
): UseRevisionNoteResult {
	const [note, setNote] = useState<NoteEntity | null>(null);
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<Error | null>(null);

	const loadRevisionNote = useCallback(async (revId: string) => {
		if (!revisions.length || !revId) {
			setNote(null);
			setIsLoading(false);
			setError(null);
			return;
		}

		setIsLoading(true);
		setError(null);

		try {
			const dataIndex = revIdToDataIndex(revisions, revId);

			if (dataIndex === -1) {
				setNote(null);
				setError(new Error(`Revision not found: ${revId}`));
				return;
			}

			const loadedNote = await RevisionService.instance().revisionNote(revisions, dataIndex);
			setNote(loadedNote);
		} catch (e) {
			setError(e instanceof Error ? e : new Error(String(e)));
			setNote(null);
		} finally {
			setIsLoading(false);
		}
	}, [revisions]);

	useAsyncEffect(async (event) => {
		await loadRevisionNote(currentRevId);
		if (event.cancelled) return;
	}, [loadRevisionNote, currentRevId]);

	return { note, isLoading, error };
}
