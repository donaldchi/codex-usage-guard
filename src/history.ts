import * as vscode from 'vscode';
import { ProjectUsageRecord, UsageSnapshot } from './types';

const historyKey = 'aiUsageGuard.projectHistory';
const maxRecords = 200;

export function recordProjectUsage(context: vscode.ExtensionContext, snapshot: UsageSnapshot, action: string): ProjectUsageRecord {
	const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
	const record: ProjectUsageRecord = {
		...snapshot,
		action,
		workspaceName: workspaceFolder?.name ?? '未設定ワークスペース',
		workspacePath: workspaceFolder?.uri.fsPath ?? ''
	};

	const history = getProjectHistory(context);
	void context.globalState.update(historyKey, [record, ...history].slice(0, maxRecords));

	return record;
}

export function getProjectHistory(context: vscode.ExtensionContext): ProjectUsageRecord[] {
	return context.globalState.get<ProjectUsageRecord[]>(historyKey, []);
}

export async function clearProjectHistory(context: vscode.ExtensionContext): Promise<void> {
	await context.globalState.update(historyKey, []);
}

export function formatHistory(records: ProjectUsageRecord[]): string {
	if (records.length === 0) {
		return '使用履歴はまだありません。';
	}

	return records
		.slice(0, 20)
		.map((record) => {
			const checkedAt = new Date(record.checkedAt).toLocaleString('ja-JP');
			return `${checkedAt} ${record.workspaceName} ${record.provider} ${record.model} 残量 ${record.remainingPercent}% (${record.action})`;
		})
		.join('\n');
}
