import { useState } from 'react';
import { deleteHistory, editHistory, REASON_LABEL, type HistoryEntry, type HistoryReason } from '../model';
import { fmtDate, fmtNum, Sheet, ShopSelect, yen, type TabProps } from './common';

type Kind = 'all' | HistoryReason;
const KINDS: { id: Kind; label: string }[] = [
  { id: 'purchase', label: '購入' },
  { id: 'loss', label: 'なくした・こわした' },
  { id: 'all', label: 'すべて' },
];

export function HistoryTab({ data, update }: TabProps) {
  const [kind, setKind] = useState<Kind>('purchase');
  const [editing, setEditing] = useState<HistoryEntry | null>(null);
  const list = data.history.filter((h) => kind === 'all' || h.reason === kind).slice(0, 300);
  const shopName = (id?: string) => data.shops.find((s) => s.id === id)?.name;
  const unit = (h: HistoryEntry) => h.unit ?? data.items.find((i) => i.id === h.itemId)?.unit ?? '';
  const ym = (iso: string) => { const x = new Date(iso); return x.getFullYear() * 12 + x.getMonth(); };
  const monthTotal = data.history
    .filter((h) => h.reason === 'purchase' && h.price != null && ym(h.at) === ym(new Date().toISOString()))
    .reduce((a, h) => a + (h.price ?? 0), 0);

  return (
    <section>
      <header className="page-head"><h1>履歴</h1></header>
      <div className="chips">
        {KINDS.map((k) => (
          <button key={k.id} className={`chip ${kind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}>{k.label}</button>
        ))}
      </div>
      {monthTotal > 0 && <p className="hint">今月の購入金額（入力分）: <b>{yen(monthTotal)}</b></p>}
      {list.length === 0 ? (
        <div className="empty"><p>まだ履歴がありません。</p></div>
      ) : (
        <>
          <p className="hint">行をタップすると、数量・店・金額の修正や削除ができます。</p>
          <ul className="list">
            {list.map((h) => (
              <li key={h.id}>
                <button className="row hist" onClick={() => setEditing(h)}>
                  <span className="when">{fmtDate(h.at)}</span>
                  <span className="name">{h.itemName}</span>
                  <span className={`chg ${h.change > 0 ? 'plus' : 'minus'}`}>{h.change > 0 ? '＋' : '−'}{fmtNum(Math.abs(h.change))}{unit(h)}</span>
                  <span className="sub">
                    {REASON_LABEL[h.reason]}{!h.itemId ? '（在庫外）' : ''}{shopName(h.shopId) ? ` ・${shopName(h.shopId)}` : ''}{h.by ? ` ・${h.by}` : ''}{h.checkedBy && h.checkedBy !== h.by ? `（カゴ: ${h.checkedBy}）` : ''} {yen(h.price)}
                    {h.note ? ` ・${h.note}` : ''}{h.edited ? ' ・修正済み' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {editing && <HistorySheet h={editing} tab={{ data, update }} unit={unit(editing)} onClose={() => setEditing(null)} />}
    </section>
  );
}

function HistorySheet({ h, tab: { data, update }, unit, onClose }: { h: HistoryEntry; tab: TabProps; unit: string; onClose: () => void }) {
  const sign = h.change < 0 ? -1 : 1;
  const [qty, setQty] = useState(Math.abs(h.change));
  const [shopId, setShopId] = useState(h.shopId);
  const [price, setPrice] = useState<number | undefined>(h.price);
  const [note, setNote] = useState(h.note ?? '');
  const [confirmDel, setConfirmDel] = useState(false);
  const item = data.items.find((i) => i.id === h.itemId);
  const affectsStock = !!item && item.mode !== 'rough';
  const isPurchase = h.reason === 'purchase';

  return (
    <Sheet title="履歴を修正" onClose={onClose}>
      <div className="form">
        <p><b>{h.itemName}</b> <span className="hint">{fmtDate(h.at)} ・{REASON_LABEL[h.reason]}</span></p>
        <label>数量（{unit}）<input type="number" inputMode="decimal" min={0} step="any" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
        {isPurchase && (
          <div className="two">
            <label>お店<ShopSelect data={data} value={shopId} onChange={setShopId} /></label>
            <label>金額<input type="number" inputMode="numeric" value={price ?? ''} onChange={(e) => setPrice(e.target.value === '' ? undefined : Number(e.target.value))} /></label>
          </div>
        )}
        <label>メモ<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="例: 1本割れていた" /></label>
        <p className="hint">
          {affectsStock ? '数量を変えると、在庫の数もその差だけ直ります。' : item ? 'ざっくり管理の品目なので、在庫の状態は変わりません。' : '在庫に入れていない購入なので、在庫は変わりません。'}
        </p>
        {confirmDel ? (
          <div className="callout">
            <span>この履歴を削除します。{affectsStock ? `在庫の数も ${sign > 0 ? '−' : '＋'}${fmtNum(Math.abs(h.change))}${unit} 戻ります。` : ''}</span>
            <span className="actions">
              <button type="button" className="btn small ghost" onClick={() => setConfirmDel(false)}>やめる</button>
              <button type="button" className="btn small danger" onClick={() => { update((d) => deleteHistory(d, h.id), '履歴を削除しました'); onClose(); }}>削除する</button>
            </span>
          </div>
        ) : (
          <div className="actions">
            <button type="button" className="btn danger ghost" onClick={() => setConfirmDel(true)}>削除</button>
            <button type="button" className="btn primary" onClick={() => {
              update((d) => editHistory(d, h.id, { change: sign * qty, shopId, price, note: note || undefined }));
              onClose();
            }}>保存</button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
