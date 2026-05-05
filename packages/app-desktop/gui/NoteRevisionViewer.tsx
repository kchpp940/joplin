import * as React from 'react';
import { useEffect } from 'react';
import { themeStyle } from '@joplin/lib/theme';
import { _ } from '@joplin/lib/locale';
import NoteTextViewer, { NoteViewerControl } from './NoteTextViewer';
import HelpButton from './HelpButton';
import BaseModel from '@joplin/lib/BaseModel';
import Revision from '@joplin/lib/models/Revision';
import RevisionService from '@joplin/lib/services/RevisionService';
import RevisionDiffService, { NoteDiffResult, DiffError, DiffType } from '@joplin/lib/services/RevisionDiffService';
import { MarkupLanguage } from '@joplin/renderer';
import time from '@joplin/lib/time';
import bridge from '../services/bridge';
import { NoteEntity, RevisionEntity } from '@joplin/lib/services/database/types';
import { AppState } from '../app.reducer';
const urlUtils = require('@joplin/lib/urlUtils');
const ReactTooltip = require('react-tooltip');
const { connect } = require('react-redux');
import shared from '@joplin/lib/components/shared/note-screen-shared';
import getHelpMessage from '@joplin/lib/components/shared/NoteRevisionViewer/getHelpMessage';
import shim, { MessageBoxType } from '@joplin/lib/shim';
import { RefObject, useCallback, useRef, useState } from 'react';
import useQueuedAsyncEffect from '@joplin/lib/hooks/useQueuedAsyncEffect';
import useMarkupToHtml from './hooks/useMarkupToHtml';
import useAsyncEffect from '@joplin/lib/hooks/useAsyncEffect';
import { ScrollbarSize } from '@joplin/lib/models/settings/builtInMetadata';
import { focus } from '@joplin/lib/utils/focusHandler';
import useDeleteHistoryClick from '@joplin/lib/components/shared/NoteRevisionViewer/useDeleteHistoryClick';
import { getGlobalSettings } from '@joplin/renderer/types';
import Setting from '@joplin/lib/models/Setting';

interface Props {
	themeId: number;
	noteId: string;
	onBack: ()=> void;
	customCss: string;
	scrollbarSize: ScrollbarSize;
	fontFamily: string;
	showNoteLinkIcon: boolean;
}

export enum ViewMode {
	Single = 'single',
	Diff = 'diff',
}

const useNoteContent = (
	viewerRef: RefObject<NoteViewerControl>,
	currentRevId: string,
	revisions: RevisionEntity[],
	themeId: number,
	customCss: string,
	scrollbarSize: ScrollbarSize,
	fontFamily: string,
	showNoteLinkIcon: boolean,
) => {
	const [note, setNote] = useState<NoteEntity>(null);

	const markupToHtml = useMarkupToHtml({
		themeId,
		customCss,
		plugins: {},
		whiteBackgroundNoteRendering: false,
		scrollbarSize,
		baseFontFamily: fontFamily,
	});

	useAsyncEffect(async (event) => {
		if (!revisions.length || !currentRevId) {
			setNote(null);
		} else {
			const revIndex = BaseModel.modelIndexById(revisions, currentRevId);
			const note = await RevisionService.instance().revisionNote(revisions, revIndex);
			if (!note || event.cancelled) return;
			setNote(note);
		}
	}, [revisions, currentRevId, themeId, customCss, viewerRef]);

	useQueuedAsyncEffect(async () => {
		const noteBody = note?.body ?? _('This note has no history');
		const markupLanguage = note?.markup_language ?? MarkupLanguage.Markdown;
		const result = await markupToHtml(markupLanguage, noteBody, {
			resources: await shared.attachedResources(noteBody),
			whiteBackgroundNoteRendering: markupLanguage === MarkupLanguage.Html,
			globalSettings: getGlobalSettings(Setting),
			showNoteLinkIcon,
		});

		viewerRef.current.setHtml(result.html, {
			pluginAssets: result.pluginAssets,
		});
	}, [note, viewerRef, markupToHtml, showNoteLinkIcon]);

	return note;
};

