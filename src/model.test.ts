import { describe, expect, it } from 'vitest';
import {
  addAllShortToShopping, addFreeShopping, addToShopping, changeQuantity, completePurchase,
  emptyData, lastShopId, level, parseData, shortage, sortItems, upsertItem, type Item, type StockData,
} from './model';

const item = (p: Partial<Item>): Item => ({
  id: p.name ?? 'x', name: 'x', quantity: 0, unit: '個', threshold: 0, updatedAt: '', ...p,
});

function withItems(...items: Item[]): StockData {
  return items.reduce((d, i) => upsertItem(d, i), emptyData());
}

describe('不足判定', () => {
  it('しきい値を下回ると low、0 なら out', () => {
    expect(level(item({ quantity: 1, threshold: 2 }))).toBe('low');
    expect(level(item({ quantity: 0, threshold: 2 }))).toBe('out');
    expect(level(item({ quantity: 2, threshold: 2 }))).toBe('ok');
    expect(shortage(item({ quantity: 1, threshold: 4 }))).toBe(3);
  });
});

describe('不足ソート', () => {
  it('切れている → 不足が多い → 足りている の順', () => {
    const d = withItems(
      item({ name: '米', quantity: 5, threshold: 1 }),
      item({ name: '牛乳', quantity: 1, threshold: 4 }),
      item({ name: '卵', quantity: 0, threshold: 1 }),
      item({ name: '洗剤', quantity: 1, threshold: 2 }),
    );
    expect(sortItems(d.items, 'shortage', d).map((i) => i.name)).toEqual(['卵', '牛乳', '洗剤', '米']);
  });
});

describe('数量の増減', () => {
  it('0 未満にならず、履歴に残る', () => {
    let d = withItems(item({ id: 'a', name: '牛乳', quantity: 1 }));
    d = changeQuantity(d, 'a', -1);
    d = changeQuantity(d, 'a', -1);
    expect(d.items[0].quantity).toBe(0);
    expect(d.history).toHaveLength(1);
    expect(d.history[0]).toMatchObject({ change: -1, reason: 'use' });
  });
});

