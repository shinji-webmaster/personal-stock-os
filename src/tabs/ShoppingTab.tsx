import { useState } from 'react';
import { addFreeShopping, completePurchase, removeShopping, updateShopping, type ShoppingEntry } from '../model';
import { fmtNum, ShopSelect, type TabProps } from './common';

export function ShoppingTab({ data, update }: TabProps) {
  const [name, setName] = useState('');
  const [byShop, setByShop] = useState(true);
  const checked = data.shoppingList.filter((s) => s.checked).length;
  const set = (s: ShoppingEntry, p: Partial<ShoppingEntry>) => update((d) => updateShopping(d, { ...s, ...p }));

  const groups = new Map<string, ShoppingEntry[]>();
  for (const s of data.shoppingList) {
    const k = byShop ? data.shops.find((x) => x.id === s.shopId)?.name ?? '店の指定なし' : '';
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }

  return (
    <section>
      <header className="page-head">
        <h1>買い物リスト</h1>
        <label className="toggle"><input type="checkbox" checked={byShop} onChange={(e) => setByShop(e.target.checked)} /> 店ごと</label>
      </header>

      <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { update((d) => addFreeShopping(d, name.trim(), 1, '個')); setName(''); } }}>
        <input placeholder="買う物を追加（在庫にない物も可）" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" type="submit">追加</button>
      </form>

      {data.shoppingList.length === 0 ? (
        <div className="empty"><p>買い物リストは空です。</p><p>在庫画面の「まとめて買い物リストへ」で不足分を入れられます。</p></div>
      ) : (
        [...groups.entries()].map(([g, list]) => (
          <div key={g}>
            {g && <div className="group">{g}</div>}
            <ul className="list">
              {list.map((s) => (
                <li key={s.id} className={`row shop-row ${s.checked ? 'done' : ''}`}>
                  <label className="check">
                    <input type="checkbox" checked={s.checked} onChange={(e) => set(s, { checked: e.target.checked })} aria-label={`${s.name}をカゴに入れた`} />
                    <span className="name">{s.name}</span>
                  </label>
                  <div className="shop-fields">
                    <span className="stepper small">
                      <button type="button" aria-label="数を減らす" onClick={() => set(s, { quantity: Math.max(1, s.quantity - 1) })}>−</button>
                      <span className="qty">{fmtNum(s.quantity)}<small>{s.unit}</small></span>
                      <button type="button" aria-label="数を増やす" onClick={() => set(s, { quantity: s.quantity + 1 })}>＋</button>
                    </span>
                    <ShopSelect data={data} value={s.shopId} onChange={(v) => set(s, { shopId: v })} />
                    <input className="price" type="number" inputMode="numeric" placeholder="金額" value={s.price ?? ''} onChange={(e) => set(s, { price: e.target.value === '' ? undefined : Number(e.target.value) })} aria-label="金額（任意）" />
                    <button type="button" className="icon-btn" aria-label={`${s.name}をリストから外す`} onClick={() => update((d) => removeShopping(d, s.id))}>✕</button>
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
          <button className="btn primary" disabled={checked === 0} onClick={() => update(completePurchase)}>購入完了（在庫に反映）</button>
        </div>
      )}
    </section>
  );
}
