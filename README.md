# おうち在庫（personal stock os）

家庭の在庫管理 Web アプリ（PWA）。スマホ優先、PC ブラウザでも使える。

- 不足分を「足りない順」で一覧（赤=なし / 黄=少ない / 緑=十分）
- 買い物リスト（不足分をまとめて追加、店ごと表示、購入完了で在庫に反映）
- 購入履歴（店・金額つき）、品目ごとの前回の店と単価
- JSON 書き出し・読み込み

データは現在、端末内（localStorage）に保存。次の段階で各利用者の Google Drive に JSON で保存する。

## 開発

```
npm install
npm run dev      # 開発サーバー
npm test         # 単体テスト（vitest）
npm run build    # dist/ に静的ファイル
```

## Google ドライブ連携の設定（運営者が一度だけ）

1. Google Cloud Console でプロジェクトを作り、「Google Drive API」と「Google Picker API」を有効にする。
2. OAuth 同意画面を作成（外部、スコープは `drive.file` のみ、プライバシーポリシー URL に `privacy.html`）。
3. 認証情報で「OAuth クライアント ID（ウェブアプリケーション）」を作り、承認済み JavaScript 生成元に公開 URL を登録。
4. API キーを作成（HTTP リファラーで公開 URL に制限）。
5. GitHub リポジトリの Settings → Secrets and variables → Actions → Variables に `GOOGLE_CLIENT_ID`、`GOOGLE_API_KEY`、`GOOGLE_APP_ID`（プロジェクト番号）を登録。

`drive.file` は Google の分類で非機密スコープのため、公開時の審査はブランド確認（アプリ名・ロゴ・ドメイン・プライバシーポリシー）が中心になる見込み。
