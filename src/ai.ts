// AI に手伝ってもらう入力。アプリは AI を呼ばない（運営費ゼロ）。
// 利用者が自分の AI にプロンプトを渡し、返ってきた JSON を貼り付けて、確認してから反映する。
import {
  completePurchase, findCandidates, guessCategory, newId, normalize, now, ROUGH, type Category, type Item, type Level, type StockData, type StockDecision,
} from './model';

export type AiKind = 'setup' | 'receipt';

export type SetupRow = {
  name: string; reading?: string; quantity: number; unit: string; category?: string;
  mode?: 'count' | 'rough'; level?: Level; threshold?: number; tags?: string[];
};
export type ReceiptRow = { name: string; quantity: number; unit: string; price?: number };
export type AiResult =
  | { type: 'setup'; items: SetupRow[] }
  | { type: 'receipt'; shop?: string; date?: string; items: ReceiptRow[] };

const list = (xs: { name: string }[]) => (xs.length ? xs.map((x) => x.name).join('、') : '（まだありません）');

export function buildPrompt(kind: AiKind, d: StockData): string {
  const common = `あなたは家庭の在庫管理アプリ「おうち在庫」への入力を手伝います。
添付の写真や文章を読み取り、最後に指定した形式の JSON だけを \`\`\`json のコードブロックで1つ返してください。説明文は不要です。
読み取れない・自信がない項目は推測で埋めず、入れないでください。

現在の登録済みの品目: ${list(d.items)}
カテゴリ: ${list(d.categories)}
お店: ${list(d.shops)}
登録済みの品目と同じ物は、できるだけ同じ名前を使ってください。`;

  if (kind === 'setup') {
    return `${common}

【やること】家にある物を一覧にして、在庫として登録できる形にしてください。
- name: 品名（一般的な名前。銘柄は不要）
- reading: 品名のよみ（ひらがな）
- quantity: 今ある数（数えられる物）
- unit: 単位（個、本、袋、箱、パック、枚、ロール、kg、g、L、ml など）
- category: 上のカテゴリから最も近いもの
- mode: 数えやすい物は "count"、調味料・洗剤など数えにくい物は "rough"
- level: mode が "rough" のとき、残り具合を "ok"（まだある）/ "low"（もうすぐ）/ "out"（なし）で
- threshold: これを下回ったら買う数（分かれば。一般的な家庭の目安でよい）

【形式】
\`\`\`json
{"type":"setup","items":[{"name":"牛乳","reading":"ぎゅうにゅう","quantity":2,"unit":"本","category":"食品","mode":"count","threshold":1},{"name":"しょうゆ","reading":"しょうゆ","quantity":1,"unit":"本","category":"調味料","mode":"rough","level":"low"}]}
\`\`\`

以下が家にある物の写真または説明です:
`;
  }
  return `${common}

【やること】レシートを読み取り、購入記録として登録できる形にしてください。
- shop: 店名（上のお店に同じ店があればその名前）
- date: 購入日（YYYY-MM-DD）
- items: 1行ずつ。name は一般的な品名（「ﾒｲｼﾞｵｲｼｲｷﾞｭｳﾆｭｳ」→「牛乳」）、quantity は個数、unit は単位、price はその行の税込金額（円、数字のみ）
- 値引き・ポイント・小計・合計・袋代の行は items に入れない

【形式】
\`\`\`json
{"type":"receipt","shop":"近所のスーパー","date":"2026-12-06","items":[{"name":"牛乳","quantity":2,"unit":"本","price":476},{"name":"食パン","quantity":1,"unit":"袋","price":158}]}
\`\`\`

以下がレシートです:
`;
}

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ? Number(v) : undefined);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** AI の返事から JSON を取り出して検証する。おかしな行は捨て、全部だめならエラー */
export function parseAiResult(text: string): AiResult {
  const block = text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1] ?? text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(block);
  } catch {
    throw new Error('AIの返事から JSON を読み取れませんでした。返事をまるごと貼り付けてください。');
  }
  const rows = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [];
  if (o.type === 'receipt') {
    const items = rows
      .map((r) => ({ name: str(r.name), quantity: num(r.quantity) ?? 1, unit: str(r.unit) ?? '個', price: num(r.price) }))
      .filter((r) => !!r.name && r.quantity > 0) as ReceiptRow[];
    if (!items.length) throw new Error('レシートの品目が見つかりませんでした。');
    const date = str(o.date);
    return { type: 'receipt', shop: str(o.shop), date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined, items };
  }
  if (o.type === 'setup' || rows.length) {
    const items = rows
      .map((r) => {
        const mode = r.mode === 'rough' ? 'rough' : 'count';
        const level = r.level === 'ok' || r.level === 'low' || r.level === 'out' ? (r.level as Level) : undefined;
        return {
          name: str(r.name), reading: str(r.reading), quantity: Math.max(0, num(r.quantity) ?? 0), unit: str(r.unit) ?? '個',
          category: str(r.category), mode, level, threshold: num(r.threshold),
          tags: Array.isArray(r.tags) ? (r.tags as unknown[]).map(str).filter((t): t is string => !!t) : undefined,
        } as SetupRow;
      })
      .filter((r) => !!r.name);
    if (!items.length) throw new Error('品目が見つかりませんでした。');
    return { type: 'setup', items };
  }
  throw new Error('形式が違います（type が setup か receipt ではありません）。');
}

