import * as vscode from 'vscode';
import { evaluateUsageAlert } from './alerts';
import { buildCodexTerminalCommand } from './codexCommand';
import { getConfig } from './config';
import { createOrShowDashboardPanel } from './dashboard';
import { clearProjectHistory, formatHistory, getProjectHistory, recordProjectUsage } from './history';
import { HistoryTreeProvider } from './historyTree';
import { suggestModel } from './modelSuggestion';
import { createUsageProvider, getAllUsageSnapshots } from './providers';
import { UsageProviderKind, UsageSnapshot } from './types';

let statusBarItem: vscode.StatusBarItem | undefined;
let refreshTimer: NodeJS.Timeout | undefined;
let latestSnapshot: UsageSnapshot | undefined;
let latestSnapshots: UsageSnapshot[] = [];
let historyTreeProvider: HistoryTreeProvider | undefined;
let dashboardPanel: vscode.WebviewPanel | undefined;
let codexTerminal: vscode.Terminal | undefined;

export function activate(context: vscode.ExtensionContext) {
	statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
	statusBarItem.command = 'ai-usage-guard.showDashboard';
	statusBarItem.tooltip = 'Codex / Gemini 使用量ダッシュボードを開く';
	context.subscriptions.push(statusBarItem);

	historyTreeProvider = new HistoryTreeProvider(context);
	context.subscriptions.push(vscode.window.registerTreeDataProvider('aiUsageGuard.historyView', historyTreeProvider));

	context.subscriptions.push(
		vscode.commands.registerCommand('ai-usage-guard.refreshUsage', async () => refreshUsage(context, true)),
		vscode.commands.registerCommand('ai-usage-guard.checkBeforeRun', async () => checkBeforeRun(context)),
		vscode.commands.registerCommand('ai-usage-guard.suggestModelSwitch', async () => showModelSuggestion()),
		vscode.commands.registerCommand('ai-usage-guard.showProjectHistory', async () => showProjectHistory(context)),
		vscode.commands.registerCommand('ai-usage-guard.openOfficialUsage', async (provider?: 'codex' | 'gemini') => openOfficialUsage(provider)),
		vscode.commands.registerCommand('ai-usage-guard.runCodex', async () => runCodex(context)),
		vscode.commands.registerCommand('ai-usage-guard.refreshHistoryView', () => historyTreeProvider?.refresh()),
		vscode.commands.registerCommand('ai-usage-guard.showDashboard', async () => showDashboard(context)),
		vscode.commands.registerCommand('ai-usage-guard.clearProjectHistory', async () => clearHistory(context)),
		vscode.commands.registerCommand('ai-usage-guard.selectProvider', async (provider: 'codex' | 'gemini') => selectProvider(context, provider)),
		vscode.window.onDidCloseTerminal((terminal) => {
			if (terminal === codexTerminal) {
				codexTerminal = undefined;
			}
		}),
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration('aiUsageGuard')) {
				scheduleRefresh(context);
				void refreshUsage(context, false);
			}
		})
	);

	scheduleRefresh(context);
	void refreshUsage(context, false);
}

export function deactivate() {
	if (refreshTimer) {
		clearInterval(refreshTimer);
		refreshTimer = undefined;
	}
}

async function refreshUsage(context: vscode.ExtensionContext, showResult: boolean, providerOverride?: UsageProviderKind): Promise<UsageSnapshot> {
	const baseConfig = getConfig();
	const config = providerOverride ? { ...baseConfig, provider: providerOverride } : baseConfig;
	const provider = createUsageProvider(config);
	const snapshot = await provider.getUsage();
	latestSnapshot = snapshot;
	latestSnapshots = await getAllUsageSnapshots(config);
	updateStatusBar(snapshot);
	updateDashboard(context, snapshot);

	const alert = evaluateUsageAlert(snapshot, config);
	if (showResult || alert.level === 'warning') {
		void vscode.window.showInformationMessage(alert.message);
	}
	if (alert.level === 'blocked') {
		void vscode.window.showWarningMessage(alert.message, 'モデル切替提案').then((selected) => {
			if (selected === 'モデル切替提案') {
				void showModelSuggestion();
			}
		});
	}

	recordUsageAndRefreshHistory(context, snapshot, showResult ? '手動更新' : '自動更新');
	return snapshot;
}

