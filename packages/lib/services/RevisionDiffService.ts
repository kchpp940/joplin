import BaseModel from '../BaseModel';
import Note from '../models/Note';
import Resource from '../models/Resource';
import Revision from '../models/Revision';
import RevisionService from './RevisionService';
import { NoteEntity, RevisionEntity, ResourceEntity } from './database/types';
import { _ } from '../locale';

const DiffMatchPatch = require('diff-match-patch');
const dmp = new DiffMatchPatch();

export enum DiffType {
	Added = 'added',
	Removed = 'removed',
	Unchanged = 'unchanged',
}

export interface TextDiffSegment {
	type: DiffType;
	content: string;
}

export interface TextDiffResult {
	segments: TextDiffSegment[];
	addedCount: number;
	removedCount: number;
}

export interface ResourceDiff {
	id: string;
	type: DiffType.Added | DiffType.Removed;
	resource?: ResourceEntity;
	title?: string;
	filename?: string;
}

export interface NoteDiffResult {
	title: TextDiffResult;
	body: TextDiffResult;
	resources: ResourceDiff[];
	hasDifferences: boolean;
}

export interface DiffError {
	type: 'no_history' | 'not_enough_versions' | 'resource_missing' | 'general';
	message: string;
}

export default class RevisionDiffService {
	private static instance_: RevisionDiffService;

	public static instance(): RevisionDiffService {
		if (this.instance_) return this.instance_;
		this.instance_ = new RevisionDiffService();
		return this.instance_;
	}

	public computeTextDiff(oldText: string, newText: string): TextDiffResult {
		const oldStr = oldText || '';
		const newStr = newText || '';

		if (oldStr === newStr) {
			return {
				segments: oldStr ? [{ type: DiffType.Unchanged, content: oldStr }] : [],
				addedCount: 0,
				removedCount: 0,
			};
		}

		const diffs = dmp.diff_main(oldStr, newStr);
		dmp.diff_cleanupSemantic(diffs);

		const segments: TextDiffSegment[] = [];
		let addedCount = 0;
		let removedCount = 0;

		for (const diff of diffs) {
			const [operation, text] = diff;
			let type: DiffType;

			if (operation === -1) {
				type = DiffType.Removed;
				removedCount += text.length;
			} else if (operation === 1) {
				type = DiffType.Added;
				addedCount += text.length;
			} else {
				type = DiffType.Unchanged;
			}

			segments.push({ type, content: text });
		}

		return { segments, addedCount, removedCount };
	}

	public mergeConsecutiveDiffs(diffResult: TextDiffResult): TextDiffResult {
		if (diffResult.segments.length <= 1) return diffResult;

		const merged: TextDiffSegment[] = [];
		let current = diffResult.segments[0];

		for (let i = 1; i < diffResult.segments.length; i++) {
			const next = diffResult.segments[i];
			if (next.type === current.type) {
				current = {
					type: current.type,
					content: current.content + next.content,
				};
			} else {
				merged.push(current);
				current = next;
			}
		}
		merged.push(current);

		return {
			segments: merged,
			addedCount: diffResult.addedCount,
			removedCount: diffResult.removedCount,
		};
	}

	public async computeResourceDiffs(oldBody: string, newBody: string): Promise<ResourceDiff[]> {
		const oldResourceIds = await Note.linkedItemIdsByType(BaseModel.TYPE_RESOURCE, oldBody || '');
		const newResourceIds = await Note.linkedItemIdsByType(BaseModel.TYPE_RESOURCE, newBody || '');

		const oldSet = new Set(oldResourceIds);
		const newSet = new Set(newResourceIds);

		const diffs: ResourceDiff[] = [];

		for (const id of oldResourceIds) {
			if (!newSet.has(id)) {
				const resource = await Resource.load(id);
				diffs.push({
					id,
					type: DiffType.Removed,
					resource: resource || undefined,
					title: resource?.title,
					filename: resource?.filename,
				});
			}
		}

		for (const id of newResourceIds) {
			if (!oldSet.has(id)) {
				const resource = await Resource.load(id);
				diffs.push({
					id,
					type: DiffType.Added,
					resource: resource || undefined,
					title: resource?.title,
					filename: resource?.filename,
				});
			}
		}

		return diffs;
	}

	public async compareNotes(
		oldNote: NoteEntity,
		newNote: NoteEntity,
	): Promise<NoteDiffResult> {
		const titleDiff = this.computeTextDiff(oldNote.title || '', newNote.title || '');
		const bodyDiff = this.computeTextDiff(oldNote.body || '', newNote.body || '');
		const resourceDiffs = await this.computeResourceDiffs(oldNote.body || '', newNote.body || '');

		const hasDifferences =
			titleDiff.addedCount > 0 ||
			titleDiff.removedCount > 0 ||
			bodyDiff.addedCount > 0 ||
			bodyDiff.removedCount > 0 ||
			resourceDiffs.length > 0;

		return {
			title: this.mergeConsecutiveDiffs(titleDiff),
			body: this.mergeConsecutiveDiffs(bodyDiff),
			resources: resourceDiffs,
			hasDifferences,
		};
	}

