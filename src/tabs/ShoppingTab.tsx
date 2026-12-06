import { useState } from 'react';
import { AiSheet } from './AiSheet';
import { addFreeShopping, addShortMatchingToShopping, addToShopping, completePurchase, defaultDecision, findCandidates, needsDecision, type StockDecision, isEmptyFilter, level, matchItem, matchShopping, removeShopping, updateShopping, type Filter, type ShoppingEntry } from '../model';
import { FilterBar } from './FilterBar';
import { fmtNum, Sheet, ShopSelect, type TabProps } from './common';

export function ShoppingTab({ data, update }: TabProps) {
  const [name, setName] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [ai, setAi] = useState(false);
  const candidates = findCandidates(data.items, name);
  const [byShop, setByShop] = useState(true);
  const [filter, setFilter] = useState<Filter>({});
  const visible = data.shoppingList.filter((s) => matchShopping(s, data.items, filter));
  const inList = new Set(data.shoppingList.map((s) => s.itemId));
  const addable = isEmptyFilter(filter) ? 0 : data.items.filter((i) => level(i) !== 'ok' && matchItem(i, filter) && !inList.has(i.id)).length;
  const checked = data.shoppingList.filter((s) => s.checked).length;
  const set = (s: ShoppingEntry, p: Partial<ShoppingEntry>) => update((d) => updateShopping(d, { ...s, ...p }));

  const groups = new Map<string, ShoppingEntry[]>();
  for (const s of visible) {
    const k = byShop ? data.shops.find((x) => x.id === s.shopId)?.name ?? '店の指定なし' : '';
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }

  return (
    <section>
      <header className="page-head">
        <h1>買い物リスト</h1>
        <label className="toggle"><input type="checkbox" checked={byShop} onChange={(e) => setByShop(e.target.checked)} /> 店ごと</label>
      </header>
      <button className="btn small ai-entry" onClick={() => setAi(true)}>✨ レシートをAIで読んで反映</button>
      {ai && <AiSheet data={data} update={update} initial="receipt" onClose={() => setAi(false)} />}

      <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { update((d) => addFreeShopping(d, name.trim(), 1, '個')); setName(''); } }}>
        <input placeholder="買う物を追加（自由に書けます）" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" type="submit">追加</button>
      </form>
      {candidates.length > 0 && (
        <div className="suggest" aria-label="在庫の品目から選ぶ">
          <span className="hint">在庫の品目から：</span>
          {candidates.map((i) => (
            <button key={i.id} className="chip" disabled={inList.has(i.id)} onClick={() => { update((d) => addToShopping(d, i.id), `${i.name}を買い物リストに入れました`); setName(''); }}>
              {inList.has(i.id) ? '✓ ' : '＋ '}{i.name}
            </button>
          ))}
        </div>
      )}

      <FilterBar data={data} update={update} filter={filter} setFilter={setFilter} showShort={false} />
      {addable > 0 && (
        <div className="callout">
          <span>この条件で足りない物があと <b>{addable}</b> 件あります</span>
          <button className="btn small" onClick={() => update((d) => addShortMatchingToShopping(d, filter), '足りない物をリストに入れました')}>リストに追加</button>
        </div>
      )}

      {data.shoppingList.length === 0 ? (
        <div className="empty"><p>買い物リストは空です。</p><p>在庫画面の「まとめて買い物リストへ」で不足分を入れられます。</p></div>
      ) : (
        visible.length === 0 ? <p className="empty">この条件に合う買い物はありません。</p> :
        [...groups.entries()].map(([g, list]) => (
          <div key={g}>
            {g && <div className="group">{g}</div>}
            <ul className="list">
              {list.map((s) => (
                <li key={s.id} className={`row shop-row ${s.checked ? 'done' : ''}`}>
                  <label className="check">
                    <input type="checkbox" checked={s.checked} onChange={(e) => set(s, { checked: e.target.checked })} aria-label={`${s.name}をカゴに入れた`} />
                    <span className="name">{s.name}</span>
                    {!s.itemId && <span className="free-badge">メモ</span>}
                    {s.checked && s.checkedBy && <span className="by-badge">✓ {s.checkedBy}</span>}
                  </label>
                  <div className="shop-fields">
                    <span className="stepper small">
                      <button type="button" aria-label="数を減らす" onClick={() => set(s, { quantity: Math.max(1, s.quantity - 1) })}>−</button>
                      <span className="qty">{fmtNum(s.quantity)}<small>{s.unit}</small></span>
                      <button type="button" aria-label="数を増やす" onClick={() => set(s, { quantity: s.quantity + 1 })}>＋</button>
                    </span>
                    <ShopSelect data={data} value={s.shopId} onChange={(v) => set(s, { shopId: v })} />
                    <input className="price" type="number" inputMode="numeric" placeholder="金額" value={s.price ?? ''} onChange={(e) => set(s, { price: e.target.value === '' ? undefined : Number(e.target.value) })} aria-label="金額（任意）" />
                    <button type="button" className="icon-btn" aria-label={`${s.name}をリストから外す`} onClick={() => update((d) => removeShopping(d, s.id), `${s.name}をリストから外しました`)}>✕</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      {data.shoppingList.length > 0 && (
        <div className="bottom-bar">
          <span>{checked} / {data.shoppingList.length} 件をカゴに入れた</span>
          <button className="btn primary" disabled={checked === 0} onClick={() => (needsDecision(data).length ? setReviewing(true) : update((d) => completePurchase(d), `${checked}品を在庫と履歴に反映しました`))}>購入完了（在庫に反映）</button>
        </div>
      )}
      {reviewing && <ReviewSheet tab={{ data, update }} onClose={() => setReviewing(false)} />}
    </section>
  );
}

/** 購入完了の前に、在庫の品目にひもづいていない物の扱いを決める */
function ReviewSheet({ tab: { data, update }, onClose }: { tab: TabProps; onClose: () => void }) {
  const rows = needsDecision(data);
  const [dec, setDec] = useState<Record<string, StockDecision>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, defaultDecision(data.items, r)])),
  );
  const val = (d: StockDecision) => (d.action === 'link' ? `link:${d.itemId}` : d.action);
  const parse = (v: string): StockDecision => (v.startsWith('link:') ? { action: 'link', itemId: v.slice(5) } : { action: v as 'new' | 'skip' });

  return (
    <Sheet title="在庫への反映を確認" onClose={onClose}>
      <p className="hint">在庫の品目にひもづいていない物があります。それぞれの扱いを選んでください。どれを選んでも、購入履歴と支出には残ります。</p>
      <ul className="review">
        {rows.map((r) => {
          const cands = findCandidates(data.items, r.name);
          return (
            <li key={r.id}>
              <span className="name">{r.name} <small>×{fmtNum(r.quantity)}{r.unit}</small></span>
              <select value={val(dec[r.id])} onChange={(e) => setDec({ ...dec, [r.id]: parse(e.target.value) })} aria-label={`${r.name}の扱い`}>
                {cands.map((c) => <option key={c.id} value={`link:${c.id}`}>「{c.name}」に足す</option>)}
                <option value="new">新しく在庫に登録</option>
                <option value="skip">在庫に入れない（その場限り）</option>
              </select>
            </li>
          );
        })}
      </ul>
      <div className="actions">
        <button className="btn ghost" onClick={onClose}>戻る</button>
        <button className="btn primary" onClick={() => { update((d) => completePurchase(d, dec), '購入を在庫と履歴に反映しました'); onClose(); }}>購入完了</button>
      </div>
    </Sheet>
  );
}
