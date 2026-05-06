import * as vscode from 'vscode';
import { ProjectUsageRecord, UsageLimitWindow, UsageSnapshot } from './types';

export interface DashboardData {
	snapshot: UsageSnapshot;
	snapshots?: UsageSnapshot[];
	history: ProjectUsageRecord[];
}

interface DashboardMessage {
	command?: 'refresh' | 'official' | 'selectProvider';
	provider?: string;
}

export function renderDashboard(data: DashboardData): string {
	const snapshot = data.snapshot;
	const snapshots = data.snapshots && data.snapshots.length > 0 ? data.snapshots : [snapshot];
	const providerLabel = snapshot.provider === 'codex' ? 'Codex' : 'Gemini';
	const remainingLabel = snapshot.provider === 'codex' && snapshot.source && snapshot.source !== 'VS Code 設定'
		? '観測残量'
		: '残量';
	const status = statusForPercent(snapshot.remainingPercent);
	const updatedAt = formatDateTime(snapshot.checkedAt);
	const resetAt = snapshot.resetAt ? formatDateTime(snapshot.resetAt) : '未取得';
	const windows = snapshot.windows && snapshot.windows.length > 0
		? snapshot.windows
		: [{ name: '全体', usedPercent: snapshot.usedPercent, remainingPercent: snapshot.remainingPercent, resetAt: snapshot.resetAt }];
	const recentHistory = data.history.slice(0, 8);

	return `<!DOCTYPE html>
<html lang="ja">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<style>
		:root {
			color-scheme: light dark;
			--bg: var(--vscode-editor-background);
			--fg: var(--vscode-editor-foreground);
			--muted: var(--vscode-descriptionForeground);
			--border: var(--vscode-panel-border);
			--card: var(--vscode-sideBar-background);
			--accent: #2f80ed;
			--good: #238636;
			--warn: #d29922;
			--danger: #da3633;
			--teal: #16837a;
		}
		body {
			margin: 0;
			background: var(--bg);
			color: var(--fg);
			font-family: var(--vscode-font-family);
			font-size: var(--vscode-font-size);
		}
		main {
			max-width: 1120px;
			margin: 0 auto;
			padding: 24px;
		}
		.header {
			display: grid;
			grid-template-columns: minmax(240px, 1fr) auto;
			gap: 16px;
			align-items: end;
			padding-bottom: 18px;
			border-bottom: 1px solid var(--border);
		}
		h1 {
			margin: 0 0 8px;
			font-size: 24px;
			font-weight: 650;
			letter-spacing: 0;
		}
		.subtle {
			color: var(--muted);
			line-height: 1.55;
		}
		.actions {
			display: flex;
			gap: 8px;
			flex-wrap: wrap;
			justify-content: flex-end;
		}
		button {
			border: 1px solid var(--vscode-button-border, transparent);
			background: var(--vscode-button-background);
			color: var(--vscode-button-foreground);
			border-radius: 4px;
			padding: 7px 11px;
			font: inherit;
			cursor: pointer;
		}
		button.secondary {
			background: var(--vscode-button-secondaryBackground);
			color: var(--vscode-button-secondaryForeground);
		}
		button.providerCard {
			color: var(--fg);
			text-align: left;
			font: inherit;
		}
		.grid {
			display: grid;
			grid-template-columns: 320px minmax(0, 1fr);
			gap: 16px;
			margin-top: 18px;
		}
		.providerGrid {
			display: grid;
			grid-template-columns: repeat(2, minmax(260px, 1fr));
			gap: 12px;
			margin-top: 18px;
		}
		.card {
			border: 1px solid var(--border);
			background: var(--card);
			border-radius: 8px;
			padding: 16px;
		}
		.meterWrap {
			display: grid;
			place-items: center;
			min-height: 250px;
		}
		.providerCard {
			display: grid;
			grid-template-columns: 110px 1fr;
			gap: 14px;
			align-items: center;
			cursor: pointer;
			width: 100%;
			transition: border-color 120ms ease, background 120ms ease;
		}
		.providerCard:hover {
			border-color: var(--vscode-focusBorder);
		}
		.providerCard.active {
			border-color: var(--vscode-focusBorder);
			background: color-mix(in srgb, var(--vscode-focusBorder) 10%, var(--card));
		}
		.miniRing {
			width: 100px;
			aspect-ratio: 1;
			border-radius: 50%;
			display: grid;
			place-items: center;
			background: conic-gradient(var(--ring-color) var(--ring-value), color-mix(in srgb, var(--muted) 22%, transparent) 0);
			position: relative;
		}
		.miniRing::after {
			content: "";
			position: absolute;
			inset: 11px;
			border-radius: 50%;
			background: var(--card);
			border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
		}
		.miniRingText {
			position: relative;
			z-index: 1;
			font-size: 20px;
			font-weight: 700;
		}
		.providerName {
			font-size: 18px;
			font-weight: 700;
			margin-bottom: 4px;
		}
		.providerMeta {
			display: grid;
			gap: 4px;
			color: var(--muted);
			overflow-wrap: anywhere;
		}
		.ring {
			width: 210px;
			aspect-ratio: 1;
			border-radius: 50%;
			display: grid;
			place-items: center;
			background: conic-gradient(${status.color} ${snapshot.remainingPercent}%, color-mix(in srgb, var(--muted) 22%, transparent) 0);
			position: relative;
		}
		.ring::after {
			content: "";
			position: absolute;
			inset: 18px;
			border-radius: 50%;
			background: var(--card);
			border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
		}
		.ringText {
			position: relative;
			z-index: 1;
			text-align: center;
		}
		.percent {
			font-size: 42px;
			font-weight: 700;
			line-height: 1;
		}
		.label {
			margin-top: 8px;
			color: var(--muted);
		}
		.badge {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			border: 1px solid color-mix(in srgb, ${status.color} 55%, var(--border));
			color: ${status.color};
			border-radius: 999px;
			padding: 4px 9px;
			font-size: 12px;
			font-weight: 600;
		}
		.kpis {
			display: grid;
			grid-template-columns: repeat(4, minmax(130px, 1fr));
			gap: 12px;
		}
		.kpi {
			border: 1px solid var(--border);
			border-radius: 6px;
			padding: 12px;
			min-height: 70px;
		}
		.kpiTitle {
			color: var(--muted);
			font-size: 12px;
			margin-bottom: 8px;
		}
		.kpiValue {
			font-size: 17px;
			font-weight: 650;
			overflow-wrap: anywhere;
		}
		.sectionTitle {
			margin: 0 0 12px;
			font-size: 15px;
			font-weight: 650;
		}
		.windows {
			display: grid;
			gap: 10px;
			margin-top: 16px;
		}
		.windowRow {
			display: grid;
			grid-template-columns: 76px 1fr 54px;
			gap: 10px;
			align-items: center;
		}
		.bar {
			height: 10px;
			border-radius: 999px;
			background: color-mix(in srgb, var(--muted) 18%, transparent);
			overflow: hidden;
		}
		.fill {
			height: 100%;
			width: var(--value);
			background: var(--bar-color);
		}
		.history {
			display: grid;
			gap: 8px;
		}
		.historyRow {
			display: grid;
			grid-template-columns: 120px 1fr 72px 84px;
			gap: 10px;
			align-items: center;
			border-top: 1px solid var(--border);
			padding-top: 8px;
		}
		.mono {
			font-family: var(--vscode-editor-font-family);
		}
		.note {
			margin-top: 16px;
			border-left: 3px solid var(--warn);
			padding: 9px 12px;
			background: color-mix(in srgb, var(--warn) 12%, transparent);
			color: var(--fg);
		}
		@media (max-width: 860px) {
			main { padding: 16px; }
			.header, .grid, .kpis, .providerGrid { grid-template-columns: 1fr; }
			.actions { justify-content: flex-start; }
			.historyRow { grid-template-columns: 1fr; }
		}
	</style>
</head>
<body>
	<main>
		<section class="header">
			<div>
				<h1>Usage Guard Dashboard</h1>
				<div class="subtle">Codex と Gemini の使用量を並べて確認できます。公式 usage / quota ページと差がある場合は公式値を優先してください。</div>
			</div>
			<div class="actions">
				<button data-command="refresh">更新</button>
				<button class="secondary" data-command="official">公式ページ</button>
			</div>
		</section>
		<section class="providerGrid">
			${snapshots.map((item) => renderProviderCard(item, item.provider === snapshot.provider)).join('')}
		</section>
		<section class="grid">
			<div class="card meterWrap">
				<div>
					<div class="ring" aria-label="残量 ${snapshot.remainingPercent}%">
						<div class="ringText">
							<div class="percent">${snapshot.remainingPercent}%</div>
							<div class="label">${remainingLabel}</div>
						</div>
					</div>
					<div style="margin-top: 14px; text-align: center;"><span class="badge">${status.label}</span></div>
				</div>
			</div>
			<div class="card">
				<div class="kpis">
					${renderKpi('使用量', `${snapshot.usedPercent}%`)}
					${renderKpi('モデル', escapeHtml(snapshot.model))}
					${renderKpi('プラン', escapeHtml(snapshot.planType ?? snapshot.dailyLimitLabel ?? '未取得'))}
					${renderKpi('次回リセット', resetAt)}
				</div>
				<div class="windows">
					<h2 class="sectionTitle">制限ウィンドウ</h2>
					${windows.map(renderWindow).join('')}
				</div>
				<div class="note">${renderSourceStatus(snapshot)}<br>取得元: <span class="mono">${escapeHtml(snapshot.source ?? 'VS Code 設定')}</span><br>最終更新: ${updatedAt}</div>
			</div>
		</section>
		<section class="card" style="margin-top: 16px;">
			<h2 class="sectionTitle">最近の履歴</h2>
			<div class="history">
				${recentHistory.length > 0 ? recentHistory.map(renderHistoryRow).join('') : '<div class="subtle">履歴はまだありません。</div>'}
			</div>
		</section>
	</main>
	<script>
		const vscode = acquireVsCodeApi();
		document.querySelectorAll('[data-command]').forEach((button) => {
			button.addEventListener('click', () => vscode.postMessage({ command: button.dataset.command }));
		});
		document.querySelectorAll('[data-provider]').forEach((card) => {
			const selectProvider = () => {
				document.querySelectorAll('[data-provider]').forEach((item) => {
					const active = item.dataset.provider === card.dataset.provider;
					item.classList.toggle('active', active);
					item.setAttribute('aria-pressed', String(active));
					const badge = item.querySelector('[data-active-label]');
					if (badge) {
						badge.textContent = active ? '表示中' : '比較';
					}
				});
				vscode.postMessage({ command: 'selectProvider', provider: card.dataset.provider });
			};
			card.addEventListener('click', selectProvider);
			card.addEventListener('dblclick', selectProvider);
		});
	</script>
</body>
</html>`;
}