describe('買い物リストと購入完了', () => {
  it('不足分を数量にして追加、二重追加しない', () => {
    let d = withItems(item({ id: 'a', name: '牛乳', quantity: 1, threshold: 3 }), item({ id: 'b', name: '米', quantity: 9, threshold: 1 }));
    d = addAllShortToShopping(d);
    d = addToShopping(d, 'a');
    expect(d.shoppingList).toHaveLength(1);
    expect(d.shoppingList[0]).toMatchObject({ itemId: 'a', quantity: 2 });
  });

  it('チェックした行だけ在庫に反映し、店と金額つきで履歴に残す', () => {
    let d = withItems(item({ id: 'a', name: '牛乳', quantity: 1, threshold: 3 }));
    d = { ...d, shops: [{ id: 's1', name: 'スーパー' }] };
    d = addToShopping(d, 'a');
    d = addFreeShopping(d, 'ティッシュ', 1, '箱');
    d = { ...d, shoppingList: d.shoppingList.map((s) => (s.itemId === 'a' ? { ...s, checked: true, shopId: 's1', price: 398 } : s)) };
    d = completePurchase(d);
    expect(d.items.find((i) => i.id === 'a')!.quantity).toBe(3);
    expect(d.shoppingList.map((s) => s.name)).toEqual(['ティッシュ']);
    expect(d.history[0]).toMatchObject({ itemId: 'a', change: 2, reason: 'purchase', shopId: 's1', price: 398 });
    expect(lastShopId(d.history, 'a')).toBe('s1');
    // 2回押しても二重に増えない
    expect(completePurchase(d).items.find((i) => i.id === 'a')!.quantity).toBe(3);
  });

  it('在庫にない品目は新規登録される', () => {
    let d = addFreeShopping(emptyData(), 'ティッシュ', 2, '箱');
    d = { ...d, shoppingList: d.shoppingList.map((s) => ({ ...s, checked: true })) };
    d = completePurchase(d);
    expect(d.items[0]).toMatchObject({ name: 'ティッシュ', quantity: 2, unit: '箱' });
  });

  it('自由入力は既定で同名（よみ）の品目に足し、選べば新規・在庫に入れないも可', async () => {
    const { findCandidates, needsDecision } = await import('./model');
    let d = withItems(item({ id: 'salt', name: '粗塩', reading: 'あらじお', quantity: 1 }), item({ id: 'salt2', name: '食卓塩', quantity: 0 }));
    expect(findCandidates(d.items, 'しお').length).toBe(0); // 読みは部分一致のみ
    expect(findCandidates(d.items, '塩').map((i) => i.id).sort()).toEqual(['salt', 'salt2']);
    d = addFreeShopping(d, 'あらじお', 1, '袋');
    d = addFreeShopping(d, 'ケーキ', 1, '個');
    d = addFreeShopping(d, '電池', 4, '本');
    d = { ...d, shoppingList: d.shoppingList.map((x) => ({ ...x, checked: true, price: 100 })) };
    expect(needsDecision(d)).toHaveLength(3);
    const cake = d.shoppingList.find((x) => x.name === 'ケーキ')!;
    d = completePurchase(d, { [cake.id]: { action: 'skip' } });
    expect(d.items.find((i) => i.id === 'salt')!.quantity).toBe(2); // よみ一致で既存へ
    expect(d.items.some((i) => i.name === 'ケーキ')).toBe(false); // 在庫に入れない
    expect(d.items.find((i) => i.name === '電池')!.quantity).toBe(4); // 新規登録
    expect(d.history.filter((h) => h.reason === 'purchase')).toHaveLength(3); // 3件とも履歴に残る
    expect(d.history.find((h) => h.itemName === 'ケーキ')).toMatchObject({ itemId: '', price: 100 });
  });
});

describe('JSON 読み込み', () => {
  it('書き出したデータを読み戻せる', () => {
    const d = withItems(item({ id: 'a', name: '牛乳', quantity: 1, threshold: 3 }));
    expect(parseData(JSON.parse(JSON.stringify(d))).items[0].name).toBe('牛乳');
  });
  it('不正なデータは拒否する', () => {
    expect(() => parseData({ foo: 1 })).toThrow();
  });
});

import { deleteItem, mergeData, removeShopping } from './model';

describe('家族間の同期マージ', () => {
  it('別々に追加した品目は両方残り、新しく更新した方が勝つ', async () => {
    const base = withItems(item({ id: 'a', name: '牛乳', quantity: 1 }));
    const phoneA = upsertItem(base, item({ id: 'b', name: '卵' }));
    await new Promise((r) => setTimeout(r, 5));
    const phoneB = changeQuantity(base, 'a', 2);
    const m = mergeData(phoneA, phoneB);
    expect(m.items.map((i) => i.name).sort()).toEqual(['卵', '牛乳']);
    expect(m.items.find((i) => i.id === 'a')!.quantity).toBe(3);
    expect(m.history).toHaveLength(1);
  });

  it('片方で削除したものは復活しない', async () => {
    let base = withItems(item({ id: 'a', name: '牛乳', quantity: 1, threshold: 3 }));
    base = addToShopping(base, 'a');
    await new Promise((r) => setTimeout(r, 5));
    const phoneA = deleteItem(base, 'a');
    const phoneB = removeShopping(base, base.shoppingList[0].id);
    const m = mergeData(phoneB, phoneA);
    expect(m.items).toHaveLength(0);
    expect(m.shoppingList).toHaveLength(0);
  });
});

import { addShortMatchingToShopping, addTag, applyTemplate, matchItem, saveView, summary } from './model';

