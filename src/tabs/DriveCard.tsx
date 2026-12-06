import { syncFailures } from '../useStock';
import { useState } from 'react';
import { driveConfigured, invite, pickerConfigured } from '../drive';
import type { SyncApi } from '../useStock';
import { fmtDate } from './common';

const LABEL = { off: '未接続', syncing: '同期中…', ok: '同期済み', needLogin: 'ログインが必要', error: 'エラー' } as const;

export function DriveCard({ sync }: { sync: SyncApi }) {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const st = sync.driveState;

  if (!driveConfigured) {
    return (
      <div className="card">
        <h2>Google ドライブで家族と共有</h2>
        <p className="hint">この配布版では Google 連携がまだ設定されていません。いまは JSON の書き出し・読み込みで受け渡しできます。</p>
      </div>
    );
  }

  return (
    <div className="card">
      <h2>Google ドライブで家族と共有</h2>
      <p className="hint">
        データはあなたの Google ドライブに「ouchi-zaiko.json」として保存されます。運営者のサーバーには保存しません。アプリが触れるのはこのファイルだけです。
      </p>
      {!st ? (
        <div className="actions left">
          <button className="btn primary" onClick={() => void sync.connectOwn()}>自分のドライブに保存を始める</button>
          {pickerConfigured && <button className="btn" onClick={() => void sync.joinShared()}>家族から共有されたデータを開く</button>}
        </div>
      ) : (
        <>
          <p>
            <span className={`pill ${sync.status === 'ok' ? 'ok' : sync.status === 'error' ? 'out' : 'low'}`}>{LABEL[sync.status]}</span>{' '}
            <span className="hint">{st.ownedByMe ? '自分のドライブ' : '家族のドライブ（共有）'}{sync.lastSynced && ` ・最終同期 ${fmtDate(sync.lastSynced)}`}{syncFailures() > 0 && ` ・同期の失敗 ${syncFailures()} 回`}</span>
          </p>
          <div className="actions left">
            {sync.status === 'needLogin' ? (
              <button className="btn primary" onClick={() => void sync.relogin()}>Google でログイン</button>
            ) : (
              <button className="btn" onClick={() => void sync.now()}>今すぐ同期</button>
            )}
            <button className="btn ghost" onClick={sync.disconnect}>接続を解除</button>
          </div>
          <form
            className="add-row"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await invite(st.fileId, email.trim());
                setMsg(`${email.trim()} を招待しました。相手には、届いたメールのファイルは開かずに、このアプリ（${location.origin}${location.pathname}）を開いて、設定の「家族から共有されたデータを開く」を押すよう伝えてください。`);
                setEmail('');
              } catch (err) {
                setMsg((err as Error).message);
              }
            }}
          >
            <input type="email" required placeholder="家族の Gmail アドレス" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn" type="submit">招待</button>
          </form>
        </>
      )}
      {sync.error && <p className="hint error">{sync.error}</p>}
      {msg && <p className="hint">{msg}</p>}
    </div>
  );
}
