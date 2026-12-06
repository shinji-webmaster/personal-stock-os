import { useState } from 'react';
import { AiSheet } from './AiSheet';
import type { AiKind } from '../ai';
import { addToShopping, isRough, level, predictedSoon, shortage, snoozePrediction, sortItems, summary } from '../model';
import { fmtNum, yen, type TabProps } from './common';

// ホームは「次に何をすればいいか」だけ。管理の数字は下に小さく
export function HomeTab({ data, update, go }: TabProps & { go: (t: 'inventory' | 'shopping' | 'history') => void }) {
  const [ai, setAi] = useState<AiKind | null>(null);
  const s = summary(data);
  const inList = new Set(data.shoppingList.map((x) => x.itemId).filter(Boolean));
  const short = sortItems(data.items.filter((i) => level(i) !== 'ok' && !inList.has(i.id)), 'shortage', data);
  const soon = predictedSoon(data);
  const shopName = (id?: string) => data.shops.find((x) => x.id === id)?.name;
  const list = data.shoppingList;
  const touched = new Set(data.history.map((h) => h.itemId));
  const unset = data.items.filter((i) => i.quantity === 0 && !touched.has(i.id)).length;
  const add = (id: string, name: string) => update((d) => addToShopping(d, id), `${name}を買い物リストに入れました`);

  return (
    <section>
      <header className="page-head"><h1>おうち在庫</h1></header>

      {unset > 5 && (
        <div className="callout info">
          <span>まず在庫画面で、今ある数を入れていきましょう。</span>
          <button className="btn small" onClick={() => go('inventory')}>在庫へ</button>
        </div>
      )}

      <button className="card list-card" onClick={() => go('shopping')}>
        <div className="list-card-head">
          <span className="hint">買い物リスト</span>
          <span className="big">{list.length}<small> 品</small></span>
        </div>
        {list.length === 0 ? (
          <p className="hint">買う物はありません。</p>
        ) : (
          <ul className="simple">
            {list.slice(0, 4).map((x) => (
              <li key={x.id}><span className={x.checked ? 'done' : ''}>{x.name}{x.checked && x.checkedBy ? <small className="by"> ✓{x.checkedBy}</small> : null}</span><span className="right">{shopName(x.shopId) ? <span className="shop-badge">{shopName(x.shopId)}</span> : null}</span></li>
            ))}
            {list.length > 4 && <li className="hint">ほか {list.length - 4} 品</li>}
          </ul>
        )}
        <span className="list-card-go">買い物リストを見る ›</span>
      </button>

      <div className="card">
        <div className="card-head"><h2>そろそろ必要</h2><button className="link" onClick={() => go('inventory')}>在庫を見る</button></div>
        {short.length === 0 && soon.length === 0 ? (
          <p className="hint">今のところ、足りなくなりそうな物はありません。</p>
        ) : (
          <ul className="soon">
            {short.slice(0, 8).map((i) => (
              <li key={i.id}>
                <span className={`dot ${level(i)}`} />
                <span className="soon-name">{i.name}<small>{level(i) === 'out' ? 'なし' : isRough(i) ? 'もうすぐ' : `あと ${fmtNum(shortage(i) || 1)}${i.unit} 足りない`}</small></span>
                <button className="btn small" onClick={() => add(i.id, i.name)}>＋リスト</button>
              </li>
            ))}
            {soon.slice(0, 6).map(({ item: i, p }) => (
              <li key={i.id}>
                <span className="dot predict" />
                <span className="soon-name">{i.name}<small>{p.remainDays <= 0 ? '切れるころ' : `あと${Math.max(1, Math.round(p.remainDays))}日くらい`}・予測</small></span>
                <button className="btn small ghost" onClick={() => update((d) => snoozePrediction(d, i.id), `${i.name}は「まだある」にしました`)}>まだある</button>
                <button className="btn small" onClick={() => add(i.id, i.name)}>＋リスト</button>
              </li>
            ))}
          </ul>
        )}
        {soon.length === 0 && data.history.length < 10 && <p className="hint small">購入が3回たまった品目は、買い時を自動で予測します。</p>}
      </div>

      <div className="card ai-card">
        <div className="card-head"><h2>✨ AIにおまかせ入力</h2></div>
        <p className="hint">レシートや冷蔵庫の写真を、いつも使っているAIに見せるだけ。在庫と履歴への反映はアプリがやります。</p>
        <div className="actions left">
          <button className="btn primary" onClick={() => setAi('receipt')}>レシートを読む</button>
          <button className="btn" onClick={() => setAi('setup')}>家にある物を登録</button>
        </div>
      </div>
      {ai && <AiSheet data={data} update={update} initial={ai} onClose={() => setAi(null)} onDone={(k) => go(k === 'receipt' ? 'history' : 'inventory')} />}

      <button className="foot-stat" onClick={() => go('history')}>
        今月の購入 {s.monthCount} 回{s.monthSpend ? `・${yen(s.monthSpend)}` : ''}<span>履歴 ›</span>
      </button>
    </section>
  );
}
