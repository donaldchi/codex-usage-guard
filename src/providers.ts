import { ExtensionConfig } from './config';
import { readGeminiCloudMonitoringUsageResult } from './cloudMonitoringGemini';
import { readLatestCodexUsage } from './codexSessionLog';
import { readGeminiUsageJson } from './geminiUsage';
import { UsageProvider, UsageSnapshot } from './types';

export class CodexUsageProvider implements UsageProvider {
	public readonly kind = 'codex' as const;

	public constructor(private readonly config: ExtensionConfig) {}

	public async getUsage(): Promise<UsageSnapshot> {
		if (this.config.codexUseLocalSessionLogs) {
			const localUsage = await readLatestCodexUsage(this.config.codexSessionsPath);
			if (localUsage) {
				return buildSnapshot({
					provider: this.kind,
					remainingPercent: localUsage.remainingPercent,
					model: localUsage.model ?? this.config.currentCodexModel,
					dailyLimitLabel: localUsage.limitLabel,
					source: localUsage.sourcePath,
					sourceStatus: 'observed',
					sourceMessage: 'Codex ローカルセッションログから取得しています。',
					resetAt: localUsage.resetAt,
					windows: localUsage.windows,
					planType: localUsage.planType
				});
			}
		}

		return buildSnapshot({
			provider: this.kind,
			remainingPercent: this.config.codexRemainingPercent,
			model: this.config.currentCodexModel,
			dailyLimitLabel: 'Codex 設定値',
			source: 'VS Code 設定',
			sourceStatus: 'configured',
			sourceMessage: 'Codex ローカルログを取得できないため、VS Code 設定値を表示しています。'
		});
	}
}

export class GeminiUsageProvider implements UsageProvider {
	public readonly kind = 'gemini' as const;

	public constructor(private readonly config: ExtensionConfig) {}

	public async getUsage(): Promise<UsageSnapshot> {
		let cloudMonitoringError: string | undefined;
		if (this.config.geminiUseCloudMonitoring) {
			const cloudResult = await readGeminiCloudMonitoringSafely(this.config);
			const cloudUsage = cloudResult.usage;
			cloudMonitoringError = cloudResult.error;
			if (cloudUsage) {
				return buildSnapshot({
					provider: this.kind,
					remainingPercent: cloudUsage.remainingPercent,
					model: cloudUsage.model ?? this.config.currentGeminiModel,
					dailyLimitLabel: cloudUsage.limitLabel,
					source: cloudUsage.sourcePath,
					sourceStatus: 'observed',
					sourceMessage: 'Google Cloud Monitoring の Gemini quota metric から取得しています。',
					resetAt: undefined,
					windows: cloudUsage.windows,
					planType: cloudUsage.planType
				});
			}
		}

		const geminiUsage = await readGeminiUsageJson(this.config.geminiUsageJsonPath);
		if (geminiUsage) {
			return buildSnapshot({
				provider: this.kind,
				remainingPercent: geminiUsage.remainingPercent,
				model: geminiUsage.model ?? this.config.currentGeminiModel,
				dailyLimitLabel: geminiUsage.limitLabel,
				source: geminiUsage.sourcePath,
				sourceStatus: 'observed',
				sourceMessage: 'Gemini 使用量 JSON から取得しています。',
				resetAt: geminiUsage.resetAt,
				windows: geminiUsage.windows,
				planType: geminiUsage.planType
			});
		}

		return buildSnapshot({
			provider: this.kind,
			remainingPercent: this.config.geminiRemainingPercent,
			model: this.config.currentGeminiModel,
			dailyLimitLabel: 'Gemini 設定値',
			source: 'VS Code 設定',
			sourceStatus: this.config.geminiUseCloudMonitoring || this.config.geminiUsageJsonPath.trim().length > 0 ? 'fallback' : 'configured',
			sourceMessage: fallbackGeminiMessage(this.config, cloudMonitoringError)
		});
	}
}

export function createUsageProvider(config: ExtensionConfig): UsageProvider {
	if (config.provider === 'gemini') {
		return new GeminiUsageProvider(config);
	}

	return new CodexUsageProvider(config);
}

export async function getAllUsageSnapshots(config: ExtensionConfig): Promise<UsageSnapshot[]> {
	const providers: UsageProvider[] = [
		new CodexUsageProvider(config),
		new GeminiUsageProvider(config)
	];

	return Promise.all(providers.map((provider) => provider.getUsage()));
}

function buildSnapshot(input: Pick<UsageSnapshot, 'provider' | 'remainingPercent' | 'model' | 'dailyLimitLabel' | 'source' | 'sourceStatus' | 'sourceMessage' | 'resetAt' | 'windows' | 'planType'>): UsageSnapshot {
	const remainingPercent = input.remainingPercent;

	return {
		...input,
		remainingPercent,
		usedPercent: 100 - remainingPercent,
		checkedAt: new Date().toISOString()
	};
}

async function readGeminiCloudMonitoringSafely(config: ExtensionConfig) {
	try {
		return await readGeminiCloudMonitoringUsageResult({
			projectId: config.geminiGoogleCloudProject,
			gcloudCommand: config.geminiGcloudCommand,
			metricBases: config.geminiCloudMonitoringMetricBases,
			windowMinutes: config.geminiCloudMonitoringWindowMinutes,
			model: config.geminiCloudMonitoringModel || config.currentGeminiModel
		});
	} catch (error) {
		return { error: error instanceof Error ? error.message : 'Cloud Monitoring 取得で不明なエラーが発生しました。' };
	}
}

function fallbackGeminiMessage(config: ExtensionConfig, cloudMonitoringError?: string): string {
	if (config.geminiUseCloudMonitoring) {
		return `Cloud Monitoring から Gemini 使用量を取得できないため、VS Code 設定値にフォールバックしています。${cloudMonitoringError ?? 'gcloud 認証、Project ID、Monitoring API、quota metric を確認してください。'}`;
	}

	if (config.geminiUsageJsonPath.trim().length > 0) {
		return 'Gemini 使用量 JSON を読み取れないため、VS Code 設定値にフォールバックしています。';
	}

	return 'Gemini 使用量 JSON / Cloud Monitoring が未設定のため、VS Code 設定値を表示しています。';
}
