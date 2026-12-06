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
    localStorage.setItem(KEY, JSON.stringify(data));
  },
};

export function downloadJson(data: StockData) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `stock-${data.updatedAt.slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