export function createOrShowDashboardPanel(context: vscode.ExtensionContext, data: DashboardData, existingPanel?: vscode.WebviewPanel): vscode.WebviewPanel {
	if (existingPanel) {
		existingPanel.reveal(vscode.ViewColumn.One);
		existingPanel.webview.html = renderDashboard(data);
		return existingPanel;
	}

	const panel = vscode.window.createWebviewPanel(
		'aiUsageGuard.dashboard',
		'AI Usage Guard',
		vscode.ViewColumn.One,
		{ enableScripts: true }
	);

	panel.webview.html = renderDashboard(data);
	panel.webview.onDidReceiveMessage((message: DashboardMessage) => {
		switch (message.command) {
			case 'refresh':
				void vscode.commands.executeCommand('ai-usage-guard.refreshUsage');
				void vscode.commands.executeCommand('ai-usage-guard.showDashboard');
				break;
			case 'official':
				void vscode.commands.executeCommand('ai-usage-guard.openOfficialUsage');
				break;
			case 'selectProvider':
				if (message.provider === 'codex' || message.provider === 'gemini') {
					void vscode.commands.executeCommand('ai-usage-guard.selectProvider', message.provider);
				}
				break;
		}
	}, undefined, context.subscriptions);

	return panel;
}

function renderKpi(title: string, value: string): string {
	return `<div class="kpi"><div class="kpiTitle">${title}</div><div class="kpiValue">${value}</div></div>`;
}

