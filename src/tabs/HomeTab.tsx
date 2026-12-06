import { useState } from 'react';
import { AiSheet } from './AiSheet';
import type { AiKind } from '../ai';
import { isRough, level, shortage, sortItems, summary } from '../model';
import { fmtDate, fmtNum, yen, type TabProps } from './common';

export function HomeTab({ data, update, go }: TabProps & { go: (t: 'inventory' | 'shopping' | 'history') => void }) {
  const s = summary(data);
  const short = sortItems(data.items.filter((i) => level(i) !== 'ok'), 'shortage', data).slice(0, 8);
  const inList = new Set(data.shoppingList.map((x) => x.itemId));
  const recent = data.history.filter((h) => h.reason === 'purchase').slice(0, 5);
  const shopName = (id?: string) => data.shops.find((x) => x.id === id)?.name;
  const unit = (id: string) => data.items.find((i) => i.id === id)?.unit ?? '';
  const [ai, setAi] = useState<AiKind | null>(null);
  const total = s.out + s.low + s.ok;
  const touched = new Set(data.history.map((h) => h.itemId));
  const unset = data.items.filter((i) => i.quantity === 0 && !touched.has(i.id)).length;

  return (
    <section>
      <header className="page-head"><h1>ホーム</h1></header>

      {unset > 5 && (
        <div className="callout info">
          <span>まず在庫画面で、今ある数を＋で入れていきましょう。</span>
          <button className="btn small" onClick={() => go('inventory')}>在庫へ</button>
        </div>
      )}

      <div className="stats">
        <button className="stat red" onClick={() => go('inventory')}>
          <span className="stat-num">{s.out + s.low}</span>
          <span className="stat-label">足りない</span>
          <span className="stat-sub">なし {s.out}・少ない {s.low}</span>
        </button>
        <button className="stat" onClick={() => go('shopping')}>
          <span className="stat-num">{s.shopping}</span>
          <span className="stat-label">買い物リスト</span>
          <span className="stat-sub">件</span>
        </button>
        <button className="stat" onClick={() => go('history')}>
          <span className="stat-num small">{s.monthSpend ? yen(s.monthSpend) : '—'}</span>
          <span className="stat-label">今月の購入</span>
          <span className="stat-sub">{s.monthCount} 回（金額は入力分）</span>
        </button>
      </div>

      {total > 0 && (
        <div className="balance" aria-label={`十分 ${s.ok}、少ない ${s.low}、なし ${s.out}`}>
          <span className="ok" style={{ flex: s.ok }} />
          <span className="low" style={{ flex: s.low }} />
          <span className="out" style={{ flex: s.out }} />
        </div>
      )}

      <div className="card ai-card">
        <div className="card-head"><h2>✨ AIにおまかせ入力</h2></div>
        <p className="hint">レシートの写真や冷蔵庫の写真を、いつも使っているAIに見せるだけ。在庫と購入履歴への反映はアプリがやります。</p>
        <div className="actions left">
          <button className="btn primary" onClick={() => setAi('receipt')}>レシートを読む</button>
          <button className="btn" onClick={() => setAi('setup')}>家にある物を登録</button>
        </div>
      </div>
      {ai && <AiSheet data={data} update={update} initial={ai} onClose={() => setAi(null)} onDone={(k) => go(k === 'receipt' ? 'history' : 'inventory')} />}

      <div className="card">
        <div className="card-head"><h2>今日やること</h2><button className="link" onClick={() => go('inventory')}>在庫を見る</button></div>
        {short.length === 0 ? <p className="hint">切れそうな物はありません。</p> : (
          <ul className="simple">
            {short.map((i) => (
              <li key={i.id}><span className={`dot ${level(i)}`} />{i.name}{level(i) === 'out' ? 'が切れています' : 'がもうすぐ切れます'}<span className="right">{inList.has(i.id) ? '🛒済' : isRough(i) ? '' : `あと ${fmtNum(shortage(i) || 1)}${i.unit}`}</span></li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <div className="card-head"><h2>最近の購入</h2><button className="link" onClick={() => go('history')}>履歴へ</button></div>
        {recent.length === 0 ? <p className="hint">買い物リストで「購入完了」を押すと、ここに記録されます。</p> : (
          <ul className="simple">
            {recent.map((h) => (
              <li key={h.id}><span className="when">{fmtDate(h.at)}</span>{h.itemName} ＋{fmtNum(h.change)}{unit(h.itemId)}<span className="right">{shopName(h.shopId) ?? ''} {yen(h.price)}</span></li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
