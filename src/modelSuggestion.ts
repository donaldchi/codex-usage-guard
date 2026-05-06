import { UsageSnapshot } from './types';

export interface ModelSuggestion {
	title: string;
	detail: string;
}

export function suggestModel(snapshot: UsageSnapshot, snapshots: UsageSnapshot[] = [snapshot]): ModelSuggestion {
	const codex = snapshots.find((item) => item.provider === 'codex');
	const gemini = snapshots.find((item) => item.provider === 'gemini');

	if (codex && gemini) {
		if (codex.remainingPercent <= 20 && gemini.remainingPercent > codex.remainingPercent) {
			return {
				title: 'Gemini への退避を検討',
				detail: `Codex 残量は ${codex.remainingPercent}%、Gemini 残量は ${gemini.remainingPercent}% です。軽い確認、要約、下書きは Gemini 側に寄せると Codex を温存できます。`
			};
		}

		if (gemini.remainingPercent <= 20 && codex.remainingPercent > gemini.remainingPercent) {
			return {
				title: 'Codex への切替を検討',
				detail: `Gemini 残量は ${gemini.remainingPercent}%、Codex 残量は ${codex.remainingPercent}% です。実装作業やコードレビューは Codex 側に戻すと Gemini 側を温存できます。`
			};
		}

		if (codex.remainingPercent <= 20 && gemini.remainingPercent <= 20) {
			return {
				title: '両 Provider の残量を確認',
				detail: `Codex 残量は ${codex.remainingPercent}%、Gemini 残量は ${gemini.remainingPercent}% です。大きな実行は避け、公式 usage / quota ページで回復タイミングを確認してください。`
			};
		}
	}

	if (snapshot.provider === 'gemini') {
		return {
			title: 'Gemini Flash 系への切替を検討',
			detail: '残量が少ないため、軽い確認や下書きは Gemini Flash 系モデルに寄せると消費を抑えやすくなります。'
		};
	}

	if (snapshot.model.includes('codex')) {
		return {
			title: '軽量モデルへの切替を検討',
			detail: '大きな実装や長い探索を避け、軽い質問は小さいモデルへ切り替えると Codex 残量を温存できます。'
		};
	}

	return {
		title: '現在より軽いモデルを検討',
		detail: '残量が少ないため、実行前に用途とモデルを見直してください。'
	};
}