function renderProviderCard(snapshot: UsageSnapshot, active: boolean): string {
	const status = statusForPercent(snapshot.remainingPercent);
	const providerLabel = snapshot.provider === 'codex' ? 'Codex' : 'Gemini';
	const reset = snapshot.resetAt ? formatDateTime(snapshot.resetAt) : '未取得';
	const activeLabel = active ? '表示中' : '比較';
	return `<button type="button" class="card providerCard${active ? ' active' : ''}" data-provider="${snapshot.provider}" aria-pressed="${active}">
		<div class="miniRing" style="--ring-value: ${snapshot.remainingPercent}%; --ring-color: ${status.color};">
			<div class="miniRingText">${snapshot.remainingPercent}%</div>
		</div>
		<div>
			<div class="providerName">${providerLabel} <span class="badge" data-active-label>${activeLabel}</span></div>
			<div class="providerMeta">
				<div>使用量 ${snapshot.usedPercent}% / ${escapeHtml(snapshot.model)}</div>
				<div>リセット ${reset}</div>
				<div>${sourceStatusLabel(snapshot)} / ${escapeHtml(snapshot.source ?? 'VS Code 設定')}</div>
			</div>
		</div>
	</button>`;
}

function renderSourceStatus(snapshot: UsageSnapshot): string {
	const label = sourceStatusLabel(snapshot);
	const message = snapshot.sourceMessage ?? '取得状態の詳細はありません。';
	return `${label}: ${escapeHtml(message)}`;
}

