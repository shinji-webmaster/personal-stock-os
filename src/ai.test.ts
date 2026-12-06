import { describe, expect, it } from 'vitest';
import { applyReceipt, applySetup, buildPrompt, defaultReceiptDecision, parseAiResult } from './ai';
import { addFreeShopping, applyTemplate, emptyData, finishSetup } from './model';

const reply = (o: unknown) => `はい、読み取りました。\n\`\`\`json\n${JSON.stringify(o)}\n\`\`\`\nほかにありますか？`;

describe('AI 入力', () => {
  it('プロンプトに登録済みの品目名が入る', () => {
    const d = applyTemplate(emptyData());
    expect(buildPrompt('receipt', d)).toContain(d.items[0].name);
  });

  it('前後に文章がある返事からも JSON を読み、おかしな行は捨てる', () => {
    const r = parseAiResult(reply({ type: 'receipt', shop: 'A店', date: '2026-12-01', items: [{ name: '牛乳', quantity: '2', unit: '本', price: 476 }, { quantity: 1 }] }));
    expect(r.type).toBe('receipt');
    if (r.type !== 'receipt') return;
    expect(r.items).toEqual([{ name: '牛乳', quantity: 2, unit: '本', price: 476 }]);
    expect(r.date).toBe('2026-12-01');
    expect(() => parseAiResult('JSONなし')).toThrow();
  });

  it('最初の登録: 新規・カテゴリ自動作成・ざっくり管理', () => {
    const d = finishSetup(emptyData());
    const r = parseAiResult(reply({ type: 'setup', items: [{ name: '卵', quantity: 6, unit: '個', category: '冷蔵' }, { name: 'しょうゆ', mode: 'rough', level: 'low', unit: '本' }] }));
    if (r.type !== 'setup') throw new Error();
    const out = applySetup(d, r.items, []);
    expect(out.items.map((i) => i.name)).toEqual(['卵', 'しょうゆ']);
    expect(out.categories.some((c) => c.name === '冷蔵')).toBe(true);
    expect(out.items[1].mode).toBe('rough');
    // 2回目は同名を上書き
    const again = applySetup(out, [{ name: '卵', quantity: 3, unit: '個' }], []);
    expect(again.items.filter((i) => i.name === '卵')).toHaveLength(1);
    expect(again.items.find((i) => i.name === '卵')!.quantity).toBe(3);
  });

  it('レシート: 在庫に足し、日付と店で履歴に残し、買い物リストの同じ品目を消す', () => {
    let d = applyTemplate(emptyData());
    const milk = d.items.find((i) => i.name === '牛乳')!;
    d = { ...d, shoppingList: [{ id: 's1', itemId: milk.id, name: '牛乳', quantity: 1, unit: '本', checked: false, addedAt: d.updatedAt }] };
    d = addFreeShopping(d, '電池', 1, '個');
    const r = parseAiResult(reply({ type: 'receipt', shop: '駅前スーパー', date: '2026-12-01', items: [{ name: '牛乳', quantity: 2, unit: '本', price: 476 }, { name: 'ガム', quantity: 1, unit: '個', price: 100 }] }));
    if (r.type !== 'receipt') throw new Error();
    expect(defaultReceiptDecision(d, r.items[0])).toEqual({ action: 'link', itemId: milk.id });
    const out = applyReceipt(d, r, [defaultReceiptDecision(d, r.items[0]), { action: 'skip' }]);
    expect(out.items.find((i) => i.id === milk.id)!.quantity).toBe(milk.quantity + 2);
    expect(out.items.some((i) => i.name === 'ガム')).toBe(false);
    const shop = out.shops.find((s) => s.name === '駅前スーパー')!;
    const h = out.history.filter((x) => x.shopId === shop.id);
    expect(h).toHaveLength(2);
    expect(h[0].at.startsWith('2026-12-01')).toBe(true);
    expect(out.shoppingList.map((s) => s.name)).toEqual(['電池']);
  });
});
