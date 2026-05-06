** このPRJ専用のCodexルール **
# AGENTS.md

## 当面の運用ルール
codex作業は、この順番に固定すると事故りにくいです。

1. git status
2. git commit で安全地点を作る
3. Codex に「レビューだけ」させる
4. Codex に「最小修正」させる
5. pytest / ruff / black を実行
6. git diff を見る
7. 問題なければ commit