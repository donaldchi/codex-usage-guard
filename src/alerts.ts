import { ExtensionConfig } from './config';
import { UsageSnapshot } from './types';

export type UsageAlertLevel = 'ok' | 'warning' | 'blocked';

export interface UsageAlert {
	level: UsageAlertLevel;
	message: string;
}

export function evaluateUsageAlert(snapshot: UsageSnapshot, config: Pick<ExtensionConfig, 'alertThresholdPercent' | 'blockThresholdPercent'>): UsageAlert {
	const name = snapshot.provider === 'codex' ? 'Codex' : 'Gemini';

	if (snapshot.remainingPercent <= config.blockThresholdPercent) {
		return {
			level: 'blocked',
			message: `${name} 残量が ${snapshot.remainingPercent}% です。実行前にモデル切替または上限回復を確認してください。`
		};
	}

	if (snapshot.remainingPercent <= config.alertThresholdPercent) {
		return {
			level: 'warning',
			message: `${name} 残量が少なくなっています: ${snapshot.remainingPercent}%`
		};
	}

	return {
		level: 'ok',
		message: `${name} 残量は十分です: ${snapshot.remainingPercent}%`
	};
}