async function runCodex(context: vscode.ExtensionContext): Promise<void> {
	const prompt = await vscode.window.showInputBox({
		title: 'Codex 実行',
		prompt: 'Codex に渡す指示を入力してください',
		placeHolder: 'この変更をレビューして',
		ignoreFocusOut: true
	});

	if (!prompt || prompt.trim().length === 0) {
		return;
	}

	const snapshot = latestSnapshot ?? await refreshUsage(context, false);
	const config = getConfig();
	const alert = evaluateUsageAlert(snapshot, config);

	if (alert.level === 'blocked') {
		const selected = await vscode.window.showWarningMessage(alert.message, '公式 usage ページを開く', 'モデル切替提案');
		if (selected === '公式 usage ページを開く') {
			await openOfficialUsage('codex');
		}
		if (selected === 'モデル切替提案') {
			await showModelSuggestion();
		}
		return;
	}

	if (alert.level === 'warning') {
		const selected = await vscode.window.showWarningMessage(`${alert.message} Codex を実行しますか？`, '実行する', '中止');
		if (selected !== '実行する') {
			return;
		}
	}

	const terminal = getOrCreateCodexTerminal();
	terminal.show();
	terminal.sendText(buildCodexTerminalCommand(config.codexCommand, prompt.trim()));
	recordUsageAndRefreshHistory(context, snapshot, 'Codex 実行');
	schedulePostRunRefresh(context, config.codexRefreshAfterRunSeconds);
}

async function checkBeforeRun(context: vscode.ExtensionContext): Promise<void> {
	const snapshot = latestSnapshot ?? await refreshUsage(context, false);
	const alert = evaluateUsageAlert(snapshot, getConfig());

	if (alert.level === 'blocked') {
		const selected = await vscode.window.showWarningMessage(alert.message, 'モデル切替提案', '履歴を見る');
		if (selected === 'モデル切替提案') {
			await showModelSuggestion();
		}
		if (selected === '履歴を見る') {
			await showProjectHistory(context);
		}
		return;
	}

	recordUsageAndRefreshHistory(context, snapshot, '実行前チェック');
	void vscode.window.showInformationMessage(alert.message);
}

async function openOfficialUsage(provider?: 'codex' | 'gemini'): Promise<void> {
	const target = provider ?? latestSnapshot?.provider ?? getConfig().provider;
	const url = target === 'gemini'
		? 'https://ai.google.dev/gemini-api/docs/rate-limits'
		: 'https://chatgpt.com/codex/settings/usage';
	await vscode.env.openExternal(vscode.Uri.parse(url));
}

async function selectProvider(context: vscode.ExtensionContext, provider: 'codex' | 'gemini'): Promise<void> {
	const cachedSnapshot = latestSnapshots.find((snapshot) => snapshot.provider === provider);
	if (cachedSnapshot) {
		latestSnapshot = cachedSnapshot;
		updateStatusBar(cachedSnapshot);
		updateDashboard(context, cachedSnapshot);
	}

	const target = vscode.workspace.workspaceFolders
		? vscode.ConfigurationTarget.Workspace
		: vscode.ConfigurationTarget.Global;
	await vscode.workspace.getConfiguration('aiUsageGuard').update('provider', provider, target);
	void refreshUsage(context, false, provider);
}

async function showDashboard(context: vscode.ExtensionContext): Promise<void> {
	const snapshot = latestSnapshot ?? await refreshUsage(context, false);
	const existingPanel = dashboardPanel;
	dashboardPanel = createOrShowDashboardPanel(context, {
		snapshot,
		snapshots: latestSnapshots,
		history: getProjectHistory(context),
		officialUsageUrls: {
			codex: 'https://chatgpt.com/codex/settings/usage',
			gemini: 'https://ai.google.dev/gemini-api/docs/rate-limits'
		}
	}, existingPanel);

	if (!existingPanel) {
		dashboardPanel.onDidDispose(() => {
			dashboardPanel = undefined;
		}, undefined, context.subscriptions);
	}
}

