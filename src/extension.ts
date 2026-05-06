import * as vscode from 'vscode';

let statusBarItem: vscode.StatusBarItem;

export function activate(context: vscode.ExtensionContext) {
  statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100
  );

  statusBarItem.text = '$(shield) Codex 残量: 確認中...';
  statusBarItem.tooltip = 'Codex Usage Guard';
  statusBarItem.command = 'codex-usage-guard.refresh';
  statusBarItem.show();

  const refreshCommand = vscode.commands.registerCommand(
    'codex-usage-guard.refresh',
    async () => {
      await refreshUsage();
    }
  );

  context.subscriptions.push(statusBarItem, refreshCommand);

  refreshUsage();
}

async function refreshUsage() {
  const usage = {
    fiveHourRemainingPercent: 72,
    weeklyRemainingPercent: 41,
    fiveHourResetAt: '17:00',
    weeklyResetAt: '日曜 09:00',
  };

  statusBarItem.text =
    `$(shield) Codex 5h:${usage.fiveHourRemainingPercent}% / 週:${usage.weeklyRemainingPercent}%`;

  statusBarItem.tooltip =
    `Codex Usage Guard\n` +
    `5時間枠 残り: ${usage.fiveHourRemainingPercent}%\n` +
    `週次枠 残り: ${usage.weeklyRemainingPercent}%\n` +
    `5時間枠リセット: ${usage.fiveHourResetAt}\n` +
    `週次リセット: ${usage.weeklyResetAt}`;
}

export function deactivate() {}