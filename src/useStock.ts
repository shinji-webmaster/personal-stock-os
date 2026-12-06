import { useCallback, useEffect, useRef, useState } from 'react';
import { chooseBase, emptyData, mergeData, newId, parseData, setActor, type StockData } from './model';

// 前回同期した時点のデータ（同じ品目の数を2人が同時に変えたとき、両方の増減を足すために使う）
const BASE_KEY = 'personal-stock-os/base';
const loadBase = (): StockData | undefined => {
  try { const raw = localStorage.getItem(BASE_KEY); return raw ? parseData(JSON.parse(raw)) : undefined; } catch { return undefined; }
};
const saveBase = (d: StockData | null) => {
  try { if (d) localStorage.setItem(BASE_KEY, JSON.stringify(d)); else localStorage.removeItem(BASE_KEY); } catch { /* 容量不足は無視（後勝ちに戻るだけ） */ }
};
// この端末のID と、届いたか分からない書き込み（再試行で二重に足さないため）
const DEVICE = (() => {
  let id = localStorage.getItem('personal-stock-os/device');
  if (!id) { id = newId(); localStorage.setItem('personal-stock-os/device', id); }
  return id;
})();
const PENDING_KEY = 'personal-stock-os/pending';
const loadPending = (): { mark: string; data: StockData } | undefined => {
  try { const raw = localStorage.getItem(PENDING_KEY); if (!raw) return undefined; const p = JSON.parse(raw); return { mark: p.mark, data: parseData(p.data) }; } catch { return undefined; }
};
/** 書き込む直前に印を付け、届いたか分からない間は控えておく */
function markForUpload(d: StockData): StockData {
  const mark = new Date().toISOString();
  const out = { ...d, applied: { ...d.applied, [DEVICE]: mark } };
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ mark, data: out })); } catch { /* 無視 */ }
  return out;
}
const clearPending = () => localStorage.removeItem(PENDING_KEY);

// 実機テスト用の数字: 同期に失敗した回数
const FAIL_KEY = 'personal-stock-os/sync-failures';
export const syncFailures = () => Number(localStorage.getItem(FAIL_KEY) ?? 0);
const countFailure = () => localStorage.setItem(FAIL_KEY, String(syncFailures() + 1));
import { localStorageBackend } from './storage';
import * as drive from './drive';

export type SyncStatus = 'off' | 'syncing' | 'ok' | 'needLogin' | 'error';

