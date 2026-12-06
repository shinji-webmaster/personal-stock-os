// 保存先の抽象化。いまは端末内(localStorage)。M3 で Google Drive 実装を追加する。
import { emptyData, parseData, type StockData } from './model';

export interface StockStorage {
  load(): Promise<StockData>;
  save(data: StockData): Promise<void>;
}

const KEY = 'personal-stock-os/v1';

export const localStorageBackend: StockStorage = {
  async load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyData();
    try {
      return parseData(JSON.parse(raw));
    } catch {
      return emptyData();
    }
  },
  async save(data) {
    const json = JSON.stringify(data);
    localStorage.setItem(KEY, json);
    keepDailyBackup(json);
  },
};

// ---- 端末内の世代バックアップ（1日1つ、7日分） ----
const BKEY = 'personal-stock-os/backups';
type Backup = { day: string; at: string; json: string };
function readBackups(): Backup[] {
  try {
    return JSON.parse(localStorage.getItem(BKEY) ?? '[]') as Backup[];
  } catch {
    return [];
  }
}
function keepDailyBackup(json: string) {
  const at = new Date().toISOString();
  const day = new Date().toLocaleDateString('sv-SE');
  const list = readBackups();
  // その日の最初の状態を残す（その日に壊しても前日までに戻せる）
  if (list[0]?.day === day) return;
  try {
    localStorage.setItem(BKEY, JSON.stringify([{ day, at, json }, ...list].slice(0, 7)));
  } catch {
    // 容量不足なら古いものを減らしてもう一度
    try { localStorage.setItem(BKEY, JSON.stringify([{ day, at, json }, ...list].slice(0, 3))); } catch { /* あきらめる */ }
  }
}
export function listBackups(): { at: string; items: number; data: () => StockData }[] {
  return readBackups().map((b) => {
    let items = 0;
    try { items = (JSON.parse(b.json) as StockData).items.length; } catch { /* 壊れた控え */ }
    return { at: b.at, items, data: () => parseData(JSON.parse(b.json)) };
  });
}

export function downloadJson(data: StockData) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `stock-${data.updatedAt.slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
