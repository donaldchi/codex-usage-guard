import * as https from 'https';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { exec, execFile } from 'child_process';
import { promisify } from 'util';
import { clampPercent } from './percent';
import { UsageLimitWindow } from './types';

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);
const monitoringBaseUrl = 'https://monitoring.googleapis.com/v3';

export interface GeminiCloudMonitoringOptions {
	projectId: string;
	gcloudCommand?: string;
	metricBases: string[];
	windowMinutes: number;
	model?: string;
}

export interface GeminiCloudMonitoringUsage {
	remainingPercent: number;
	usedPercent: number;
	model?: string;
	checkedAt: string;
	sourcePath: string;
	limitLabel: string;
	windows: UsageLimitWindow[];
	planType?: string;
}

export interface GeminiCloudMonitoringResult {
	usage?: GeminiCloudMonitoringUsage;
	error?: string;
}

interface TimeSeriesResponse {
	timeSeries?: TimeSeries[];
}

interface TimeSeries {
	metric?: {
		type?: string;
		labels?: Record<string, string>;
	};
	points?: Array<{
		value?: {
			int64Value?: string;
			doubleValue?: number;
		};
	}>;
}

export async function readGeminiCloudMonitoringUsage(options: GeminiCloudMonitoringOptions): Promise<GeminiCloudMonitoringUsage | undefined> {
	const result = await readGeminiCloudMonitoringUsageResult(options);
	return result.usage;
}

export async function readGeminiCloudMonitoringUsageResult(options: GeminiCloudMonitoringOptions): Promise<GeminiCloudMonitoringResult> {
	if (options.projectId.trim().length === 0 || options.metricBases.length === 0) {
		return { error: 'Google Cloud Project ID または Monitoring metric 設定が未設定です。' };
	}

	let token: string;
	try {
		token = await getAccessToken(options.gcloudCommand);
	} catch {
		return { error: 'gcloud のアクセストークン取得に失敗しました。gcloudCommand、gcloud auth login、PATH を確認してください。' };
	}

	const end = new Date();
	const start = new Date(end.getTime() - options.windowMinutes * 60 * 1000);
	const windows: UsageLimitWindow[] = [];

	for (const metricBase of options.metricBases.map((value) => value.trim()).filter(Boolean)) {
		let usageSeries: TimeSeriesResponse;
		let limitSeries: TimeSeriesResponse;
		try {
			usageSeries = await listTimeSeries(options.projectId, token, metricType(metricBase, 'usage'), start, end);
			limitSeries = await listTimeSeries(options.projectId, token, metricType(metricBase, 'limit'), start, end);
		} catch {
			return { error: `Cloud Monitoring API の取得に失敗しました。Project ID、Monitoring API、IAM 権限、metric ${metricBase} を確認してください。` };
		}
		const usage = sumTimeSeriesValues(filterByModel(usageSeries.timeSeries ?? [], options.model));
		const limit = maxTimeSeriesValue(filterByModel(limitSeries.timeSeries ?? [], options.model));

		if (limit <= 0) {
			continue;
		}

		const usedPercent = clampPercent((usage / limit) * 100);
		windows.push({
			name: metricLabel(metricBase),
			usedPercent,
			remainingPercent: 100 - usedPercent,
			windowMinutes: options.windowMinutes
		});
	}

	if (windows.length === 0) {
		return { error: 'Cloud Monitoring に Gemini quota usage/limit の時系列データがありません。対象 Project の API key で Gemini API を実行し、数分待ってから再取得してください。' };
	}

	const usedPercent = clampPercent(Math.max(...windows.map((window) => window.usedPercent)));
	return {
		usage: {
			remainingPercent: 100 - usedPercent,
			usedPercent,
			model: options.model,
			checkedAt: end.toISOString(),
			sourcePath: `Cloud Monitoring: ${options.projectId}`,
			limitLabel: 'Gemini Cloud Monitoring',
			windows,
			planType: 'cloud-monitoring'
		}
	};
}

async function getAccessToken(gcloudCommand?: string): Promise<string> {
	const commands = candidateGcloudCommands(gcloudCommand);
	let lastError: unknown;

	for (const command of commands) {
		try {
			const { stdout } = await runGcloud(command, ['auth', 'print-access-token']);
			return stdout.trim();
		} catch (error) {
			lastError = error;
		}
	}

	throw lastError instanceof Error ? lastError : new Error('gcloud command failed');
}

