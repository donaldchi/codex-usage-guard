import * as vscode from 'vscode';
import { clampPercent } from './percent';
import { UsageProviderKind } from './types';

const namespace = 'aiUsageGuard';

export interface ExtensionConfig {
	provider: UsageProviderKind;
	codexUseLocalSessionLogs: boolean;
	codexSessionsPath: string;
	codexCommand: string;
	codexRefreshAfterRunSeconds: number;
	codexRemainingPercent: number;
	geminiUseCloudMonitoring: boolean;
	geminiGoogleCloudProject: string;
	geminiGcloudCommand: string;
	geminiCloudMonitoringMetricBases: string[];
	geminiCloudMonitoringWindowMinutes: number;
	geminiCloudMonitoringModel: string;
	geminiUsageJsonPath: string;
	geminiRemainingPercent: number;
	refreshIntervalSeconds: number;
	alertThresholdPercent: number;
	blockThresholdPercent: number;
	currentCodexModel: string;
	currentGeminiModel: string;
}

export function getConfig(): ExtensionConfig {
	const config = vscode.workspace.getConfiguration(namespace);

	return {
		provider: config.get<UsageProviderKind>('provider', 'codex'),
		codexUseLocalSessionLogs: config.get<boolean>('codex.useLocalSessionLogs', true),
		codexSessionsPath: config.get<string>('codex.sessionsPath', ''),
		codexCommand: config.get<string>('codex.command', 'codex'),
		codexRefreshAfterRunSeconds: Math.max(0, config.get<number>('codex.refreshAfterRunSeconds', 10)),
		codexRemainingPercent: clampPercent(config.get<number>('codex.remainingPercent', 100)),
		geminiUseCloudMonitoring: config.get<boolean>('gemini.useCloudMonitoring', false),
		geminiGoogleCloudProject: config.get<string>('gemini.googleCloudProject', ''),
		geminiGcloudCommand: config.get<string>('gemini.gcloudCommand', ''),
		geminiCloudMonitoringMetricBases: config.get<string[]>('gemini.cloudMonitoringMetricBases', [
			'generate_content_free_tier_requests',
			'generate_requests_per_model'
		]),
		geminiCloudMonitoringWindowMinutes: Math.max(1, config.get<number>('gemini.cloudMonitoringWindowMinutes', 1440)),
		geminiCloudMonitoringModel: config.get<string>('gemini.cloudMonitoringModel', ''),
		geminiUsageJsonPath: config.get<string>('gemini.usageJsonPath', ''),
		geminiRemainingPercent: clampPercent(config.get<number>('gemini.remainingPercent', 100)),
		refreshIntervalSeconds: Math.max(15, config.get<number>('refreshIntervalSeconds', 60)),
		alertThresholdPercent: clampPercent(config.get<number>('alertThresholdPercent', 20)),
		blockThresholdPercent: clampPercent(config.get<number>('blockThresholdPercent', 5)),
		currentCodexModel: config.get<string>('codex.currentModel', 'gpt-5.3-codex'),
		currentGeminiModel: config.get<string>('gemini.currentModel', 'gemini-2.5-pro')
	};
}

export { clampPercent };
