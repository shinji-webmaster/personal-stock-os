import { useMemo, useState } from 'react';
import { FilterBar } from './FilterBar';
import {
  addShortMatchingToShopping, addTag, addToShopping, guessDefaults, matchItem, type Filter, changeQuantity, deleteItem, fillRatio, lastPrice, lastShopId,
  isRough, level, recordLoss, searchItem, newId, ROUGH, ROUGH_LABEL, setRough, shortage, sortItems, upsertItem, urlsIn, type Item, type Level, type SortMode,
} from '../model';
import { fmtNum, Sheet, ShopSelect, UNITS, yen, type TabProps } from './common';

const SORTS: { id: SortMode; label: string }[] = [
  { id: 'shortage', label: '足りない順' },
  { id: 'category', label: 'カテゴリ' },
  { id: 'shop', label: 'よく買う店' },
  { id: 'name', label: '名前' },
];

const LEVEL_LABEL = { out: 'なし', low: '少ない', ok: '十分' } as const;
const ROUGH_ORDER: Level[] = ['ok', 'low', 'out'];

export function InventoryTab({ data, update, goShopping }: TabProps & { goShopping: () => void }) {
  const [sort, setSort] = useState<SortMode>('shortage');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Item | null>(null);
  const [filter, setFilter] = useState<Filter>({});

  const sorted = useMemo(() => {
    const list = data.items.filter((i) => searchItem(i, query, data.tags) && matchItem(i, filter));
    return sortItems(list, sort, data);
  }, [data, sort, query, filter]);

  const groupKey = (i: Item) =>
    sort === 'category'
      ? data.categories.find((c) => c.id === i.categoryId)?.name ?? '未分類'
      : sort === 'shop'
        ? data.shops.find((s) => s.id === i.preferredShopId)?.name ?? '店の指定なし'
        : sort === 'shortage'
          ? level(i) === 'ok' ? '足りている' : '買い足しが必要'
          : '';

  const shortItems = data.items.filter((i) => level(i) !== 'ok' && matchItem(i, filter));
  const inList = new Set(data.shoppingList.map((s) => s.itemId));
  const notInList = shortItems.filter((i) => !inList.has(i.id)).length;

  let lastGroup = '';
  return (
    <section>
      <header className="page-head">
        <h1>在庫</h1>
        <input className="search" placeholder="品名・よみ・メモで探す" value={query} onChange={(e) => setQuery(e.target.value)} />
      </header>

      <div className="chips" role="tablist" aria-label="並び替え">
        {SORTS.map((s) => (
          <button key={s.id} role="tab" aria-selected={sort === s.id} className={`chip ${sort === s.id ? 'on' : ''}`} onClick={() => setSort(s.id)}>
            {s.label}
          </button>
        ))}
      </div>

      <FilterBar data={data} update={update} filter={filter} setFilter={setFilter} />

      {notInList > 0 && (
        <div className="callout">
          <span>買い足しが必要な品目が <b>{notInList}</b> 件あります</span>
          <button className="btn small" onClick={() => { update((d) => addShortMatchingToShopping(d, filter), '足りない物を買い物リストに入れました'); goShopping(); }}>まとめて買い物リストへ</button>
        </div>
      )}

      {data.items.length > 0 && sorted.length === 0 && <p className="empty">条件に合う品目がありません。</p>}
      {data.items.length === 0 ? (
        <div className="empty">
          <p>まだ品目がありません。</p>
          <p>右下の「＋」から、家にある物を登録してください。</p>
        </div>
      ) : (
        <ul className="list">
          {sorted.map((i) => {
            const g = groupKey(i);
            const head = g && g !== lastGroup ? <li className="group" key={`g-${g}`}>{g}</li> : null;
            lastGroup = g;
            const lv = level(i);
            return [
              head,
              <li key={i.id} className={`row lv-${lv}`}>
                <button className="row-main" onClick={() => setEditing(i)}>
                  <span className="name">{i.name}</span>
                  <span className="gauge" aria-hidden><span style={{ width: `${fillRatio(i) * 100}%` }} /></span>
                  <span className="sub">
                    <span className={`pill ${lv}`}>{isRough(i) ? ROUGH_LABEL[lv] : LEVEL_LABEL[lv]}</span>
                    {!isRough(i) && i.threshold > 0 && <> 目安 {fmtNum(i.threshold)}{i.unit}</>}
                    {shortage(i) > 0 && <> ・あと {fmtNum(shortage(i))}{i.unit}</>}
                    {inList.has(i.id) && <> ・🛒済</>}
                    {i.tagIds?.map((t) => { const n = data.tags.find((x) => x.id === t)?.name; return n ? <span key={t} className="mini-tag">#{n}</span> : null; })}
                  </span>
                </button>
                {isRough(i) ? (
                  <div className="rough" role="radiogroup" aria-label={`${i.name}の残り具合`}>
                    {ROUGH_ORDER.map((l) => (
                      <button key={l} role="radio" aria-checked={lv === l} className={`r-${l} ${lv === l ? 'on' : ''}`} onClick={() => update((d) => setRough(d, i.id, l), `${i.name}を「${ROUGH_LABEL[l]}」にしました`)}>{ROUGH_LABEL[l]}</button>
                    ))}
                  </div>
                ) : (
                <div className="stepper">
                  <button aria-label={`${i.name}を1減らす`} onClick={() => update((d) => changeQuantity(d, i.id, -1), `${i.name}を1減らしました`)}>−</button>
                  <span className="qty">{fmtNum(i.quantity)}<small>{i.unit}</small></span>
                  <button aria-label={`${i.name}を1増やす`} onClick={() => update((d) => changeQuantity(d, i.id, 1), `${i.name}を1増やしました`)}>＋</button>
                </div>
                )}
              </li>,
            ];
          })}
        </ul>
      )}

      <button className="fab" aria-label="品目を追加" onClick={() => setEditing({ id: '', name: '', quantity: 1, unit: '個', threshold: 1, updatedAt: '' })}>＋</button>

      {editing && (
        <ItemSheet
          key={editing.id || 'new'}
          item={editing}
          tab={{ data, update }}
          inList={inList.has(editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function ItemSheet({ item, tab: { data, update }, inList, onClose }: { item: Item; tab: TabProps; inList: boolean; onClose: () => void }) {
  const [f, setF] = useState<Item>(item);
  const [loss, setLoss] = useState<{ qty: number; note: string } | null>(null);
  const isNew = !item.id;
  const [catAuto, setCatAuto] = useState(isNew && !item.categoryId);
  const [autoRest, setAutoRest] = useState(isNew);
  const shopName = (id?: string) => data.shops.find((s) => s.id === id)?.name;
  const last = isNew ? undefined : lastShopId(data.history, item.id);
  const price = isNew ? undefined : lastPrice(data.history, item.id);
  const recent = data.history.filter((h) => h.itemId === item.id && h.reason === 'purchase').slice(0, 5);

  const save = () => {
    if (!f.name.trim()) return;
    update((d) => upsertItem(d, { ...f, id: f.id || newId(), name: f.name.trim() }), isNew ? `「${f.name.trim()}」を登録しました` : undefined);
    onClose();
  };

  return (
    <Sheet title={isNew ? '品目を追加' : '品目を編集'} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="two name-row">
          <label>品名<input autoFocus={isNew} value={f.name} onChange={(e) => {
            const name = e.target.value;
            if (!catAuto && !autoRest) { setF({ ...f, name }); return; }
            const g = guessDefaults(name, data);
            setF({
              ...f, name,
              ...(catAuto ? { categoryId: g.categoryId } : {}),
              ...(autoRest ? { unit: g.unit ?? '個', mode: g.mode ?? 'count', quantity: g.mode === 'rough' ? ROUGH.ok : f.mode === 'rough' ? 1 : f.quantity } : {}),
            });
          }} placeholder="例: 粗塩" required /></label>
          <label>よみ（検索用・任意）<input value={f.reading ?? ''} onChange={(e) => setF({ ...f, reading: e.target.value || undefined })} placeholder="例: あらじお" /></label>
        </div>
        <div className="seg" role="radiogroup" aria-label="管理のしかた">
          <button type="button" role="radio" aria-checked={!isRough(f)} className={!isRough(f) ? 'on' : ''} onClick={() => { setAutoRest(false); setF({ ...f, mode: 'count', quantity: isRough(f) ? 0 : f.quantity }); }}>数で管理</button>
          <button type="button" role="radio" aria-checked={isRough(f)} className={isRough(f) ? 'on' : ''} onClick={() => { setAutoRest(false); setF({ ...f, mode: 'rough', quantity: ROUGH.ok }); }}>ざっくり管理</button>
        </div>
        {isRough(f) ? (
          <>
            <div className="rough wide" role="radiogroup" aria-label="今の残り具合">
              {ROUGH_ORDER.map((l) => (
                <button type="button" key={l} role="radio" aria-checked={level(f) === l} className={`r-${l} ${level(f) === l ? 'on' : ''}`} onClick={() => setF({ ...f, quantity: ROUGH[l] })}>{ROUGH_LABEL[l]}</button>
              ))}
            </div>
            <p className="hint">調味料や洗剤など、数えにくい物向け。「もうすぐ」「なし」で買い足しが必要になります。</p>
          </>
        ) : (
        <>
        <div className="two">
          <label>今ある数<input type="number" inputMode="decimal" min={0} step="any" value={f.quantity} onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })} /></label>
          <label>単位
            <input list="units" value={f.unit} onChange={(e) => { setAutoRest(false); setF({ ...f, unit: e.target.value }); }} />
            <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </label>
        </div>
        <label>これを下回ったら買う<input type="number" inputMode="decimal" min={0} step="any" value={f.threshold} onChange={(e) => setF({ ...f, threshold: Number(e.target.value) })} /></label>
        </>
        )}
        <div className="field">
          <span className="field-label">カテゴリ{catAuto && f.categoryId ? <small className="auto">（品名から自動）</small> : null}</span>
          <div className="chips wrap" role="radiogroup" aria-label="カテゴリ">
            {data.categories.map((c) => (
              <button type="button" key={c.id} role="radio" aria-checked={f.categoryId === c.id} className={`chip ${f.categoryId === c.id ? 'on' : ''}`}
                onClick={() => { setCatAuto(false); setF({ ...f, categoryId: f.categoryId === c.id ? undefined : c.id }); }}>{c.name}</button>
            ))}
          </div>
        </div>
        <details className="more" open={!isNew && !!(f.preferredShopId || f.tagIds?.length || f.memo)}>
          <summary>店・タグ・メモ（任意）</summary>
        <label>よく買う店<ShopSelect data={data} value={f.preferredShopId} onChange={(v) => setF({ ...f, preferredShopId: v })} /></label>
        <TagPicker data={data} value={f.tagIds ?? []} onChange={(tagIds) => setF({ ...f, tagIds })} onCreate={(name) => {
          let id = '';
          update((d) => { const r = addTag(d, name); id = r.id; return r.data; });
          return id;
        }} />
        <label>メモ<input value={f.memo ?? ''} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder="銘柄やサイズ、いつも買うページのURLなど" /></label>
        </details>
        {urlsIn(f.memo).map((u) => (
          <a key={u} className="memo-link" href={u} target="_blank" rel="noopener noreferrer">購入ページを開く ↗ <small>{new URL(u).hostname}</small></a>
        ))}

        {!isNew && (last || price != null) && (
          <p className="hint">前回: {shopName(last) ?? '店不明'} {yen(price)}</p>
        )}
        {recent.length > 0 && (
          <ul className="mini-history">
            {recent.map((h) => (
              <li key={h.id}>{h.at.slice(0, 10)} ＋{fmtNum(h.change)}{item.unit} {shopName(h.shopId) ?? ''} {yen(h.price)}</li>
            ))}
          </ul>
        )}

        {!isNew && loss && (
          <div className="loss-box">
            <b>なくした・こわした</b>
            <div className="two">
              {!isRough(item) && <label>数（{item.unit}）<input type="number" inputMode="decimal" min={0} step="any" value={loss.qty} onChange={(e) => setLoss({ ...loss, qty: Number(e.target.value) })} /></label>}
              <label>メモ（任意）<input value={loss.note} onChange={(e) => setLoss({ ...loss, note: e.target.value })} placeholder="例: 落として割った" /></label>
            </div>
            <p className="hint">{isRough(item) ? '「なし」になり、履歴に残ります。' : '在庫から減らして、履歴に残します。'}</p>
            <div className="actions">
              <button type="button" className="btn ghost small" onClick={() => setLoss(null)}>やめる</button>
              <button type="button" className="btn small primary" onClick={() => { update((d) => recordLoss(d, item.id, loss.qty || 1, loss.note || undefined), `${item.name}の「なくした・こわした」を記録しました`); onClose(); }}>記録する</button>
            </div>
          </div>
        )}
        <div className="actions">
          {!isNew && !loss && item.quantity > 0 && (
            <button type="button" className="btn ghost" onClick={() => setLoss({ qty: 1, note: '' })}>なくした・こわした</button>
          )}
          {!isNew && (
            <button type="button" className="btn danger ghost" onClick={() => { update((d) => deleteItem(d, item.id), `「${item.name}」を削除しました`); onClose(); }}>削除</button>
          )}
          {!isNew && !inList && (
            <button type="button" className="btn ghost" onClick={() => { update((d) => addToShopping(d, item.id), `${item.name}を買い物リストに入れました`); onClose(); }}>買い物リストへ</button>
          )}
          <button type="submit" className="btn primary">保存</button>
        </div>
      </form>
    </Sheet>
  );
}

function TagPicker({ data, value, onChange, onCreate }: { data: TabProps['data']; value: string[]; onChange: (v: string[]) => void; onCreate: (name: string) => string }) {
  const [name, setName] = useState('');
  return (
    <div className="fgroup">
      <span className="flabel">タグ（季節・まとめ買いなど）</span>
      <div className="chips wrap">
        {data.tags.map((t) => (
          <button type="button" key={t.id} className={`chip ${value.includes(t.id) ? 'on' : ''}`} onClick={() => onChange(value.includes(t.id) ? value.filter((x) => x !== t.id) : [...value, t.id])}>#{t.name}</button>
        ))}
        <span className="tag-new">
          <input placeholder="新しいタグ" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(); }
          }} />
          <button type="button" className="btn small" disabled={!name.trim()} onClick={add}>追加</button>
        </span>
      </div>
    </div>
  );
  function add() {
    const id = onCreate(name.trim());
    if (id && !value.includes(id)) onChange([...value, id]);
    setName('');
  }
}
