# AI Usage Guard

Codex / Gemini の使用量を VS Code 上で確認し、残量が少ないときに日本語で警告する拡張です。

## 実装済み

- ステータスバーに `Codex 観測残量: xx%` または `Gemini 残量: xx%` を表示
- Codex Provider / Gemini Provider の切替
- 残量しきい値によるアラート
- 実行前チェックコマンド
- モデル切替提案
- プロジェクト別使用履歴の保存と表示
- Explorer の Tree View でプロジェクト別履歴を表示
- Webview ダッシュボードで Codex 観測残量を可視化

## コマンド

- `AI Usage Guard: 残量を更新`
- `AI Usage Guard: 実行前チェック`
- `AI Usage Guard: モデル切替提案`
- `AI Usage Guard: プロジェクト別使用履歴`
- `AI Usage Guard: 公式 usage ページを開く`
- `AI Usage Guard: Codex 実行`
- `AI Usage Guard: 履歴ビューを更新`
- `AI Usage Guard: 使用量ダッシュボードを開く`
- `AI Usage Guard: 使用履歴を削除`

## 設定

Codex Provider は、既定でローカルの `~/.codex/sessions` にあるセッション JSONL から最新の `rate_limits` を読み取ります。読み取れない場合は VS Code 設定値へフォールバックします。

ローカルログ由来の値は、Codex が最後に受け取ったサーバー応答をもとにした「観測値」です。公式 usage ページと差がある場合は、公式ページの値を優先してください。

- `aiUsageGuard.provider`: `codex` または `gemini`
- `aiUsageGuard.codex.remainingPercent`: Codex 残量
- `aiUsageGuard.codex.useLocalSessionLogs`: `~/.codex/sessions` から Codex 使用量を読む
- `aiUsageGuard.codex.sessionsPath`: Codex セッションログのパス
- `aiUsageGuard.codex.command`: Terminal に送る Codex コマンド名
- `aiUsageGuard.codex.refreshAfterRunSeconds`: Codex 実行後に観測残量を再取得するまでの秒数
- `aiUsageGuard.gemini.remainingPercent`: Gemini 残量
- `aiUsageGuard.gemini.usageJsonPath`: Gemini 使用量 JSON のパス
- `aiUsageGuard.gemini.useCloudMonitoring`: Google Cloud Monitoring から Gemini quota metric を読む
- `aiUsageGuard.gemini.googleCloudProject`: Gemini API を使っている Google Cloud Project ID
- `aiUsageGuard.gemini.gcloudCommand`: gcloud コマンドのパス
- `aiUsageGuard.gemini.cloudMonitoringMetricBases`: 読み取る Gemini quota metric 名
- `aiUsageGuard.gemini.cloudMonitoringWindowMinutes`: Cloud Monitoring 集計期間
- `aiUsageGuard.gemini.cloudMonitoringModel`: Cloud Monitoring で優先するモデル名
- `aiUsageGuard.refreshIntervalSeconds`: 自動更新間隔
- `aiUsageGuard.alertThresholdPercent`: 残量アラートしきい値
- `aiUsageGuard.blockThresholdPercent`: 実行前チェックの強警告しきい値
- `aiUsageGuard.codex.currentModel`: Codex モデル表示
- `aiUsageGuard.gemini.currentModel`: Gemini モデル表示

## 開発

```bash
npm run compile
npm run lint
npm test
```

## 初回セットアップ

1. VS Code 設定で `aiUsageGuard.provider` を `codex` または `gemini` にします。
2. Codex は既定で `~/.codex/sessions` のローカルログを読みます。
3. Gemini は Cloud Monitoring または JSON から取得します。
4. ステータスバーの `Codex 観測残量` / `Gemini 残量` をクリックしてダッシュボードを開きます。

## Codex Provider

Codex の残量は `src/codexSessionLog.ts` で解析しています。

- `rate_limits.primary.used_percent`
- `rate_limits.secondary.used_percent`
- `payload.codex_error_info = usage_limit_exceeded`

複数の制限窓がある場合は、使用率が高い方を採用します。`usage_limit_exceeded` が見つかった場合は残量 `0%` として扱います。

## Codex 実行

`AI Usage Guard: Codex 実行` は、入力した指示を実行前チェックに通してから VS Code Terminal に送ります。

- 残量が `aiUsageGuard.blockThresholdPercent` 以下の場合は実行しません
- 残量が `aiUsageGuard.alertThresholdPercent` 以下の場合は確認してから実行します
- 実行時は `aiUsageGuard.codex.command` の値を使います
- Terminal は `AI Usage Guard` という名前で再利用します
- 実行後は `aiUsageGuard.codex.refreshAfterRunSeconds` 秒後に観測残量を再取得します

## 履歴ビュー

Explorer に `AI Usage Guard 履歴` が表示されます。履歴はワークスペースごとにまとまり、各項目の tooltip で時刻、Provider、モデル、残量、取得元を確認できます。

履歴ビューのゴミ箱アイコン、または `AI Usage Guard: 使用履歴を削除` で保存済み履歴を削除できます。