export function useStock() {
  const [data, setData] = useState<StockData>(emptyData);
  const [ready, setReady] = useState(false);
  const [driveState, setDriveState] = useState<drive.DriveState | null>(drive.loadDriveState);
  const [status, setStatus] = useState<SyncStatus>(driveState ? 'needLogin' : 'off');
  const [syncError, setSyncError] = useState('');
  const [lastSynced, setLastSynced] = useState<string>('');

  const dataRef = useRef(data);
  const stateRef = useRef(driveState);
  setActor(driveState?.name);
  const dirty = useRef(false);
  const busy = useRef(false);
  const loaded = useRef(false);

  useEffect(() => {
    localStorageBackend.load().then((d) => {
      loaded.current = true;
      dataRef.current = d;
      setData(d);
      setReady(true);
    });
  }, []);

  const apply = useCallback((d: StockData) => {
    dataRef.current = d;
    setData(d);
    void localStorageBackend.save(d);
  }, []);

  const setDS = useCallback((s: drive.DriveState | null) => {
    stateRef.current = s;
    setActor(s?.name);
    drive.saveDriveState(s);
    setDriveState(s);
  }, []);

  const sync = useCallback(async () => {
    const st = stateRef.current;
    if (!st || busy.current) return;
    if (!drive.hasToken()) return setStatus('needLogin');
    busy.current = true;
    setStatus('syncing');
    try {
      const meta = await drive.getMeta(st.fileId);
      let d = dataRef.current;
      let version = st.version;
      if (meta.version !== st.version) {
        const remote = await drive.download(st.fileId);
        // 通信中に押された操作を落とさないよう、取得後の最新の手元データと合わせる
        d = mergeData(dataRef.current, remote, chooseBase(remote, DEVICE, loadBase(), loadPending()));
        clearPending();
        apply(d);
        version = meta.version;
        dirty.current = true; // 手元の変更を含めて書き戻す
      }
      if (dirty.current) {
        dirty.current = false;
        d = markForUpload(dataRef.current); // 通信中に押された操作も含めて書く
        version = (await drive.upload(st.fileId, d)).version;
        clearPending();
        dataRef.current = { ...dataRef.current, applied: d.applied };
      }
      saveBase(d);
      setDS({ ...st, version });
      setStatus('ok');
      setSyncError('');
      setLastSynced(new Date().toISOString());
    } catch (e) {
      setStatus(e instanceof drive.AuthExpired ? 'needLogin' : 'error');
      setSyncError((e as Error).message);
      if (!(e instanceof drive.AuthExpired)) countFailure();
      dirty.current = true; // 書けたか分からないので、次の同期でもう一度書く（二重には足されない）
    } finally {
      busy.current = false;
    }
  }, [apply, setDS]);

  // 変更したら少し待って同期
  const timer = useRef<number>(0);
  const update = useCallback(
    (fn: (d: StockData) => StockData) => {
      const next = fn(dataRef.current);
      if (next === dataRef.current) return;
      apply(next);
      dirty.current = true;
      if (stateRef.current) {
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void sync(), 1500);
      }
    },
    [apply, sync],
  );

  // 画面に戻ったとき・1分ごとに家族の変更を取り込む
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && void sync();
    document.addEventListener('visibilitychange', onVis);
    const id = window.setInterval(() => document.visibilityState === 'visible' && void sync(), 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(id);
    };
  }, [sync]);

  /** 自分のドライブに保存を始める（既にファイルがあれば合わせて使う） */
  const connectOwn = useCallback(async () => {
    setStatus('syncing');
    try {
      await drive.signIn();
      const found = await drive.findOwnFile();
      if (found) {
        const merged = mergeData(dataRef.current, await drive.download(found.id));
        apply(merged);
        const up = await drive.upload(found.id, merged);
        saveBase(merged);
        setDS({ fileId: found.id, version: up.version, ownedByMe: true, name: await drive.myName() });
      } else {
        const made = await drive.createFile(dataRef.current);
        saveBase(dataRef.current);
        setDS({ fileId: made.id, version: made.version, ownedByMe: true, name: await drive.myName() });
      }
      dirty.current = false;
      setStatus('ok');
      setSyncError('');
      setLastSynced(new Date().toISOString());
    } catch (e) {
      setStatus('error');
      setSyncError((e as Error).message);
    }
  }, [apply, setDS]);

  /** 家族から共有されたファイルに参加する */
  const joinShared = useCallback(async () => {
    try {
      const id = await drive.pickSharedFile();
      if (!id) return;
      setStatus('syncing');
      const merged = mergeData(dataRef.current, await drive.download(id));
      apply(merged);
      const up = await drive.upload(id, merged);
      saveBase(merged);
      setDS({ fileId: id, version: up.version, ownedByMe: false, name: await drive.myName() });
      dirty.current = false;
      setStatus('ok');
      setSyncError('');
      setLastSynced(new Date().toISOString());
    } catch (e) {
      setStatus('error');
      setSyncError((e as Error).message);
    }
  }, [apply, setDS]);

  const relogin = useCallback(async () => {
    try {
      await drive.signIn();
      const st = stateRef.current;
      if (st && !st.name) setDS({ ...st, name: await drive.myName() });
      await sync();
    } catch (e) {
      setStatus('error');
      setSyncError((e as Error).message);
    }
  }, [sync, setDS]);

  const disconnect = useCallback(() => {
    drive.signOut();
    saveBase(null);
    setDS(null);
    setStatus('off');
  }, [setDS]);

  const replace = useCallback((d: StockData) => update(() => d), [update]);

  return {
    data, update, ready, replace,
    sync: { status, error: syncError, lastSynced, driveState, connectOwn, joinShared, relogin, disconnect, now: sync },
  };
}
export type SyncApi = ReturnType<typeof useStock>['sync'];