describe('タグと絞り込み', () => {
  it('種類の間はAND、種類の中はOR', () => {
    const a = item({ name: 'a', tagIds: ['summer'], categoryId: 'daily', quantity: 0, threshold: 1 });
    expect(matchItem(a, { tagIds: ['summer', 'winter'] })).toBe(true);
    expect(matchItem(a, { tagIds: ['summer'], categoryIds: ['food'] })).toBe(false);
    expect(matchItem(a, { onlyShort: true })).toBe(true);
  });

  it('同じ名前のタグは重複して作らない', () => {
    const r1 = addTag(emptyData(), '夏');
    const r2 = addTag(r1.data, '夏');
    expect(r2.data.tags).toHaveLength(1);
    expect(r2.id).toBe(r1.id);
  });

  it('保存リストの条件に合う不足品だけ買い物リストへ', () => {
    let d = withItems(
      item({ id: 'a', name: 'TP', quantity: 1, threshold: 6, preferredShopId: 'costco' }),
      item({ id: 'b', name: '牛乳', quantity: 0, threshold: 1, preferredShopId: 'super' }),
    );
    d = saveView(d, 'Costco', { shopIds: ['costco'] });
    d = addShortMatchingToShopping(d, d.savedViews[0].filter);
    expect(d.shoppingList.map((s) => s.itemId)).toEqual(['a']);
  });
});

describe('初期値とホーム集計', () => {
  it('おすすめで始めると品目・カテゴリ・季節タグが入る', () => {
    const d = applyTemplate(emptyData());
    expect(d.setupDone).toBe(true);
    expect(d.items.length).toBeGreaterThan(10);
    expect(d.tags.map((t) => t.name)).toEqual(expect.arrayContaining(['夏', '冬']));
  });

  it('不足件数と今月の支出を数える', () => {
    let d = withItems(item({ id: 'a', name: '牛乳', quantity: 0, threshold: 2 }), item({ id: 'b', name: '米', quantity: 3, threshold: 1 }));
    d = addToShopping(d, 'a');
    d = { ...d, shoppingList: d.shoppingList.map((s) => ({ ...s, checked: true, price: 200 })) };
    d = completePurchase(d);
    const s = summary(d);
    expect(s).toMatchObject({ out: 0, ok: 2, monthSpend: 200, monthCount: 1 });
  });
});

import { setRough, urlsIn } from './model';

describe('ざっくり管理', () => {
  it('まだある/もうすぐ/なし で不足判定し、購入完了で「まだある」に戻る', () => {
    let d = withItems(item({ id: 's', name: 'しょうゆ', mode: 'rough', quantity: 2 }));
    expect(level(d.items[0])).toBe('ok');
    d = setRough(d, 's', 'low');
    expect(level(d.items[0])).toBe('low');
    expect(d.history[0]).toMatchObject({ reason: 'use', change: -1 });
    d = setRough(d, 's', 'out');
    d = addToShopping(d, 's');
    expect(d.shoppingList[0].quantity).toBe(1);
    d = { ...d, shoppingList: d.shoppingList.map((x) => ({ ...x, checked: true })) };
    d = completePurchase(d);
    expect(d.items[0].quantity).toBe(2);
    expect(level(d.items[0])).toBe('ok');
  });
  it('メモからURLを取り出す', () => {
    expect(urlsIn('いつもの https://example.com/a?b=1 これ')).toEqual(['https://example.com/a?b=1']);
  });
});

import { normalize, searchItem } from './model';

