import type { ReactNode } from 'react';
import type { StockData } from '../model';

/** label を渡すと、画面下に「取り消す」を出す */
export type Update = (fn: (d: StockData) => StockData, label?: string) => void;
export type TabProps = { data: StockData; update: Update };

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="閉じる">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const UNITS = ['個', '本', '袋', '箱', 'パック', '枚', 'ロール', 'kg', 'g', 'L', 'ml'];

export const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
export const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const yen = (n?: number) => (n == null ? '' : `¥${n.toLocaleString('ja-JP')}`);

export function ShopSelect({ data, value, onChange, allowNone = true }: { data: StockData; value?: string; onChange: (v?: string) => void; allowNone?: boolean }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      {allowNone && <option value="">店を指定しない</option>}
      {data.shops.map((s) => (
        <option key={s.id} value={s.id}>{s.name}</option>
      ))}
    </select>
  );
}