async function runGcloud(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
	if (command.toLowerCase().endsWith('.cmd') || command.toLowerCase().endsWith('.bat')) {
		return execAsync(`"${command}" ${args.map(quoteShellArg).join(' ')}`, { timeout: 15000 });
	}

	return execFileAsync(command, args, { timeout: 15000 });
}

function quoteShellArg(value: string): string {
	return /^[a-zA-Z0-9_.:/=-]+$/.test(value) ? value : `"${value.replace(/"/g, '\\"')}"`;
}

function candidateGcloudCommands(configured?: string): string[] {
	const commands = [
		configured?.trim(),
		'gcloud',
		path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Cloud SDK', 'google-cloud-sdk', 'bin', 'gcloud.cmd'),
		path.join('C:', 'Program Files (x86)', 'Google', 'Cloud SDK', 'google-cloud-sdk', 'bin', 'gcloud.cmd'),
		path.join('C:', 'Program Files', 'Google', 'Cloud SDK', 'google-cloud-sdk', 'bin', 'gcloud.cmd')
	].filter((command): command is string => Boolean(command));

	return [...new Set(commands)].filter((command) => command === 'gcloud' || fs.existsSync(command));
}

async function listTimeSeries(projectId: string, token: string, type: string, start: Date, end: Date): Promise<TimeSeriesResponse> {
	const query = new URLSearchParams({
		filter: `metric.type = "${type}"`,
		'interval.startTime': start.toISOString(),
		'interval.endTime': end.toISOString(),
		view: 'FULL',
		pageSize: '100000'
	});
	const url = `${monitoringBaseUrl}/projects/${encodeURIComponent(projectId)}/timeSeries?${query.toString()}`;

	return requestJson(url, token);
}

function requestJson(url: string, token: string): Promise<TimeSeriesResponse> {
	return new Promise((resolve, reject) => {
		const request = https.get(url, {
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: 'application/json'
			}
		}, (response) => {
			const chunks: Buffer[] = [];
			response.on('data', (chunk: Buffer) => chunks.push(chunk));
			response.on('end', () => {
				const body = Buffer.concat(chunks).toString('utf8');
				if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) {
					reject(new Error(`Cloud Monitoring request failed: ${response.statusCode} ${body}`));
					return;
				}

				resolve(JSON.parse(body) as TimeSeriesResponse);
			});
		});

		request.setTimeout(20000, () => {
			request.destroy(new Error('Cloud Monitoring request timed out'));
		});
		request.on('error', reject);
	});
}

function metricType(metricBase: string, suffix: 'usage' | 'limit'): string {
	return `generativelanguage.googleapis.com/quota/${metricBase}/${suffix}`;
}

function filterByModel(series: TimeSeries[], model?: string): TimeSeries[] {
	if (!model || model.trim().length === 0) {
		return series;
	}

	const normalizedModel = model.toLowerCase();
	const matched = series.filter((item) => item.metric?.labels?.model?.toLowerCase() === normalizedModel);
	return matched.length > 0 ? matched : series;
}

function sumTimeSeriesValues(series: TimeSeries[]): number {
	return series.reduce((total, item) => total + (item.points ?? []).reduce((sum, point) => sum + typedValueToNumber(point.value), 0), 0);
}

function maxTimeSeriesValue(series: TimeSeries[]): number {
	return Math.max(0, ...series.flatMap((item) => item.points ?? []).map((point) => typedValueToNumber(point.value)));
}

function typedValueToNumber(value?: { int64Value?: string; doubleValue?: number }): number {
	if (!value) {
		return 0;
	}

	if (typeof value.doubleValue === 'number') {
		return value.doubleValue;
	}

	if (typeof value.int64Value === 'string') {
		const parsed = Number(value.int64Value);
		return Number.isFinite(parsed) ? parsed : 0;
	}

	return 0;
}

function metricLabel(metricBase: string): string {
	return metricBase
		.replace(/^generate_content_/, '')
		.replace(/_/g, ' ')
		.toUpperCase();
}
