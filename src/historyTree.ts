import * as vscode from 'vscode';
import { getProjectHistory } from './history';
import { ProjectUsageRecord } from './types';

export type HistoryTreeElement = WorkspaceHistoryGroup | ProjectUsageRecord;

export interface WorkspaceHistoryGroup {
	kind: 'workspace';
	workspaceName: string;
	workspacePath: string;
	records: ProjectUsageRecord[];
}

export class HistoryTreeProvider implements vscode.TreeDataProvider<HistoryTreeElement> {
	private readonly onDidChangeTreeDataEmitter = new vscode.EventEmitter<HistoryTreeElement | undefined>();
	public readonly onDidChangeTreeData = this.onDidChangeTreeDataEmitter.event;

	public constructor(private readonly context: vscode.ExtensionContext) {}

	public refresh(): void {
		this.onDidChangeTreeDataEmitter.fire(undefined);
	}

	public getTreeItem(element: HistoryTreeElement): vscode.TreeItem {
		if (isWorkspaceGroup(element)) {
			const item = new vscode.TreeItem(element.workspaceName, vscode.TreeItemCollapsibleState.Expanded);
			item.description = `${element.records.length} 件`;
			item.tooltip = element.workspacePath || element.workspaceName;
			item.iconPath = new vscode.ThemeIcon('folder');
			return item;
		}

		const checkedAt = new Date(element.checkedAt).toLocaleString('ja-JP');
		const item = new vscode.TreeItem(`${element.provider} ${element.remainingPercent}%`, vscode.TreeItemCollapsibleState.None);
		item.description = element.action;
		item.tooltip = [
			`時刻: ${checkedAt}`,
			`Provider: ${element.provider}`,
			`モデル: ${element.model}`,
			`残量: ${element.remainingPercent}%`,
			`使用量: ${element.usedPercent}%`,
			element.resetAt ? `リセット: ${new Date(element.resetAt).toLocaleString('ja-JP')}` : undefined,
			element.source ? `取得元: ${element.source}` : undefined
		].filter(Boolean).join('\n');
		item.iconPath = new vscode.ThemeIcon(iconForRemainingPercent(element.remainingPercent));
		return item;
	}

	public getChildren(element?: HistoryTreeElement): HistoryTreeElement[] {
		if (element && isWorkspaceGroup(element)) {
			return element.records;
		}

		if (element) {
			return [];
		}

		return groupHistoryByWorkspace(getProjectHistory(this.context));
	}
}

export function groupHistoryByWorkspace(records: ProjectUsageRecord[]): WorkspaceHistoryGroup[] {
	const groups = new Map<string, WorkspaceHistoryGroup>();

	for (const record of records) {
		const key = record.workspacePath || record.workspaceName;
		const group = groups.get(key);
		if (group) {
			group.records.push(record);
			continue;
		}

		groups.set(key, {
			kind: 'workspace',
			workspaceName: record.workspaceName,
			workspacePath: record.workspacePath,
			records: [record]
		});
	}

	return [...groups.values()];
}

function isWorkspaceGroup(element: HistoryTreeElement): element is WorkspaceHistoryGroup {
	return 'kind' in element && element.kind === 'workspace';
}

function iconForRemainingPercent(remainingPercent: number): string {
	if (remainingPercent <= 5) {
		return 'error';
	}

	if (remainingPercent <= 20) {
		return 'warning';
	}

	return 'check';
}