async function showModelSuggestion(): Promise<void> {
	if (!latestSnapshot) {
		void vscode.window.showInformationMessage('残量を取得してからモデル切替を提案します。');
		return;
	}

	const suggestion = suggestModel(latestSnapshot, latestSnapshots);
	await vscode.window.showInformationMessage(suggestion.title, { modal: true, detail: suggestion.detail });
}

async function showProjectHistory(context: vscode.ExtensionContext): Promise<void> {
	const document = await vscode.workspace.openTextDocument({
		content: formatHistory(getProjectHistory(context)),
		language: 'plaintext'
	});
	await vscode.window.showTextDocument(document, { preview: true });
}

async function clearHistory(context: vscode.ExtensionContext): Promise<void> {
	const selected = await vscode.window.showWarningMessage('AI Usage Guard の使用履歴を削除しますか？', { modal: true }, '削除する');
	if (selected !== '削除する') {
		return;
	}

	await clearProjectHistory(context);
	historyTreeProvider?.refresh();
	if (latestSnapshot) {
		updateDashboard(context, latestSnapshot);
	}
	void vscode.window.showInformationMessage('使用履歴を削除しました。');
}

function recordUsageAndRefreshHistory(context: vscode.ExtensionContext, snapshot: UsageSnapshot, action: string): void {
	recordProjectUsage(context, snapshot, action);
	historyTreeProvider?.refresh();
	updateDashboard(context, snapshot);
}

function updateDashboard(context: vscode.ExtensionContext, snapshot: UsageSnapshot): void {
	if (!dashboardPanel) {
		return;
	}

	dashboardPanel = createOrShowDashboardPanel(context, {
		snapshot,
		snapshots: latestSnapshots,
		history: getProjectHistory(context),
		officialUsageUrls: {
			codex: 'https://chatgpt.com/codex/settings/usage',
			gemini: 'https://ai.google.dev/gemini-api/docs/rate-limits'
		}
	}, dashboardPanel);
}

function getOrCreateCodexTerminal(): vscode.Terminal {
	if (codexTerminal) {
		return codexTerminal;
	}

	codexTerminal = vscode.window.createTerminal('AI Usage Guard');
	return codexTerminal;
}

function schedulePostRunRefresh(context: vscode.ExtensionContext, delaySeconds: number): void {
	if (delaySeconds <= 0) {
		return;
	}

	setTimeout(() => {
		void refreshUsage(context, false);
	}, delaySeconds * 1000);
}

function scheduleRefresh(context: vscode.ExtensionContext): void {
	if (refreshTimer) {
		clearInterval(refreshTimer);
	}

	refreshTimer = setInterval(() => {
		void refreshUsage(context, false);
	}, getConfig().refreshIntervalSeconds * 1000);
}

function updateStatusBar(snapshot: UsageSnapshot): void {
	if (!statusBarItem) {
		return;
	}

	const label = snapshot.provider === 'codex' ? 'Codex' : 'Gemini';
	const observedLabel = snapshot.provider === 'codex' && snapshot.source && snapshot.source !== 'VS Code 設定'
		? '観測残量'
		: '残量';
	const resetText = snapshot.resetAt ? ` / リセット: ${new Date(snapshot.resetAt).toLocaleString('ja-JP')}` : '';
	const sourceText = snapshot.source ? ` / 取得元: ${snapshot.source}` : '';
	const observedNote = observedLabel === '観測残量'
		? ' / 注: ローカルログ由来の最後に観測できた値です。公式 usage ページと差がある場合は公式値を優先してください。'
		: '';
	statusBarItem.text = `$(pulse) ${label} ${observedLabel}: ${snapshot.remainingPercent}%`;
	statusBarItem.tooltip = `${label} 使用量: ${snapshot.usedPercent}% / モデル: ${snapshot.model}${resetText}${sourceText}${observedNote} / クリックでダッシュボードを開く`;
	statusBarItem.show();
}
