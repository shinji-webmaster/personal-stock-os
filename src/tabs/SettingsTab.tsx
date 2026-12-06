import { useRef, useState } from 'react';
import { addCategory, addShop, addTag, emptyData, parseData, removeCategory, removeShop, removeTag, undoChange, type StockData } from '../model';
import { downloadJson, listBackups } from '../storage';
import type { TabProps } from './common';
import type { SyncApi } from '../useStock';
import { DriveCard } from './DriveCard';

export function SettingsTab({ data, update, replace, sync }: TabProps & { replace: (d: StockData) => void; sync: SyncApi }) {
  const [shop, setShop] = useState('');
  const [cat, setCat] = useState('');
  const [tag, setTag] = useState('');
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const importJson = async (f: File) => {
    try {
      const d = parseData(JSON.parse(await f.text()));
      if (confirm(`品目 ${d.items.length} 件のデータで置き換えます。今のデータは消えます。よろしいですか？`)) {
        replace(d);
        setMsg('読み込みました');
      }
    } catch (e) {
      setMsg(`読み込めませんでした: ${(e as Error).message}`);
    }
  };

  return (
    <section>
      <header className="page-head"><h1>設定</h1></header>

      <DriveCard sync={sync} />

      <div className="card">
        <h2>お店</h2>
        <ul className="tags">
          {data.shops.map((s) => (
            <li key={s.id}>{s.name}<button aria-label={`${s.name}を削除`} onClick={() => update((d) => removeShop(d, s.id))}>✕</button></li>
          ))}
        </ul>
        <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (shop.trim()) { update((d) => addShop(d, shop.trim())); setShop(''); } }}>
          <input placeholder="例: 近所のスーパー" value={shop} onChange={(e) => setShop(e.target.value)} />
          <button className="btn" type="submit">追加</button>
        </form>
      </div>

      <div className="card">
        <h2>カテゴリ</h2>
        <ul className="tags">
          {data.categories.map((c) => (
            <li key={c.id}>{c.name}<button aria-label={`${c.name}を削除`} onClick={() => update((d) => removeCategory(d, c.id))}>✕</button></li>
          ))}
        </ul>
        <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (cat.trim()) { update((d) => addCategory(d, cat.trim())); setCat(''); } }}>
          <input placeholder="例: 冷凍食品" value={cat} onChange={(e) => setCat(e.target.value)} />
          <button className="btn" type="submit">追加</button>
        </form>
      </div>

      <div className="card">
        <h2>タグ</h2>
        <p className="hint">季節（夏・冬）やまとめ買いなど、絞り込みに使えます。</p>
        <ul className="tags">
          {data.tags.map((t) => (
            <li key={t.id}>#{t.name}<button aria-label={`${t.name}を削除`} onClick={() => update((d) => removeTag(d, t.id))}>✕</button></li>
          ))}
        </ul>
        <form className="add-row" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) { update((d) => addTag(d, tag.trim()).data); setTag(''); } }}>
          <input placeholder="例: 夏" value={tag} onChange={(e) => setTag(e.target.value)} />
          <button className="btn" type="submit">追加</button>
        </form>
      </div>

      <div className="card">
        <h2>データ（JSON）</h2>
        <p className="hint">バックアップや、別のアプリへの移行に使えます。</p>
        <div className="actions left">
          <button className="btn" onClick={() => downloadJson(data)}>書き出す</button>
          <button className="btn" onClick={() => file.current?.click()}>読み込む</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
        </div>
        {msg && <p className="hint">{msg}</p>}
        <details className="more">
          <summary>自動の控えから戻す</summary>
          <p className="hint">この端末に毎日1回、自動で控えを残しています（7日分）。戻すと、その日の状態に戻ります。家族と共有中でも、戻した内容が全員に反映されます。</p>
          {listBackups().length === 0 ? <p className="hint">まだ控えはありません。</p> : (
            <ul className="simple">
              {listBackups().map((b) => (
                <li key={b.at}>{new Date(b.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} の状態（{b.items}品目）
                  <span className="right"><button className="btn small" onClick={() => {
                    if (confirm('この日の状態に戻しますか？（あとで「取り消す」もできます）')) {
                      update((cur) => undoChange(b.data(), cur, cur), '控えの状態に戻しました');
                    }
                  }}>戻す</button></span>
                </li>
              ))}
            </ul>
          )}
        </details>
        <button className="btn danger ghost" onClick={() => { if (confirm('すべてのデータを消して初期状態に戻しますか？')) replace(emptyData()); }}>すべて消去</button>
      </div>
    </section>
  );
}