describe('検索', () => {
  it('カタカナ/ひらがな・全角半角を区別せず、よみ・メモ・タグでも見つかる', () => {
    expect(normalize('ｵﾘｰﾌﾞ ｵｲﾙ')).toBe(normalize('おりーぶおいる'));
    const salt = item({ name: '粗塩', reading: 'あらじお', memo: '赤穂の', tagIds: ['t1'] });
    expect(searchItem(salt, '塩')).toBe(true);
    expect(searchItem(salt, 'じお')).toBe(true);
    expect(searchItem(salt, 'アラジオ')).toBe(true);
    expect(searchItem(salt, '赤穂')).toBe(true);
    expect(searchItem(salt, 'まとめ', [{ id: 't1', name: 'まとめ買い' }])).toBe(true);
    expect(searchItem(salt, 'さとう')).toBe(false);
    expect(searchItem(item({ name: 'オリーブオイル' }), 'おりーぶ')).toBe(true);
  });
});

import { deleteHistory, editHistory, recordLoss } from './model';

describe('履歴の修正・削除と紛失', () => {
  function bought() {
    let d = withItems(item({ id: 'a', name: '牛乳', quantity: 1, threshold: 2 }));
    d = addToShopping(d, 'a');
    d = { ...d, shoppingList: d.shoppingList.map((x) => ({ ...x, checked: true, quantity: 3, price: 600 })) };
    return completePurchase(d); // 在庫 4
  }
  it('購入数を直すと在庫も差分だけ直る', () => {
    let d = bought();
    d = editHistory(d, d.history[0].id, { change: 2, price: 400 });
    expect(d.items[0].quantity).toBe(3);
    expect(d.history[0]).toMatchObject({ change: 2, price: 400 });
  });
  it('履歴を消すと在庫への影響も消え、同期で復活しない', () => {
    let d = bought();
    const id = d.history[0].id;
    const other = d;
    d = deleteHistory(d, id);
    expect(d.items[0].quantity).toBe(1);
    expect(mergeData(d, other).history.some((h) => h.id === id)).toBe(false);
  });
  it('なくした・こわしたは理由付きで在庫から減る', () => {
    let d = bought();
    d = recordLoss(d, 'a', 1, '落として割った');
    expect(d.items[0].quantity).toBe(3);
    expect(d.history[0]).toMatchObject({ reason: 'loss', change: -1, note: '落として割った' });
  });
});

describe('連続タップ', () => {
  it('1分以内に同じ品目を続けて増やすと履歴は1件', () => {
    let d = withItems(item({ id: 'a', name: '牛乳', quantity: 0 }));
    d = changeQuantity(changeQuantity(changeQuantity(d, 'a', 1), 'a', 1), 'a', 1);
    expect(d.history).toHaveLength(1);
    expect(d.history[0].change).toBe(3);
  });
});

import { guessCategory, applyTemplate as tpl } from './model';
describe('カテゴリの自動推測', () => {
  const d = tpl(emptyData());
  const name = (id?: string) => d.categories.find((c) => c.id === id)?.name;
  it('キーワードで推測', () => {
    expect(name(guessCategory('ごま油', d))).toBe('調味料');
    expect(name(guessCategory('キッチンペーパー', d))).toBe('日用品');
    expect(name(guessCategory('化粧水', d))).toBe('衛生・ケア');
    expect(name(guessCategory('納豆', d))).toBe('食品');
    expect(guessCategory('ぬいぐるみ', d)).toBeUndefined();
  });
  it('家で付けたカテゴリを優先して学ぶ', () => {
    const own = { ...d, items: [...d.items, { id: 'z', name: 'ドッグフード', quantity: 0, unit: '袋', threshold: 0, categoryId: 'other', updatedAt: '' }] };
    expect(name(guessCategory('ドッグフード 小粒', own))).toBe('その他');
  });
});

