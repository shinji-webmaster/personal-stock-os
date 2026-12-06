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