function sourceStatusLabel(snapshot: UsageSnapshot): string {
	if (snapshot.sourceStatus === 'observed') {
		return '実測';
	}

	if (snapshot.sourceStatus === 'fallback') {
		return 'フォールバック';
	}

	return '設定値';
}

function renderWindow(window: UsageLimitWindow): string {
	const color = statusForPercent(window.remainingPercent).color;
	const reset = window.resetAt ? formatDateTime(window.resetAt) : '未取得';
	const label = window.windowMinutes ? `${window.name} ${formatWindowMinutes(window.windowMinutes)}` : window.name;
	return `<div class="windowRow">
		<div>${escapeHtml(label)}</div>
		<div>
			<div class="bar"><div class="fill" style="--value: ${window.usedPercent}%; --bar-color: ${color};"></div></div>
			<div class="subtle" style="margin-top: 4px;">リセット ${reset}</div>
		</div>
		<div class="mono">${window.usedPercent}%</div>
	</div>`;
}

function renderHistoryRow(record: ProjectUsageRecord): string {
	const status = statusForPercent(record.remainingPercent);
	return `<div class="historyRow">
		<div class="subtle">${formatDateTime(record.checkedAt)}</div>
		<div>${escapeHtml(record.workspaceName)} <span class="subtle">/ ${escapeHtml(record.action)}</span></div>
		<div>${escapeHtml(record.provider)}</div>
		<div style="color: ${status.color}; font-weight: 650;">${record.remainingPercent}%</div>
	</div>`;
}

function statusForPercent(remainingPercent: number): { label: string; color: string } {
	if (remainingPercent <= 5) {
		return { label: 'Critical', color: 'var(--danger)' };
	}

	if (remainingPercent <= 20) {
		return { label: 'Warning', color: 'var(--warn)' };
	}

	return { label: 'Healthy', color: 'var(--good)' };
}

function formatDateTime(value: string): string {
	return new Date(value).toLocaleString('ja-JP');
}

function formatWindowMinutes(minutes: number): string {
	if (minutes < 60) {
		return `${minutes}分`;
	}

	const hours = minutes / 60;
	return Number.isInteger(hours) ? `${hours}時間` : `${minutes}分`;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}
