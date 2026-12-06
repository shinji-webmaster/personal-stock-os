import { useState } from 'react';
import { AiSheet } from './tabs/AiSheet';
import { applyTemplate, finishSetup, TEMPLATE_PREVIEW, type StockData } from './model';
import { pickerConfigured } from './drive';

export function Onboarding({ data, update, joinShared }: { data: StockData; update: (fn: (d: StockData) => StockData) => void; joinShared: () => void }) {
  const [ai, setAi] = useState(false);
  return (
    <div className="onboard">
      <div className="onboard-inner">
        <div className="onboard-icon" aria-hidden><img src="./icon.svg" alt="" width={72} height={72} /></div>
        <h1>おうち在庫へようこそ</h1>
        <p className="lead">家にある物の数を記録して、足りない物を買い物リストにまとめるアプリです。データはこの端末か、あなたの Google ドライブにだけ保存されます。</p>

        <button className="choice primary" onClick={() => update(applyTemplate)}>
          <b>おすすめの品目で始める</b>
          <span>{TEMPLATE_PREVIEW.slice(0, 6).join('、')} など {TEMPLATE_PREVIEW.length} 品目と、カテゴリ・季節タグ（夏・冬）を入れます。いらない物は後で消せます。</span>
        </button>
        <button className="choice" onClick={() => setAi(true)}>
          <b>✨ AIに写真を見せて登録する</b>
          <span>冷蔵庫や棚の写真を、いつも使っているAI（ChatGPT・Gemini・Claude など）に見せて、返事を貼るだけ。</span>
        </button>
        <button className="choice" onClick={() => update(finishSetup)}>
          <b>ゼロから始める</b>
          <span>品目は自分で登録します。カテゴリ（食品・日用品・その他）だけ入れます。</span>
        </button>
        {pickerConfigured && (
          <button className="choice" onClick={joinShared}>
            <b>家族のデータに参加する</b>
            <span>家族から Google ドライブで招待された場合はこちら。</span>
          </button>
        )}
      </div>
      {ai && <AiSheet data={data} update={update} initial="setup" onClose={() => setAi(false)} />}
    </div>
  );
}
