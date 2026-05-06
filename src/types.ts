export type UsageProviderKind = 'codex' | 'gemini';

export interface UsageSnapshot {
	provider: UsageProviderKind;
	remainingPercent: number;
	usedPercent: number;
	model: string;
	checkedAt: string;
	dailyLimitLabel?: string;
	source?: string;
	sourceStatus?: 'observed' | 'configured' | 'fallback';
	sourceMessage?: string;
	resetAt?: string;
	windows?: UsageLimitWindow[];
	planType?: string;
}

export interface UsageLimitWindow {
	name: string;
	usedPercent: number;
	remainingPercent: number;
	windowMinutes?: number;
	resetAt?: string;
}

export interface UsageProvider {
	readonly kind: UsageProviderKind;
	getUsage(): Promise<UsageSnapshot>;
}

export interface ProjectUsageRecord extends UsageSnapshot {
	workspaceName: string;
	workspacePath: string;
	action: string;
}
