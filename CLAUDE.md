# CLAUDE.md

- 要件の正: Claude Docs「家庭の在庫管理アプリ 要件整理と進め方」。旧 v1.1.2 仕様（Firestore / Freezed / AI役割分担）は使わない。
- 前提: 運営費ゼロ。サーバーや DB を持たない。データは各利用者の Google Drive（drive.file スコープ）に JSON 1 ファイル。
- 構成: `src/model.ts` に純粋関数でロジック（画面から独立、テストはここに集中）。`src/storage.ts` が保存先の抽象。`src/tabs/*` が画面。
- 変更のたびに `npm test` と `npm run build` を通す。JSON 形式を変えたら `SCHEMA_VERSION` を上げ、`parseData` で旧形式を変換する。
