import { useMemo, useState } from 'react';
import {
  applyReceipt, applySetup, buildPrompt, defaultReceiptDecision, defaultSetupDecision, parseAiResult, receiptCandidates,
  type AiKind, type AiResult, type SetupDecision,
} from '../ai';
import type { StockData, StockDecision } from '../model';
import { fmtNum, Sheet, yen, type Update } from './common';

const TITLE: Record<AiKind, string> = { setup: 'AIで在庫をまとめて登録', receipt: 'AIでレシートを読む' };
const GUIDE: Record<AiKind, string> = {
  setup: '冷蔵庫や棚の写真、または「家にある物」を書いた文章と一緒に、お使いのAI（ChatGPT・Gemini・Claude など）に渡してください。',
  receipt: 'レシートの写真と一緒に、お使いのAI（ChatGPT・Gemini・Claude など）に渡してください。買った物が在庫と購入履歴に入ります。',
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

const APPS = [
  { name: 'ChatGPT', url: (p: string) => `https://chatgpt.com/?q=${encodeURIComponent(p)}` },
  { name: 'Claude', url: (p: string) => `https://claude.ai/new?q=${encodeURIComponent(p)}` },
  { name: 'Gemini', url: () => 'https://gemini.google.com/app' },
];

export function AiSheet({ data, update, initial, onClose, onDone }: {
  data: StockData; update: Update; initial?: AiKind; onClose: () => void; onDone?: (k: AiKind) => void;
}) {
  const [kind, setKind] = useState<AiKind>(initial ?? 'receipt');
  const [copied, setCopied] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<AiResult | null>(null);
  const [setupDec, setSetupDec] = useState<SetupDecision[]>([]);
  const [receiptDec, setReceiptDec] = useState<StockDecision[]>([]);
  const prompt = useMemo(() => buildPrompt(kind, data), [kind, data]);

  const read = () => {
    setError('');
    try {
      const r = parseAiResult(text);
      if (r.type !== kind) setKind(r.type);
      setResult(r);
      if (r.type === 'setup') setSetupDec(r.items.map((x) => defaultSetupDecision(data.items, x)));
      else setReceiptDec(r.items.map((x) => defaultReceiptDecision(data, x)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const apply = () => {
    if (!result) return;
    if (result.type === 'setup') update((d) => applySetup(d, result.items, setupDec), 'AIの結果を在庫に登録しました');
    else update((d) => applyReceipt(d, result, receiptDec), 'レシートを在庫と履歴に反映しました');
    onDone?.(result.type);
    onClose();
  };

  const itemName = (id: string) => data.items.find((i) => i.id === id)?.name ?? '';

  if (result) {
    const count = result.type === 'setup' ? setupDec.filter((x) => x.action !== 'skip').length : receiptDec.filter((x) => x.action !== 'skip').length;
    return (
      <Sheet title="内容を確認" onClose={onClose}>
        {result.type === 'receipt' && (
          <p className="hint">{result.shop ?? '店名なし'}・{result.date ?? '日付なし（今日として記録）'}・合計 {yen(result.items.reduce((a, b) => a + (b.price ?? 0), 0)) || '金額なし'}</p>
        )}
        <p className="hint">行ごとに、どう反映するかを選べます。違う物は「入れない」にしてください。</p>
        <ul className="ai-rows">
          {result.type === 'setup'
            ? result.items.map((r, k) => {
                const dec = setupDec[k];
                const val = dec.action === 'update' ? `u:${dec.itemId}` : dec.action;
                const same = data.items.filter((i) => i.name === r.name || defaultSetupDecision([i], r).action === 'update');
                return (
                  <li key={k} className={dec.action === 'skip' ? 'skip' : ''}>
                    <div className="ai-name"><b>{r.name}</b><span className="hint">{r.mode === 'rough' ? ({ ok: 'まだある', low: 'もうすぐ', out: 'なし' }[r.level ?? 'ok']) : `${fmtNum(r.quantity)}${r.unit}`}{r.category ? `・${r.category}` : ''}</span></div>
                    <select value={val} onChange={(e) => {
                      const v = e.target.value;
                      const next: SetupDecision = v === 'new' ? { action: 'new' } : v === 'skip' ? { action: 'skip' } : { action: 'update', itemId: v.slice(2) };
                      setSetupDec((xs) => xs.map((x, j) => (j === k ? next : x)));
                    }}>
                      <option value="new">新しく登録</option>
                      {same.map((i) => <option key={i.id} value={`u:${i.id}`}>「{i.name}」の数を置き換え</option>)}
                      <option value="skip">入れない</option>
                    </select>
                  </li>
                );
              })
            : result.items.map((r, k) => {
                const dec = receiptDec[k];
                const val = dec.action === 'link' ? `l:${dec.itemId}` : dec.action;
                const cands = receiptCandidates(data, r);
                const linked = dec.action === 'link' && !cands.some((c) => c.id === dec.itemId) ? [{ id: dec.itemId, name: itemName(dec.itemId) }] : [];
                return (
                  <li key={k} className={dec.action === 'skip' ? 'skip' : ''}>
                    <div className="ai-name"><b>{r.name}</b><span className="hint">{fmtNum(r.quantity)}{r.unit} {yen(r.price)}</span></div>
                    <select value={val} onChange={(e) => {
                      const v = e.target.value;
                      const next: StockDecision = v === 'new' ? { action: 'new' } : v === 'skip' ? { action: 'skip' } : { action: 'link', itemId: v.slice(2) };
                      setReceiptDec((xs) => xs.map((x, j) => (j === k ? next : x)));
                    }}>
                      {[...linked, ...cands].map((i) => <option key={i.id} value={`l:${i.id}`}>「{i.name}」に足す</option>)}
                      <option value="new">新しく登録して足す</option>
                      <option value="skip">在庫に入れない（履歴だけ）</option>
                    </select>
                  </li>
                );
              })}
        </ul>
        <div className="actions">
          <button className="btn ghost" onClick={() => setResult(null)}>戻る</button>
          <button className="btn primary" onClick={apply} disabled={result.type === 'setup' && count === 0}>
            {result.type === 'setup' ? `${count}品目を反映` : '在庫と履歴に反映'}
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={TITLE[kind]} onClose={onClose}>
      <div className="seg" role="tablist">
        <button className={kind === 'receipt' ? 'on' : ''} onClick={() => { setKind('receipt'); setCopied(false); }}>レシートから</button>
        <button className={kind === 'setup' ? 'on' : ''} onClick={() => { setKind('setup'); setCopied(false); }}>家にある物を登録</button>
      </div>
      <ol className="ai-steps">
        <li>
          <b>AIを開く</b>
          <p className="hint">{GUIDE[kind]}</p>
          <div className="ai-open">
            {APPS.map((a) => (
              <a key={a.name} className="btn" href={a.url(prompt)} target="_blank" rel="noopener noreferrer"
                onClick={() => { void copyText(prompt).then(setCopied); }}>{a.name}で開く</a>
            ))}
          </div>
          <p className="hint">指示文は入った状態で開きます（Geminiなどは貼り付けてください。コピー済みです）。開いたら写真を添えて送信します。</p>
          <button className="btn small" onClick={async () => setCopied(await copyText(prompt))}>{copied ? '✓ 指示文をコピーしました' : '指示文だけコピー（ほかのAIを使う）'}</button>
          <details><summary className="hint">指示文の中身を見る</summary><pre className="ai-prompt">{prompt}</pre></details>
        </li>
        <li>
          <b>AIの返事を貼り付け</b>
          <p className="hint">返事をまるごと貼り付けてOKです。アプリが必要な部分だけ読み取ります。</p>
          <textarea className="ai-paste" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="ここに AI の返事を貼り付け" />
          {error && <p className="hint error">{error}</p>}
          <button className="btn primary" disabled={!text.trim()} onClick={read}>読み取って確認</button>
        </li>
      </ol>
      <p className="hint">AIはこのアプリではなく、あなたが使っているAIで動きます。費用はかからず、在庫データがAIに送られることもありません（指示文には品目名・カテゴリ・店名だけが入ります）。</p>
    </Sheet>
  );
}