	public async compareRevisions(
		revisions: RevisionEntity[],
		oldRevIndex: number,
		newRevIndex: number,
	): Promise<NoteDiffResult | DiffError> {
		if (!revisions || revisions.length === 0) {
			return {
				type: 'no_history',
				message: _('This note has no history'),
			};
		}

		if (revisions.length < 2) {
			return {
				type: 'not_enough_versions',
				message: _('Need at least 2 versions to compare'),
			};
		}

		if (oldRevIndex < 0 || oldRevIndex >= revisions.length) {
			return {
				type: 'general',
				message: _('Invalid old revision index'),
			};
		}

		if (newRevIndex < 0 || newRevIndex >= revisions.length) {
			return {
				type: 'general',
				message: _('Invalid new revision index'),
			};
		}

		const revisionService = RevisionService.instance();
		const oldNote = await revisionService.revisionNote(revisions, oldRevIndex);
		const newNote = await revisionService.revisionNote(revisions, newRevIndex);

		return this.compareNotes(oldNote, newNote);
	}

	public formatDiffForMarkdown(diffResult: TextDiffResult): string {
		let output = '';
		for (const segment of diffResult.segments) {
			if (segment.type === DiffType.Added) {
				output += `<span style="background-color: #e6ffec; color: #24292f;">${this.escapeHtml(segment.content)}</span>`;
			} else if (segment.type === DiffType.Removed) {
				output += `<span style="background-color: #ffebe9; color: #24292f; text-decoration: line-through;">${this.escapeHtml(segment.content)}</span>`;
			} else {
				output += this.escapeHtml(segment.content);
			}
		}
		return output;
	}

	public formatDiffForPlainText(diffResult: TextDiffResult): string {
		let output = '';
		for (const segment of diffResult.segments) {
			if (segment.type === DiffType.Added) {
				output += `[+${segment.content}+]`;
			} else if (segment.type === DiffType.Removed) {
				output += `[-${segment.content}-]`;
			} else {
				output += segment.content;
			}
		}
		return output;
	}

	private escapeHtml(text: string): string {
		return text
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#039;');
	}

	public generateDiffHtmlBody(diffResult: NoteDiffResult): string {
		let html = '';

		html += '<div style="margin-bottom: 16px; padding: 8px; background-color: #f6f8fa; border-radius: 6px;">';
		html += '<h3 style="margin-top: 0; margin-bottom: 8px;">' + _('Title Changes') + '</h3>';
		if (diffResult.title.segments.length === 0 || (diffResult.title.addedCount === 0 && diffResult.title.removedCount === 0)) {
			html += '<p style="color: #656d76; margin: 0;">' + _('No changes') + '</p>';
		} else {
			html += `<p style="margin: 0;">${this.formatDiffForMarkdown(diffResult.title)}</p>`;
			html += `<p style="margin-top: 8px; margin-bottom: 0; font-size: 12px; color: #656d76;">`;
			html += `<span style="color: #1a7f37;">+${diffResult.title.addedCount}</span> / `;
			html += `<span style="color: #cf222e;">-${diffResult.title.removedCount}</span>`;
			html += '</p>';
		}
		html += '</div>';

		html += '<div style="margin-bottom: 16px;">';
		html += '<h3 style="margin-top: 0; margin-bottom: 8px;">' + _('Content Changes') + '</h3>';
		if (diffResult.body.segments.length === 0 || (diffResult.body.addedCount === 0 && diffResult.body.removedCount === 0)) {
			html += '<p style="color: #656d76; margin: 0;">' + _('No changes') + '</p>';
		} else {
			html += `<div style="white-space: pre-wrap; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; line-height: 1.5;">`;
			html += this.formatDiffForMarkdown(diffResult.body);
			html += '</div>';
			html += `<p style="margin-top: 8px; margin-bottom: 0; font-size: 12px; color: #656d76;">`;
			html += `<span style="color: #1a7f37;">+${diffResult.body.addedCount}</span> / `;
			html += `<span style="color: #cf222e;">-${diffResult.body.removedCount}</span>`;
			html += '</p>';
		}
		html += '</div>';

		if (diffResult.resources.length > 0) {
			html += '<div style="margin-bottom: 16px; padding: 8px; background-color: #f6f8fa; border-radius: 6px;">';
			html += '<h3 style="margin-top: 0; margin-bottom: 8px;">' + _('Attachment Changes') + '</h3>';
			html += '<ul style="margin: 0; padding-left: 20px;">';
			for (const resource of diffResult.resources) {
				const name = resource.title || resource.filename || resource.id;
				if (resource.type === DiffType.Added) {
					html += `<li style="color: #1a7f37;"><span style="font-weight: bold;">+</span> ${this.escapeHtml(name)}</li>`;
				} else {
					html += `<li style="color: #cf222e;"><span style="font-weight: bold;">-</span> ${this.escapeHtml(name)}</li>`;
				}
			}
			html += '</ul>';
			html += '</div>';
		}

		return html;
	}
}

export { RevisionDiffService };