import { undoChange, mergeData as merge2, completePurchase as cp, addToShopping as ats, deleteItem as del } from './model';
describe('取り消し', () => {
  it('購入完了を取り消すと在庫・履歴・リストが戻り、後から入った家族の変更は残る', () => {
    let d = tpl(emptyData());
    const milk = d.items.find((i) => i.name === '牛乳')!;
    d = ats(d, milk.id);
    d = { ...d, shoppingList: d.shoppingList.map((s) => ({ ...s, checked: true })) };
    const after = cp(d);
    const family = { ...after, items: after.items.map((i) => (i.name === '卵' ? { ...i, quantity: 9, updatedAt: '2999-01-01' } : i)) };
    const u = undoChange(d, after, family);
    expect(u.items.find((i) => i.id === milk.id)!.quantity).toBe(milk.quantity);
    expect(u.history).toHaveLength(0);
    expect(u.shoppingList).toHaveLength(1);
    expect(u.items.find((i) => i.name === '卵')!.quantity).toBe(9);
  });
  it('削除の取り消しは、同期済みの削除記録に勝つ', () => {
    const d = tpl(emptyData());
    const id = d.items[0].id;
    const after = del(d, id);
    const u = undoChange(d, after, after);
    expect(merge2(u, after).items.some((i) => i.id === id)).toBe(true);
  });
});

import { predict, predictedSoon, snoozePrediction, guessDefaults } from './model';
describe('買い時の予測', () => {
  const base = tpl(emptyData());
  const soy = base.items.find((i) => i.name === 'しょうゆ')!;
  const h = (day: string, q = 1) => ({ id: day, itemId: soy.id, itemName: 'しょうゆ', change: q, reason: 'purchase' as const, at: `${day}T10:00:00.000Z` });
  it('購入3回未満は予測しない', () => {
    expect(predict(soy, [h('2026-11-01'), h('2026-11-11')])).toBeUndefined();
  });
  it('1本10日ペース、最後に2本買えば20日もつ', () => {
    const p = predict(soy, [h('2026-11-01'), h('2026-11-11'), h('2026-11-21', 2)], new Date('2026-12-06T10:00:00Z'))!;
    expect(Math.round(p.expectedDays)).toBe(20);
    expect(Math.round(p.remainDays)).toBe(5);
  });
  it('そろそろの判定と「まだある」で先送り', () => {
    const d = { ...base, history: [h('2026-11-01'), h('2026-11-11'), h('2026-11-21')] };
    const today = new Date('2026-12-01T10:00:00Z');
    expect(predictedSoon(d, today).map((x) => x.item.name)).toEqual(['しょうゆ']);
    expect(predictedSoon(snoozePrediction(d, soy.id, today), today)).toHaveLength(0);
  });
  it('品名から単位と管理のしかたを推測', () => {
    expect(guessDefaults('ごま油', base)).toMatchObject({ unit: '本', mode: 'rough' });
    expect(guessDefaults('トイレットペーパー', base)).toMatchObject({ unit: 'ロール', mode: 'count' });
  });
});

describe('予測の品目ごとの補正', () => {
  it('「まだある」で予測が長くなる', () => {
    const base = tpl(emptyData());
    const soy = base.items.find((i) => i.name === 'しょうゆ')!;
    const h = (day: string) => ({ id: day, itemId: soy.id, itemName: 'しょうゆ', change: 1, reason: 'purchase' as const, at: `${day}T10:00:00.000Z` });
    const d = { ...base, history: [h('2026-11-01'), h('2026-11-11'), h('2026-11-21')] };
    const today = new Date('2026-12-01T10:00:00Z');
    const s = snoozePrediction(d, soy.id, today);
    const item = s.items.find((i) => i.id === soy.id)!;
    expect(predict(item, s.history, today)!.expectedDays).toBeCloseTo(11.5);
  });
});

import { setActor, updateShopping } from './model';
describe('誰が買ったか', () => {
  it('チェックした人と購入完了した人を分けて残す', () => {
    let d = tpl(emptyData());
    d = ats(d, d.items[0].id);
    setActor('しんじ');
    d = updateShopping(d, { ...d.shoppingList[0], checked: true });
    setActor('はなこ');
    const out = cp(d);
    setActor(undefined);
    expect(d.shoppingList[0].checkedBy).toBe('しんじ');
    expect(out.history[0].checkedBy).toBe('しんじ');
    expect(out.history[0].by).toBe('はなこ');
  });
});

