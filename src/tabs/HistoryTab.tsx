import { useState } from 'react';
import { fmtDate, fmtNum, yen } from './common';
import type { StockData } from '../model';

const REASON = { purchase: '購入', use: '使用', adjust: '調整' } as const;

export function HistoryTab({ data }: { data: StockData }) {
  const [onlyPurchase, setOnlyPurchase] = useState(true);
  const list = data.history.filter((h) => !onlyPurchase || h.reason === 'purchase').slice(0, 300);
  const shopName = (id?: string) => data.shops.find((s) => s.id === id)?.name;
  const unit = (id: string) => data.items.find((i) => i.id === id)?.unit ?? '';
  const monthTotal = data.history
    .filter((h) => h.reason === 'purchase' && h.price != null && h.at.slice(0, 7) === new Date().toISOString().slice(0, 7))
    .reduce((a, h) => a + (h.price ?? 0), 0);

  return (
    <section>
      <header className="page-head">
        <h1>履歴</h1>
        <label className="toggle"><input type="checkbox" checked={onlyPurchase} onChange={(e) => setOnlyPurchase(e.target.checked)} /> 購入のみ</label>
      </header>
      {monthTotal > 0 && <p className="hint">今月の購入金額（入力分）: <b>{yen(monthTotal)}</b></p>}
      {list.length === 0 ? (
        <div className="empty"><p>まだ履歴がありません。</p></div>
      ) : (
        <ul className="list">
          {list.map((h) => (
            <li key={h.id} className="row hist">
              <span className="when">{fmtDate(h.at)}</span>
              <span className="name">{h.itemName}</span>
              <span className={`chg ${h.change > 0 ? 'plus' : 'minus'}`}>{h.change > 0 ? '＋' : '−'}{fmtNum(Math.abs(h.change))}{h.unit ?? unit(h.itemId)}</span>
              <span className="sub">{REASON[h.reason]}{!h.itemId ? '（在庫外）' : ''}{shopName(h.shopId) ? ` ・${shopName(h.shopId)}` : ''} {yen(h.price)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
