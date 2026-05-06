import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { clampPercent } from './percent';
import { UsageLimitWindow } from './types';

export interface GeminiUsageData {
	remainingPercent: number;
	usedPercent: number;
	model?: string;
	checkedAt?: string;
	resetAt?: string;
	sourcePath?: string;
	limitLabel?: string;
	windows?: UsageLimitWindow[];
	planType?: string;
}

interface GeminiUsageJson {
	remainingPercent?: number;
	usedPercent?: number;
	model?: string;
	planType?: string;
	checkedAt?: string;
	resetAt?: string;
	label?: string;
	requestsUsed?: number;
	requestsLimit?: number;
	limits?: GeminiLimitJson[];
}

interface GeminiLimitJson {
	name?: string;
	used?: number;
	limit?: number;
	usedPercent?: number;
	windowMinutes?: number;
	resetAt?: string;
}

export async function readGeminiUsageJson(usageJsonPath: string): Promise<GeminiUsageData | undefined> {
	if (usageJsonPath.trim().length === 0) {
		return undefined;
	}

	const resolvedPath = expandHome(usageJsonPath);
	try {
		const content = await fs.readFile(resolvedPath, 'utf8');
		return parseGeminiUsageJson(content, resolvedPath);
	} catch {
		return undefined;
	}
}

export function parseGeminiUsageJson(content: string, sourcePath?: string): GeminiUsageData | undefined {
	const parsed = JSON.parse(content) as GeminiUsageJson;
	const windows = buildWindows(parsed);
	const usedPercent = resolveUsedPercent(parsed, windows);

	if (usedPercent === undefined) {
		return undefined;
	}

	return {
		remainingPercent: 100 - usedPercent,
		usedPercent,
		model: parsed.model,
		checkedAt: parsed.checkedAt,
		resetAt: parsed.resetAt ?? nextResetFromWindows(windows),
		sourcePath,
		limitLabel: parsed.label ?? 'Gemini JSON',
		windows,
		planType: parsed.planType
	};
}

function resolveUsedPercent(parsed: GeminiUsageJson, windows: UsageLimitWindow[]): number | undefined {
	if (typeof parsed.usedPercent === 'number') {
		return clampPercent(parsed.usedPercent);
	}

	if (typeof parsed.remainingPercent === 'number') {
		return 100 - clampPercent(parsed.remainingPercent);
	}

	if (typeof parsed.requestsUsed === 'number' && typeof parsed.requestsLimit === 'number' && parsed.requestsLimit > 0) {
		return clampPercent((parsed.requestsUsed / parsed.requestsLimit) * 100);
	}

	if (windows.length > 0) {
		return clampPercent(Math.max(...windows.map((window) => window.usedPercent)));
	}

	return undefined;
}

function buildWindows(parsed: GeminiUsageJson): UsageLimitWindow[] {
	const windows = parsed.limits?.map((limit, index) => buildWindow(limit, index)).filter((window): window is UsageLimitWindow => Boolean(window)) ?? [];

	if (windows.length > 0) {
		return windows;
	}

	if (typeof parsed.requestsUsed === 'number' && typeof parsed.requestsLimit === 'number' && parsed.requestsLimit > 0) {
		const usedPercent = clampPercent((parsed.requestsUsed / parsed.requestsLimit) * 100);
		return [{
			name: 'RPD',
			usedPercent,
			remainingPercent: 100 - usedPercent,
			windowMinutes: 1440,
			resetAt: parsed.resetAt
		}];
	}

	return [];
}

function buildWindow(limit: GeminiLimitJson, index: number): UsageLimitWindow | undefined {
	const usedPercent = typeof limit.usedPercent === 'number'
		? clampPercent(limit.usedPercent)
		: usedPercentFromCount(limit.used, limit.limit);

	if (usedPercent === undefined) {
		return undefined;
	}

	return {
		name: limit.name ?? `Limit ${index + 1}`,
		usedPercent,
		remainingPercent: 100 - usedPercent,
		windowMinutes: limit.windowMinutes,
		resetAt: limit.resetAt
	};
}

function usedPercentFromCount(used?: number, limit?: number): number | undefined {
	if (typeof used !== 'number' || typeof limit !== 'number' || limit <= 0) {
		return undefined;
	}

	return clampPercent((used / limit) * 100);
}

function nextResetFromWindows(windows: UsageLimitWindow[]): string | undefined {
	return windows
		.map((window) => window.resetAt)
		.filter((value): value is string => Boolean(value))
		.sort()[0];
}

function expandHome(value: string): string {
	if (value === '~') {
		return os.homedir();
	}

	if (value.startsWith(`~${path.sep}`) || value.startsWith('~/')) {
		return path.join(os.homedir(), value.slice(2));
	}

	return value;
}