## 使用量ダッシュボード

`AI Usage Guard: 使用量ダッシュボードを開く` で、Codex と Gemini の残量、使用量、モデル、プラン、リセット時刻、制限ウィンドウ、最近の履歴をまとめて確認できます。上部の Codex / Gemini カードをクリックすると、詳細表示とステータスバーの対象 Provider を切り替えられます。

ステータスバーの `Codex 観測残量: xx%` をクリックしても同じダッシュボードを開けます。

ダッシュボードには取得状態も表示します。

- `実測`: ローカルログまたは Gemini JSON から取得
- `設定値`: VS Code 設定値を表示
- `フォールバック`: 指定された JSON などを読めず、設定値に戻した状態

`公式ページ` ボタンは、現在選択中の Provider に応じて Codex usage ページまたは Gemini rate limits ページを開きます。

## Gemini Provider

Gemini API の active rate limits は AI Studio で確認できます。Google の公式ドキュメントでは、Gemini API の rate limits は RPM、TPM、RPD の複数軸で評価され、RPD は Pacific time の午前0時にリセットされると説明されています。

Gemini Provider は、次の順で実測値を取得します。

1. `aiUsageGuard.gemini.useCloudMonitoring` が `true` の場合、Google Cloud Monitoring の quota metric を読む
2. `aiUsageGuard.gemini.usageJsonPath` がある場合、JSON を読む
3. どちらも読めない場合、`aiUsageGuard.gemini.remainingPercent` にフォールバック

Cloud Monitoring を使う場合は、事前に Google Cloud SDK で認証してください。

```powershell
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
```

VS Code 設定例:

```json
{
  "aiUsageGuard.provider": "gemini",
  "aiUsageGuard.gemini.useCloudMonitoring": true,
  "aiUsageGuard.gemini.googleCloudProject": "YOUR_PROJECT_ID",
  "aiUsageGuard.gemini.gcloudCommand": "C:\\Users\\YOUR_USER\\AppData\\Local\\Google\\Cloud SDK\\google-cloud-sdk\\bin\\gcloud.cmd",
  "aiUsageGuard.gemini.currentModel": "gemini-2.5-pro",
  "aiUsageGuard.gemini.cloudMonitoringWindowMinutes": 1440
}
```

Cloud Monitoring 連携が使えない場合は、`aiUsageGuard.gemini.usageJsonPath` に指定した JSON を Gemini Provider として読み取れます。AI Studio、Cloud Console、gcloud、BigQuery export などから取得した値を次の形式に整形してください。

```json
{
  "model": "gemini-2.5-pro",
  "planType": "free",
  "limits": [
    { "name": "RPM", "used": 3, "limit": 10, "windowMinutes": 1 },
    { "name": "RPD", "used": 40, "limit": 100, "windowMinutes": 1440, "resetAt": "2026-05-07T07:00:00.000Z" }
  ]
}
```

簡易形式も使えます。

```json
{
  "requestsUsed": 25,
  "requestsLimit": 100
}
```

Cloud Monitoring / JSON が読めない場合、Gemini Provider は `aiUsageGuard.gemini.remainingPercent` にフォールバックします。

### Gemini トラブルシュート

ダッシュボードの取得状態を確認してください。

- `実測`: Cloud Monitoring または JSON から取得できています
- `設定値`: Cloud Monitoring / JSON が未設定です
- `フォールバック`: 設定はありますが取得に失敗しています

Cloud Monitoring がフォールバックする主な原因:

- `gcloud` が見つからない、または `gcloud auth login` していない
- `aiUsageGuard.gemini.googleCloudProject` が空、または別 Project
- `monitoring.googleapis.com` / `generativelanguage.googleapis.com` が無効
- 対象 Project の API key で Gemini API をまだ実行していない
- Monitoring 反映待ち
- quota metric 名が現在のプランやモデルに合っていない

## モデル切替提案

モデル切替提案は Codex / Gemini の両方の残量を見て判断します。

- Codex が少なく Gemini に余裕がある場合は Gemini 退避を提案
- Gemini が少なく Codex に余裕がある場合は Codex 切替を提案
- 両方少ない場合は大きな実行を避け、公式ページ確認を提案

## 次の実装候補

Gemini Provider は JSON 入力に対応しました。次は gcloud / Cloud Billing BigQuery export からこの JSON を自動生成する連携を追加できます。

## リリース前チェック

VSIX 作成前に秘密情報が混ざっていないことを確認してください。

```powershell
rg "AIza|GEMINI_API_KEY|YOUR_PROJECT_ID|googleCloudProject|gcloudCommand|strategic-hull" .
```

設定項目名が出るのは問題ありません。実際の API key、個人 Project ID、個人パスが出た場合は削除してください。

## VSIX インストール

ローカルでパッケージ化する場合:

```powershell
npx @vscode/vsce package
```

作成された `ai-usage-guard-0.0.1.vsix` は VS Code の `Extensions: Install from VSIX...` からインストールできます。

