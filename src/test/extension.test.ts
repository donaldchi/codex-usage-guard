import * as assert from 'assert';

import * as vscode from 'vscode';
import { evaluateUsageAlert } from '../alerts';
import { readGeminiCloudMonitoringUsage } from '../cloudMonitoringGemini';
import { buildCodexTerminalCommand, quoteForPowerShell } from '../codexCommand';
import { parseCodexSessionText } from '../codexSessionLog';
import { clampPercent } from '../config';
import { renderDashboard } from '../dashboard';
import { parseGeminiUsageJson, readGeminiUsageJson } from '../geminiUsage';
import { groupHistoryByWorkspace } from '../historyTree';
import { suggestModel } from '../modelSuggestion';
import { UsageSnapshot } from '../types';

suite('Extension Test Suite', () => {
	vscode.window.showInformationMessage('Start all tests.');

	test('clamps percentage config values', () => {
		assert.strictEqual(clampPercent(120), 100);
		assert.strictEqual(clampPercent(-1), 0);
		assert.strictEqual(clampPercent(24.4), 24);
	});

	test('evaluates blocked usage before warning usage', () => {
		const snapshot = createSnapshot(5);
		const alert = evaluateUsageAlert(snapshot, {
			alertThresholdPercent: 20,
			blockThresholdPercent: 5
		});

		assert.strictEqual(alert.level, 'blocked');
	});

	test('suggests Codex model switch in Japanese', () => {
		const suggestion = suggestModel(createSnapshot(10));

		assert.match(suggestion.title, /切替/);
	});

	test('parses Codex rate limits from local session logs', () => {
		const usage = parseCodexSessionText([
			JSON.stringify({
				timestamp: '2026-05-06T01:00:00.000Z',
				type: 'turn_context',
				payload: { model: 'gpt-5.5' }
			}),
			JSON.stringify({
				timestamp: '2026-05-06T01:01:00.000Z',
				type: 'event_msg',
				payload: { type: 'token_count' },
				rate_limits: {
					limit_id: 'codex',
					primary: { used_percent: 30, resets_at: 1778036400 },
					secondary: { used_percent: 10, resets_at: 1778641200 },
					plan_type: 'plus'
				}
			})
		].join('\n'), 'sample.jsonl');

		assert.strictEqual(usage?.remainingPercent, 70);
		assert.strictEqual(usage?.usedPercent, 30);
		assert.strictEqual(usage?.sourcePath, 'sample.jsonl');
	});

	test('treats usage limit errors as zero remaining', () => {
		const usage = parseCodexSessionText(JSON.stringify({
			timestamp: '2026-05-06T01:01:00.000Z',
			type: 'event_msg',
			payload: {
				type: 'error',
				codex_error_info: 'usage_limit_exceeded'
			}
		}));

		assert.strictEqual(usage?.remainingPercent, 0);
		assert.strictEqual(usage?.usedPercent, 100);
	});

	test('parses nested Codex rate limits from newer local session logs', () => {
		const usage = parseCodexSessionText(JSON.stringify({
			timestamp: '2026-05-06T02:39:00.539Z',
			type: 'event_msg',
			payload: {
				type: 'token_count',
				info: null,
				rate_limits: {
					limit_id: 'codex',
					primary: { used_percent: 12, resets_at: 1778047927 },
					secondary: { used_percent: 28, resets_at: 1778351355 },
					plan_type: 'plus'
				}
			}
		}));

		assert.strictEqual(usage?.remainingPercent, 72);
		assert.strictEqual(usage?.usedPercent, 28);
	});

	test('builds a quoted Codex terminal command', () => {
		assert.strictEqual(quoteForPowerShell("don't run"), "'don''t run'");
		assert.strictEqual(buildCodexTerminalCommand('codex', 'この変更をレビューして'), "codex 'この変更をレビューして'");
		assert.strictEqual(buildCodexTerminalCommand('  ', 'hello'), "codex 'hello'");
	});

	test('groups history records by workspace', () => {
		const groups = groupHistoryByWorkspace([
			{ ...createSnapshot(80), action: '手動更新', workspaceName: 'app', workspacePath: 'C:\\work\\app' },
			{ ...createSnapshot(70), action: 'Codex 実行', workspaceName: 'app', workspacePath: 'C:\\work\\app' },
			{ ...createSnapshot(90), action: '手動更新', workspaceName: 'lib', workspacePath: 'C:\\work\\lib' }
		]);

		assert.strictEqual(groups.length, 2);
		assert.strictEqual(groups[0].workspaceName, 'app');
		assert.strictEqual(groups[0].records.length, 2);
		assert.strictEqual(groups[1].workspaceName, 'lib');
	});

	test('renders usage dashboard html with key values', () => {
		const snapshot: UsageSnapshot = {
			...createSnapshot(72),
			windows: [
				{ name: '短期', usedPercent: 12, remainingPercent: 88, windowMinutes: 300 },
				{ name: '長期', usedPercent: 28, remainingPercent: 72, windowMinutes: 10080 }
			],
			planType: 'plus',
			source: 'sample.jsonl'
		};
		const html = renderDashboard({
			snapshot,
			snapshots: [
				snapshot,
				{ ...snapshot, provider: 'gemini', remainingPercent: 60, usedPercent: 40, model: 'gemini-2.5-pro' }
			],
			history: [{ ...snapshot, workspaceName: 'app', workspacePath: 'C:\\work\\app', action: '手動更新' }],
			officialUsageUrls: {
				codex: 'https://chatgpt.com/codex/settings/usage',
				gemini: 'https://ai.google.dev/gemini-api/docs/rate-limits'
			}
		});

		assert.match(html, /Usage Guard Dashboard/);
		assert.match(html, /Codex/);
		assert.match(html, /Gemini/);
		assert.match(html, /<button type="button" class="card providerCard/);
		assert.match(html, /card\.addEventListener\('dblclick', selectProvider\)/);
		assert.match(html, /data-active-label/);
		assert.match(html, /72%/);
		assert.match(html, /60%/);
		assert.match(html, /sample\.jsonl/);
		assert.match(html, /短期/);
		assert.match(html, /長期/);
	});

	test('renders Gemini provider card as active when Gemini is selected', () => {
		const codexSnapshot = createSnapshot(72);
		const geminiSnapshot: UsageSnapshot = {
			...createSnapshot(60),
			provider: 'gemini',
			model: 'gemini-2.5-pro'
		};
		const html = renderDashboard({
			snapshot: geminiSnapshot,
			snapshots: [codexSnapshot, geminiSnapshot],
			history: [],
			officialUsageUrls: {
				codex: 'https://chatgpt.com/codex/settings/usage',
				gemini: 'https://ai.google.dev/gemini-api/docs/rate-limits'
			}
		});

		assert.match(html, /data-provider="gemini" aria-pressed="true"/);
		assert.match(html, /Gemini <span class="badge" data-active-label>表示中<\/span>/);
	});

	test('suggests switching to Gemini when Codex is lower', () => {
		const suggestion = suggestModel(createSnapshot(10), [
			createSnapshot(10),
			{ ...createSnapshot(80), provider: 'gemini', model: 'gemini-2.5-pro' }
		]);

		assert.match(suggestion.title, /Gemini/);
	});

	test('parses Gemini usage json with limit windows', () => {
		const usage = parseGeminiUsageJson(JSON.stringify({
			model: 'gemini-2.5-pro',
			planType: 'free',
			limits: [
				{ name: 'RPM', used: 3, limit: 10, windowMinutes: 1 },
				{ name: 'RPD', used: 40, limit: 100, windowMinutes: 1440, resetAt: '2026-05-07T07:00:00.000Z' }
			]
		}), 'gemini-usage.json');

		assert.strictEqual(usage?.remainingPercent, 60);
		assert.strictEqual(usage?.usedPercent, 40);
		assert.strictEqual(usage?.model, 'gemini-2.5-pro');
		assert.strictEqual(usage?.windows?.length, 2);
		assert.strictEqual(usage?.sourcePath, 'gemini-usage.json');
	});

	test('parses Gemini usage json from requests daily counts', () => {
		const usage = parseGeminiUsageJson(JSON.stringify({
			requestsUsed: 25,
			requestsLimit: 100
		}));

		assert.strictEqual(usage?.remainingPercent, 75);
		assert.strictEqual(usage?.windows?.[0].name, 'RPD');
	});

	test('returns undefined when Gemini usage json is missing', async () => {
		const usage = await readGeminiUsageJson('C:\\definitely-missing\\gemini-usage.json');

		assert.strictEqual(usage, undefined);
	});

	test('does not read Cloud Monitoring without a project id', async () => {
		const usage = await readGeminiCloudMonitoringUsage({
			projectId: '',
			metricBases: ['generate_content_free_tier_requests'],
			windowMinutes: 1440
		});

		assert.strictEqual(usage, undefined);
	});
});

function createSnapshot(remainingPercent: number): UsageSnapshot {
	return {
		provider: 'codex',
		remainingPercent,
		usedPercent: 100 - remainingPercent,
		model: 'gpt-5.3-codex',
		checkedAt: new Date().toISOString()
	};
}