export const generateDiffHtmlWrapper = (diffContent: string, errorMessage?: string): string => {
	let html = '<!DOCTYPE html><html><head><meta charset="UTF-8">';
	html += '<style>';
	html += 'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; padding: 16px; line-height: 1.5; }';
	html += 'h3 { margin-top: 0; margin-bottom: 8px; font-size: 14px; color: #24292f; }';
	html += '.error-box { background-color: #fff8c5; border: 1px solid #d4a72c; border-radius: 6px; padding: 12px; margin-bottom: 16px; }';
	html += '.error-title { font-weight: bold; color: #9a6700; margin-bottom: 4px; }';
	html += '.error-message { color: #656d76; font-size: 14px; }';
	html += '</style></head><body>';

	if (errorMessage) {
		html += '<div class="error-box">';
		html += '<div class="error-title">' + _('Note') + '</div>';
		html += '<div class="error-message">' + errorMessage + '</div>';
		html += '</div>';
	}

	html += diffContent;
	html += '</body></html>';
	return html;
};

const NoteRevisionViewerComponent: React.FC<Props> = ({ themeId, noteId, onBack, customCss, scrollbarSize, fontFamily, showNoteLinkIcon }) => {
	const helpButton_onClick = useCallback(() => {}, []);
	const viewerRef = useRef<NoteViewerControl|null>(null);
	const revisionListRef = useRef<HTMLSelectElement|null>(null);

	const [revisions, setRevisions] = useState<RevisionEntity[]>([]);
	const [currentRevId, setCurrentRevId] = useState('');
	const [restoring, setRestoring] = useState(false);
	const [deleting, setDeleting] = useState(false);

	const [viewMode, setViewMode] = useState<ViewMode>(ViewMode.Single);
	const [oldRevId, setOldRevId] = useState('');
	const [newRevId, setNewRevId] = useState('');
	const [diffResult, setDiffResult] = useState<NoteDiffResult | DiffError | null>(null);
	const [diffLoading, setDiffLoading] = useState(false);

	const note = useNoteContent(
		viewerRef, currentRevId, revisions, themeId, customCss, scrollbarSize, fontFamily, showNoteLinkIcon,
	);

	const viewer_domReady = useCallback(async () => {
		const revisions = await Revision.allByType(BaseModel.TYPE_NOTE, noteId);

		setRevisions(revisions);
		setCurrentRevId(revisions.length ? revisions[revisions.length - 1].id : '');

		if (revisions.length >= 2) {
			setOldRevId(revisions[0].id);
			setNewRevId(revisions[revisions.length - 1].id);
		}
	}, [noteId]);

	const importButton_onClick = useCallback(async () => {
		if (!note) return;
		setRestoring(true);
		await RevisionService.instance().importRevisionNote(note);
		setRestoring(false);
		await shim.showMessageBox(RevisionService.instance().restoreSuccessMessage(note), { type: MessageBoxType.Info });
	}, [note]);

	const resetScreenState = useCallback(() => {
		setRevisions([]);
		setCurrentRevId(null);
		setOldRevId('');
		setNewRevId('');
		setDiffResult(null);
	}, []);

	const deleteHistoryButton_onClick = useDeleteHistoryClick({
		noteId: note?.id,
		setDeleting,
		resetScreenState,
	});

	const backButton_click = useCallback(() => {
		if (onBack) onBack();
	}, [onBack]);

	const computeDiff = useCallback(async () => {
		if (!oldRevId || !newRevId || revisions.length < 2) {
			setDiffResult(null);
			return;
		}

		setDiffLoading(true);
		try {
			const oldRevIndex = BaseModel.modelIndexById(revisions, oldRevId);
			const newRevIndex = BaseModel.modelIndexById(revisions, newRevId);

			const diffService = RevisionDiffService.instance();
			const result = await diffService.compareRevisions(
				revisions,
				Math.min(oldRevIndex, newRevIndex),
				Math.max(oldRevIndex, newRevIndex),
			);

			setDiffResult(result);

			if ('type' in result) {
				const errorResult = result as DiffError;
				const errorHtml = generateDiffHtmlWrapper('', errorResult.message);
				viewerRef.current.setHtml(errorHtml, { pluginAssets: [] });
			} else {
				const noteDiffResult = result as NoteDiffResult;
				const diffContent = diffService.generateDiffHtmlBody(noteDiffResult);

				const warningMessage = _('Note: Tag history is not tracked in Joplin revisions. The comparison below does not include tag changes.');

				const diffHtml = generateDiffHtmlWrapper(diffContent, warningMessage);
				viewerRef.current.setHtml(diffHtml, { pluginAssets: [] });
			}
		} catch (error) {
			console.error('Error computing diff:', error);
			const errorHtml = generateDiffHtmlWrapper('', _('Failed to compute differences: %s', error.message));
			viewerRef.current.setHtml(errorHtml, { pluginAssets: [] });
		} finally {
			setDiffLoading(false);
		}
	}, [oldRevId, newRevId, revisions]);

	const viewMode_onChange = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
		const newMode = event.target.value as ViewMode;
		setViewMode(newMode);

		if (newMode === ViewMode.Single) {
			setCurrentRevId(newRevId || (revisions.length ? revisions[revisions.length - 1].id : ''));
		} else {
			if (revisions.length >= 2) {
				void computeDiff();
			}
		}
	}, [newRevId, revisions, computeDiff]);

	const oldRev_onChange = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
		setOldRevId(event.target.value);
	}, []);

	const newRev_onChange = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
		setNewRevId(event.target.value);
		if (viewMode === ViewMode.Single) {
			setCurrentRevId(event.target.value);
		}
	}, [viewMode]);

	const compareButton_onClick = useCallback(() => {
		void computeDiff();
	}, [computeDiff]);

	const revisionList_onChange: React.ChangeEventHandler<HTMLSelectElement> = useCallback((event) => {
		const value = event.target.value;

		if (!value) {
			if (onBack) onBack();
		} else {
			setCurrentRevId(value);
		}
	}, [onBack]);

	const webview_ipcMessage = useCallback(async (event: any) => {
		const msg = event.channel ? event.channel : '';

		try {
			if (msg.indexOf('checkboxclick:') === 0) {
			} else if (msg.indexOf('joplin://') === 0) {
				throw new Error(_('Unsupported link or message: %s', msg));
			} else if (urlUtils.urlProtocol(msg)) {
				await bridge().openExternal(msg);
			} else if (msg.indexOf('#') === 0) {
			} else {
				console.warn(`Unsupported message in revision view: ${msg}`);
			}
		} catch (error) {
			console.warn(error);
			bridge().showErrorMessageBox(error.message);
		}
	}, []);

	useAsyncEffect(async () => {
		if (viewMode === ViewMode.Diff && oldRevId && newRevId && revisions.length >= 2) {
			await computeDiff();
		}
	}, [viewMode, oldRevId, newRevId, revisions.length, computeDiff]);

	const theme = themeStyle(themeId);

	const revisionListItems = [];
	const revs = revisions.slice().reverse();
	for (let i = 0; i < revs.length; i++) {
		const rev = revs[i];
		const stats = Revision.revisionPatchStatsText(rev);

		revisionListItems.push(
			<option key={rev.id} value={rev.id}>
				{`${time.formatMsToLocal(rev.item_updated_time)} (${stats})`}
			</option>,
		);
	}

	const canCompare = revisions.length >= 2 && oldRevId && newRevId && oldRevId !== newRevId;

	const restoreButtonTitle = _('Restore');
	const deleteHistoryButtonTitle = _('Delete history');
	const helpMessage = getHelpMessage(restoreButtonTitle);

	const titleInput = (
		<div className='revision-viewer-title'>
			<button onClick={backButton_click} style={{ ...theme.buttonStyle, marginRight: 10, height: theme.inputStyle.height }}>
				<i style={theme.buttonIconStyle} className={'fa fa-chevron-left'}></i>{_('Back')}
			</button>

			<input readOnly type="text" className='title' style={theme.inputStyle} value={note?.title ?? ''} />

			<select
				value={viewMode}
				style={{ ...theme.dropdownList, marginLeft: 10, minWidth: 120 }}
				onChange={viewMode_onChange}
			>
				<option value={ViewMode.Single}>{_('Single View')}</option>
				<option value={ViewMode.Diff}>{_('Compare Versions')}</option>
			</select>

			{viewMode === ViewMode.Single ? (
				<select
					disabled={!revisions.length}
					value={currentRevId}
					className='revisions'
					style={theme.dropdownList}
					onChange={revisionList_onChange}
					ref={revisionListRef}
				>
					{revisionListItems}
				</select>
			) : (
				<>
					<span style={{ marginLeft: 10, color: theme.colorFaded, fontSize: 12 }}>{_('From:')}</span>
					<select
						disabled={!revisions.length}
						value={oldRevId}
						style={theme.dropdownList}
						onChange={oldRev_onChange}
					>
						{revisionListItems}
					</select>

					<span style={{ marginLeft: 10, color: theme.colorFaded, fontSize: 12 }}>{_('To:')}</span>
					<select
						disabled={!revisions.length}
						value={newRevId}
						style={theme.dropdownList}
						onChange={newRev_onChange}
					>
						{revisionListItems}
					</select>

					<button
						disabled={!canCompare || diffLoading}
						onClick={compareButton_onClick}
						style={{ ...theme.buttonStyle, marginLeft: 10, height: theme.inputStyle.height }}
					>
						{diffLoading ? _('Comparing...') : _('Compare')}
					</button>
				</>
			)}

			{viewMode === ViewMode.Single && (
				<>
					<button
						disabled={!revisions.length || restoring}
						onClick={importButton_onClick}
						className='restore'
						style={{ ...theme.buttonStyle, marginLeft: 10, height: theme.inputStyle.height }}
					>
						{restoreButtonTitle}
					</button>
					<button
						disabled={!revisions.length || deleting}
						onClick={deleteHistoryButton_onClick}
						className='deleteHistory'
						style={{ ...theme.buttonStyle, marginLeft: 10, height: theme.inputStyle.height }}
					>
						{deleteHistoryButtonTitle}
					</button>
				</>
			)}

			<HelpButton tip={helpMessage} id="noteRevisionHelpButton" onClick={helpButton_onClick} />
		</div>
	);

	const viewer = (
		<NoteTextViewer
			themeId={themeId}
			viewerStyle={{ display: 'flex', flex: 1, borderLeft: 'none' }}
			ref={viewerRef}
			onDomReady={viewer_domReady}
			onIpcMessage={webview_ipcMessage}
		/>
	);

	useEffect(() => {
		if (viewMode === ViewMode.Single) {
			focus('NoteRevisionViewer', revisionListRef.current);
		}
	}, [revisionListRef, revisions, viewMode]);

	return (
		<div className='revision-viewer-root'>
			{titleInput}
			{viewer}
			<ReactTooltip place="bottom" delayShow={300} className="help-tooltip" />
		</div>
	);
};

const mapStateToProps = (state: AppState) => {
	return {
		themeId: state.settings.theme,
		scrollbarSize: state.settings['style.scrollbarSize'],
		fontFamily: state.settings['style.viewer.fontFamily'],
		showNoteLinkIcon: state.settings['notes.showNoteLinkIcon'],
	};
};

const NoteRevisionViewer = connect(mapStateToProps)(NoteRevisionViewerComponent);

export default NoteRevisionViewer;
