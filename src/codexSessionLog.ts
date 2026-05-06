import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { clampPercent } from './percent';
import { UsageLimitWindow } from './types';

export interface CodexRateLimitUsage {
	remainingPercent: number;
	usedPercent: number;
	model?: string;
	checkedAt: string;
	resetAt?: string;
	sourcePath?: string;
	limitLabel?: string;
	windows?: UsageLimitWindow[];
	planType?: string;
}

interface SessionLine {
	timestamp?: string;
	payload?: {
		type?: string;
		codex_error_info?: string;
		rate_limits?: RateLimits;
	};
	rate_limits?: RateLimits;
}

interface RateLimits {
	limit_id?: string;
	limit_name?: string | null;
	primary?: RateLimitWindow | null;
	secondary?: RateLimitWindow | null;
	credits?: {
		has_credits?: boolean;
		unlimited?: boolean;
		balance?: string;
	} | null;
	plan_type?: string;
}

interface RateLimitWindow {
	used_percent?: number;
	window_minutes?: number;
	resets_at?: number;
}

export async function readLatestCodexUsage(sessionsPath?: string): Promise<CodexRateLimitUsage | undefined> {
	const root = sessionsPath && sessionsPath.trim().length > 0
		? expandHome(sessionsPath)
		: path.join(os.homedir(), '.codex', 'sessions');
	const files = await listJsonlFiles(root);

	for (const file of files.slice(0, 20)) {
		const content = await fs.readFile(file, 'utf8');
		const usage = parseCodexSessionText(content, file);
		if (usage) {
			return usage;
		}
	}

	return undefined;
}

export function parseCodexSessionText(content: string, sourcePath?: string): CodexRateLimitUsage | undefined {
	const lines = content.split(/\r?\n/).filter(Boolean);
	let latestModel: string | undefined;

	for (let index = lines.length - 1; index >= 0; index -= 1) {
		const line = parseLine(lines[index]);
		if (!line) {
			continue;
		}

		const possibleModel = readModel(lines[index]);
		if (!latestModel && possibleModel) {
			latestModel = possibleModel;
		}

		if (line.payload?.codex_error_info === 'usage_limit_exceeded') {
			return {
				remainingPercent: 0,
				usedPercent: 100,
				model: latestModel,
				checkedAt: line.timestamp ?? new Date().toISOString(),
				sourcePath,
				limitLabel: 'Codex ローカルログ'
			};
		}

		const rateLimits = getRateLimits(line);
		if (!rateLimits) {
			continue;
		}

		const usage = usageFromRateLimits(rateLimits);
		if (usage) {
			return {
				...usage,
				model: latestModel,
				checkedAt: line.timestamp ?? new Date().toISOString(),
				sourcePath,
				limitLabel: buildLimitLabel(rateLimits),
				planType: rateLimits.plan_type
			};
		}
	}

	return undefined;
}

async function listJsonlFiles(root: string): Promise<string[]> {
	const entries = await fs.readdir(root, { recursive: true, withFileTypes: true });
	const files: Array<{ filePath: string; mtimeMs: number }> = [];

	for (const entry of entries) {
		if (!entry.isFile() || !entry.name.endsWith('.jsonl')) {
			continue;
		}

		const parentPath = 'parentPath' in entry ? entry.parentPath : root;
		const filePath = path.join(parentPath, entry.name);
		const stat = await fs.stat(filePath);
		files.push({ filePath, mtimeMs: stat.mtimeMs });
	}

	return files.sort((left, right) => right.mtimeMs - left.mtimeMs).map((file) => file.filePath);
}

function usageFromRateLimits(rateLimits: RateLimits): Omit<CodexRateLimitUsage, 'checkedAt' | 'sourcePath' | 'model' | 'limitLabel'> | undefined {
	if (rateLimits.credits?.unlimited) {
		return {
			remainingPercent: 100,
			usedPercent: 0
		};
	}

	if (rateLimits.credits && rateLimits.credits.has_credits === false && rateLimits.credits.balance === '0') {
		return {
			remainingPercent: 0,
			usedPercent: 100
		};
	}

	const windows = [rateLimits.primary, rateLimits.secondary].filter((window): window is RateLimitWindow => Boolean(window));
	if (windows.length === 0) {
		return undefined;
	}

	const usedPercent = clampPercent(Math.max(...windows.map((window) => window.used_percent ?? 0)));
	const detailWindows = [
		buildUsageLimitWindow('短期', rateLimits.primary),
		buildUsageLimitWindow('長期', rateLimits.secondary)
	].filter((window): window is UsageLimitWindow => Boolean(window));
	const nextReset = windows
		.map((window) => window.resets_at)
		.filter((value): value is number => typeof value === 'number')
		.sort((left, right) => left - right)[0];

	return {
		remainingPercent: 100 - usedPercent,
		usedPercent,
		resetAt: nextReset ? new Date(nextReset * 1000).toISOString() : undefined,
		windows: detailWindows
	};
}

function getRateLimits(line: SessionLine): RateLimits | undefined {
	return line.rate_limits ?? line.payload?.rate_limits;
}

function parseLine(line: string): SessionLine | undefined {
	try {
		return JSON.parse(line) as SessionLine;
	} catch {
		return undefined;
	}
}

function readModel(line: string): string | undefined {
	try {
		const parsed = JSON.parse(line) as { payload?: { model?: string } };
		return parsed.payload?.model;
	} catch {
		return undefined;
	}
}

function buildLimitLabel(rateLimits: RateLimits): string {
	const plan = rateLimits.plan_type ? ` / ${rateLimits.plan_type}` : '';
	const id = rateLimits.limit_id ?? rateLimits.limit_name ?? 'Codex';
	return `${id}${plan}`;
}

function buildUsageLimitWindow(name: string, window?: RateLimitWindow | null): UsageLimitWindow | undefined {
	if (!window) {
		return undefined;
	}

	const usedPercent = clampPercent(window.used_percent ?? 0);
	return {
		name,
		usedPercent,
		remainingPercent: 100 - usedPercent,
		windowMinutes: window.window_minutes,
		resetAt: window.resets_at ? new Date(window.resets_at * 1000).toISOString() : undefined
	};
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
