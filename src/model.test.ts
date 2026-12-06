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
