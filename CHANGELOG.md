# Change Log

All notable changes to the "ai-usage-guard" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [0.0.1] - 2026-05-07

### Added
- Codex / Gemini の使用量を VS Code のステータスバーとダッシュボードに表示
- Codex と Gemini の Provider 切り替え
- 残量しきい値に応じた警告と実行前チェック
- Codex 実行コマンドの送信
- プロジェクト別使用履歴の保存と表示
- Gemini 使用量の JSON 読み取りと Google Cloud Monitoring 取得
- 使用量ダッシュボードの詳細表示と比較カード
- VSIX パッケージ作成用の拡張メタデータ

### Changed
- 既定の実行対象を `ai-usage-guard` に整理
- ダッシュボードの Provider 選択を即時反映するよう改善
- 設定値、コマンド名、説明文を公開用に整備