// ---- 反映 ----
export type SetupDecision = { action: 'new' } | { action: 'update'; itemId: string } | { action: 'skip' };

export function defaultSetupDecision(items: Item[], r: SetupRow): SetupDecision {
  const same = items.find((i) => normalize(i.name) === normalize(r.name));
  return same ? { action: 'update', itemId: same.id } : { action: 'new' };
}

function categoryId(cats: Category[], name?: string): { cats: Category[]; id?: string } {
  if (!name) return { cats };
  const hit = cats.find((c) => normalize(c.name) === normalize(name));
  if (hit) return { cats, id: hit.id };
  const c = { id: newId(), name, order: cats.length + 1 };
  return { cats: [...cats, c], id: c.id };
}

/** 最初の登録: 新規登録、または既存品目の数を上書き */
export function applySetup(d: StockData, rows: SetupRow[], decisions: SetupDecision[]): StockData {
  const t = now();
  let cats = d.categories;
  let tags = d.tags;
  let items = [...d.items];
  rows.forEach((r, k) => {
    const dec = decisions[k] ?? defaultSetupDecision(items, r);
    if (dec.action === 'skip') return;
    const qty = r.mode === 'rough' ? ROUGH[r.level ?? 'ok'] : r.quantity;
    if (dec.action === 'update') {
      items = items.map((i) => (i.id === dec.itemId ? { ...i, quantity: i.mode === 'rough' ? ROUGH[r.level ?? 'ok'] : r.quantity, reading: i.reading ?? r.reading, updatedAt: t } : i));
      return;
    }
    const c = r.category ? categoryId(cats, r.category) : { cats, id: guessCategory(r.name, { items, categories: cats }) };
    cats = c.cats;
    const tagIds = (r.tags ?? []).map((name) => {
      const hit = tags.find((x) => x.name === name);
      if (hit) return hit.id;
      const nt = { id: newId(), name };
      tags = [...tags, nt];
      return nt.id;
    });
    items.push({
      id: newId(), name: r.name, reading: r.reading, quantity: qty, unit: r.unit, threshold: r.threshold ?? (r.mode === 'rough' ? 0 : 1),
      mode: r.mode ?? 'count', categoryId: c.id, tagIds, updatedAt: t,
    });
  });
  return { ...d, items, categories: cats, tags, setupDone: true, updatedAt: t };
}

export function receiptCandidates(d: StockData, r: ReceiptRow) {
  return findCandidates(d.items, r.name);
}

export function defaultReceiptDecision(d: StockData, r: ReceiptRow): StockDecision {
  const same = d.items.find((i) => normalize(i.name) === normalize(r.name) || normalize(i.reading ?? '') === normalize(r.name));
  return same ? { action: 'link', itemId: same.id } : { action: 'new' };
}

/** レシート: 店を用意し、購入完了と同じ処理で在庫と履歴に反映する（日付はレシートの日付） */
export function applyReceipt(d: StockData, r: Extract<AiResult, { type: 'receipt' }>, decisions: StockDecision[]): StockData {
  let data = d;
  let shopId: string | undefined;
  if (r.shop) {
    const hit = data.shops.find((s) => normalize(s.name) === normalize(r.shop!));
    if (hit) shopId = hit.id;
    else {
      shopId = newId();
      data = { ...data, shops: [...data.shops, { id: shopId, name: r.shop }] };
    }
  }
  const t = now();
  const rows = r.items.map((it) => ({
    id: newId(), name: it.name, quantity: it.quantity, unit: it.unit, shopId, price: it.price, checked: true, addedAt: t,
  }));
  const decMap: Record<string, StockDecision> = {};
  rows.forEach((row, k) => {
    const dec = decisions[k] ?? defaultReceiptDecision(data, r.items[k]);
    if (dec.action === 'link') Object.assign(row, { itemId: dec.itemId });
    else decMap[row.id] = dec;
  });
  // 既存の買い物リストのチェックは触らない
  const saved = data.shoppingList;
  const at = r.date ? new Date(`${r.date}T12:00:00`).toISOString() : undefined;
  const done = completePurchase({ ...data, shoppingList: rows.map((x) => ({ ...x })) }, decMap, at);
  // レシートで買った品目が買い物リストにあれば消す
  const bought = new Set(done.history.slice(0, rows.length).map((h) => h.itemId).filter(Boolean));
  return { ...done, shoppingList: saved.filter((s) => !(s.itemId && bought.has(s.itemId))), tombstones: done.tombstones };
}
