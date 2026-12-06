// Google ドライブ連携。サーバーを持たず、ブラウザから直接 Drive API を呼ぶ。
// スコープは drive.file（このアプリで作成・選択したファイルだけにアクセス）。
import { parseData, type StockData } from './model';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY as string | undefined;
const APP_ID = import.meta.env.VITE_GOOGLE_APP_ID as string | undefined; // Cloud プロジェクト番号
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const FILE_NAME = 'ouchi-zaiko.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const STATE_KEY = 'personal-stock-os/drive';

export const driveConfigured = Boolean(CLIENT_ID);
export const pickerConfigured = Boolean(CLIENT_ID && API_KEY && APP_ID);

export type DriveState = { fileId: string; version: string; ownedByMe: boolean; email?: string; name?: string };

export function loadDriveState(): DriveState | null {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function saveDriveState(s: DriveState | null) {
  if (s) localStorage.setItem(STATE_KEY, JSON.stringify(s));
  else localStorage.removeItem(STATE_KEY);
}

// ---- 認証（Google Identity Services） ----
type TokenResponse = { access_token?: string; expires_in?: number; error?: string };
type TokenClient = { requestAccessToken: (o?: { prompt?: string; login_hint?: string }) => void; callback: (r: TokenResponse) => void };
declare global {
  interface Window {
    google?: {
      accounts: { oauth2: { initTokenClient: (o: object) => TokenClient; revoke: (t: string, cb?: () => void) => void } };
      picker?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    gapi?: { load: (lib: string, cb: () => void) => void };
  }
}

const loaded = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  if (!loaded.has(src)) {
    loaded.set(
      src,
      new Promise((ok, ng) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => ok();
        s.onerror = () => ng(new Error(`${src} を読み込めませんでした`));
        document.head.appendChild(s);
      }),
    );
  }
  return loaded.get(src)!;
}

let token: { value: string; exp: number } | null = null;
let client: TokenClient | null = null;

/** ボタン操作の中で呼ぶ（ポップアップが出る場合があるため） */
export async function signIn(interactive = true): Promise<string> {
  if (!CLIENT_ID) throw new Error('Google 連携が設定されていません');
  if (token && token.exp > Date.now() + 60_000) return token.value;
  await loadScript('https://accounts.google.com/gsi/client');
  return new Promise((ok, ng) => {
    client ??= window.google!.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPE, callback: () => {} });
    client.callback = (r) => {
      if (r.error || !r.access_token) return ng(new Error(r.error ?? 'ログインできませんでした'));
      token = { value: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 };
      ok(token.value);
    };
    client.requestAccessToken({ prompt: interactive ? '' : 'none' });
  });
}

export function signOut() {
  if (token) window.google?.accounts.oauth2.revoke(token.value);
  token = null;
}

export const hasToken = () => Boolean(token && token.exp > Date.now() + 60_000);

export class AuthExpired extends Error {}

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (!hasToken()) throw new AuthExpired('ログインの有効期限が切れました');
  const r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token!.value}` } });
  if (r.status === 401) {
    token = null;
    throw new AuthExpired('ログインの有効期限が切れました');
  }
  if (!r.ok) throw new Error(`Google ドライブとの通信に失敗しました（${r.status}）`);
  return r;
}

// ---- ファイル操作 ----
type Meta = { id: string; version: string; ownedByMe?: boolean };
const META = 'id,version,ownedByMe';

/** このアプリで作った自分のファイルを探す */
export async function findOwnFile(): Promise<Meta | null> {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false and 'me' in owners`);
  const r = await call(`${API}/files?q=${q}&spaces=drive&fields=files(${META})&orderBy=modifiedTime desc`);
  return ((await r.json()).files as Meta[])[0] ?? null;
}

/** ログイン中の人の表示名（「誰が買ったか」の記録用） */
export async function myName(): Promise<string | undefined> {
  try {
    const u = (await (await call(`${API}/about?fields=user(displayName)`)).json()).user as { displayName?: string };
    return u?.displayName?.split(/\s+/)[0] || u?.displayName;
  } catch {
    return undefined;
  }
}

export async function getMeta(fileId: string): Promise<Meta> {
  return (await call(`${API}/files/${fileId}?fields=${META}`)).json();
}

export async function download(fileId: string): Promise<StockData> {
  return parseData(await (await call(`${API}/files/${fileId}?alt=media`)).json());
}

export async function createFile(data: StockData): Promise<Meta> {
  const boundary = 'pso' + Math.random().toString(36).slice(2);
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: FILE_NAME, mimeType: 'application/json', description: 'おうち在庫のデータ' }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
    JSON.stringify(data) +
    `\r\n--${boundary}--`;
  const r = await call(`${UPLOAD}/files?uploadType=multipart&fields=${META}`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return r.json();
}

export async function upload(fileId: string, data: StockData): Promise<Meta> {
  const r = await call(`${UPLOAD}/files/${fileId}?uploadType=media&fields=${META}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return r.json();
}

/** 家族を編集者として招待（Google から通知メールが届く） */
export async function invite(fileId: string, email: string): Promise<void> {
  // 招待メールのファイルを開いても、スマホの Drive では JSON を表示できない。開き方を書き添える
  const msg = `「おうち在庫」の家族共有に招待しました。このメールのファイルは開かずに、次のアプリを開いて「家族のデータに参加する」（設定の場合は「家族から共有されたデータを開く」）を押してください。\n${location.origin}${location.pathname}`;
  await call(`${API}/files/${fileId}/permissions?sendNotificationEmail=true&emailMessage=${encodeURIComponent(msg)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'user', role: 'writer', emailAddress: email }),
  });
}

/** 家族から共有されたファイルを選ぶ（drive.file では Picker で選んだファイルだけ開ける） */
export async function pickSharedFile(): Promise<string | null> {
  if (!pickerConfigured) throw new Error('共有ファイルの選択が設定されていません');
  const t = await signIn();
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise<void>((ok) => window.gapi!.load('picker', ok));
  const p = window.google!.picker;
  return new Promise((ok) => {
    const view = new p.DocsView(p.ViewId.DOCS).setMimeTypes('application/json').setQuery(FILE_NAME).setOwnedByMe(false);
    new p.PickerBuilder()
      .addView(view)
      .setOAuthToken(t)
      .setDeveloperKey(API_KEY)
      .setAppId(APP_ID)
      .setTitle('家族から共有された在庫データを選ぶ')
      .setCallback((res: { action: string; docs?: { id: string }[] }) => {
        if (res.action === p.Action.PICKED) ok(res.docs?.[0]?.id ?? null);
        else if (res.action === p.Action.CANCEL) ok(null);
      })
      .build()
      .setVisible(true);
  });
}