describe('同じ品目を2人で同時に増減', () => {
  it('両方の増減が足し合わされる（後勝ちで1つ消えない）', () => {
    const base = tpl(emptyData());
    const milk = base.items.find((i) => i.name === '牛乳')!;
    const set = (d: typeof base, q: number, t: string) => ({ ...d, items: d.items.map((i) => (i.id === milk.id ? { ...i, quantity: q, updatedAt: t } : i)) });
    const b = set(base, 2, '2026-12-01T00:00:00Z');
    const local = set(b, 3, '2026-12-02T00:00:01Z'); // 自分 +1
    const remote = set(b, 1, '2026-12-02T00:00:00Z'); // 家族 -1
    expect(merge2(local, remote, b).items.find((i) => i.id === milk.id)!.quantity).toBe(2);
    expect(merge2(set(b, 4, 'z'), set(b, 3, 'y'), b).items.find((i) => i.id === milk.id)!.quantity).toBe(5);
    // 片方だけ変えたときは普通に後勝ち
    expect(merge2(b, set(b, 7, 'z'), b).items.find((i) => i.id === milk.id)!.quantity).toBe(7);
  });
});

import { chooseBase } from './model';
describe('同時増減の組み合わせと再試行', () => {
  const base0 = tpl(emptyData());
  const milk = base0.items.find((i) => i.name === '牛乳')!;
  const set = (d: typeof base0, q: number, t: string) => ({ ...d, items: d.items.map((i) => (i.id === milk.id ? { ...i, quantity: q, updatedAt: t } : i)) });
  const q = (d: typeof base0) => d.items.find((i) => i.id === milk.id)!.quantity;
  const b = set(base0, 5, '2026-12-01T00:00:00Z');
  it('A+2・B−1 → +1', () => {
    expect(q(merge2(set(b, 7, '2026-12-02T01:00:00Z'), set(b, 4, '2026-12-02T00:00:00Z'), b))).toBe(6);
  });
  it('書き込みが届いたのに応答が返らず再試行しても、二重に足されない', () => {
    const mine = { ...set(b, 6, '2026-12-02T01:00:00Z'), applied: { devA: 'm1' } }; // A が +1 して書き込み（応答なし）
    const pending = { mark: 'm1', data: mine };
    // ドライブには A の書き込みが届いている。手元も同じ
    expect(q(merge2(mine, mine, chooseBase(mine, 'devA', b, pending)))).toBe(6);
    // その後 B が A の書き込みを取り込んだ上で −1（4ではなく5）
    const remote = { ...set(mine, 5, '2026-12-02T02:00:00Z'), applied: { devA: 'm1', devB: 'x' } };
    // A はさらに手元で +1（7）
    const local = set(mine, 7, '2026-12-02T03:00:00Z');
    expect(q(merge2(local, remote, chooseBase(remote, 'devA', b, pending)))).toBe(6);
  });
  it('書き込みが届いていなければ、前回の基準のまま', () => {
    const mine = { ...set(b, 6, 'z'), applied: { devA: 'm1' } };
    const remote = { ...set(b, 4, 'y'), applied: {} };
    expect(chooseBase(remote, 'devA', b, { mark: 'm1', data: mine })).toBe(b);
    expect(q(merge2(mine, remote, b))).toBe(5);
  });
  it('オフライン中に双方が別の品目を変えても両方残る', () => {
    const egg = base0.items.find((i) => i.name === '卵')!;
    const local = set(b, 6, 'z');
    const remote = { ...b, items: b.items.map((i) => (i.id === egg.id ? { ...i, quantity: 3, updatedAt: 'y' } : i)) };
    const m = merge2(local, remote, b);
    expect(q(m)).toBe(6);
    expect(m.items.find((i) => i.id === egg.id)!.quantity).toBe(3);
  });
});
