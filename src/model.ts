// データモデルと業務ロジック（画面から独立した純粋関数）
export const SCHEMA_VERSION = 1;

export type Item = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  threshold: number; // これを下回ったら買う
  categoryId?: string;
  preferredShopId?: string;
  memo?: string;
  updatedAt: string;
};

export type ShoppingEntry = {
  id: string;
  itemId?: string;
  name: string;
  quantity: number;
  unit: string;
  shopId?: string;
  note?: string;
  checked: boolean;
  price?: number;
  addedAt: string;
  updatedAt?: string;
};

export type HistoryReason = 'purchase' | 'use' | 'adjust';

export type HistoryEntry = {
  id: string;
  itemId: string;
  itemName: string;
  change: number;
  reason: HistoryReason;
  shopId?: string;
  price?: number;
  at: string;
};

export type Shop = { id: string; name: string };
/** 削除の記録（同期時に削除を復活させないため） */
export type Tombstone = { id: string; at: string };
export type Category = { id: string; name: string; order: number };

export type StockData = {
  schemaVersion: number;
  updatedAt: string;
  items: Item[];
  shoppingList: ShoppingEntry[];
  history: HistoryEntry[];
  shops: Shop[];
  categories: Category[];
  tombstones: Tombstone[];
};

export type Level = 'out' | 'low' | 'ok';
export type SortMode = 'shortage' | 'category' | 'shop' | 'name';

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 18);
export const now = () => new Date().toISOString();

export function emptyData(): StockData {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: now(),
    items: [],
    shoppingList: [],
    history: [],
    shops: [],
    categories: [
      { id: 'food', name: '食品', order: 1 },
      { id: 'daily', name: '日用品', order: 2 },
      { id: 'other', name: 'その他', order: 3 },
    ],
    tombstones: [],
  };
}

/** 不足数（しきい値 − 現在数、0未満は0） */
export const shortage = (i: Item) => Math.max(0, i.threshold - i.quantity);

export function level(i: Item): Level {
  if (i.threshold <= 0) return i.quantity <= 0 ? 'low' : 'ok';
  if (i.quantity <= 0) return 'out';
  if (i.quantity < i.threshold) return 'low';
  return 'ok';
}

const levelRank: Record<Level, number> = { out: 0, low: 1, ok: 2 };

/** 在庫の充足率（ゲージ表示用 0〜1） */
export function fillRatio(i: Item): number {
  if (i.threshold <= 0) return i.quantity > 0 ? 1 : 0;
  return Math.min(1, i.quantity / (i.threshold * 2));
}

export function sortItems(items: Item[], mode: SortMode, data: Pick<StockData, 'categories' | 'shops'>): Item[] {
  const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, 'ja');
  const byShortage = (a: Item, b: Item) =>
    levelRank[level(a)] - levelRank[level(b)] || shortage(b) - shortage(a) || byName(a, b);
  const catOrder = (id?: string) => data.categories.find((c) => c.id === id)?.order ?? 999;
  const shopName = (id?: string) => data.shops.find((s) => s.id === id)?.name ?? '￿';
  const list = [...items];
  switch (mode) {
    case 'shortage':
      return list.sort(byShortage);
    case 'category':
      return list.sort((a, b) => catOrder(a.categoryId) - catOrder(b.categoryId) || byShortage(a, b));
    case 'shop':
      return list.sort((a, b) => shopName(a.preferredShopId).localeCompare(shopName(b.preferredShopId), 'ja') || byShortage(a, b));
    case 'name':
      return list.sort(byName);
  }
}

/** 品目ごとの最後に買った店 */
export function lastShopId(history: HistoryEntry[], itemId: string): string | undefined {
  let best: HistoryEntry | undefined;
  for (const h of history) {
    if (h.itemId === itemId && h.reason === 'purchase' && h.shopId && (!best || h.at > best.at)) best = h;
  }
  return best?.shopId;
}

/** 品目ごとの最後の購入単価 */
export function lastPrice(history: HistoryEntry[], itemId: string): number | undefined {
  let best: HistoryEntry | undefined;
  for (const h of history) {
    if (h.itemId === itemId && h.reason === 'purchase' && h.price != null && (!best || h.at > best.at)) best = h;
  }
  return best?.price;
}

const touch = (d: StockData): StockData => ({ ...d, updatedAt: now() });

export function changeQuantity(d: StockData, itemId: string, delta: number): StockData {
  const item = d.items.find((i) => i.id === itemId);
  if (!item || delta === 0) return d;
  const next = Math.max(0, item.quantity + delta);
  const actual = next - item.quantity;
  if (actual === 0) return d;
  const t = now();
  return touch({
    ...d,
    items: d.items.map((i) => (i.id === itemId ? { ...i, quantity: next, updatedAt: t } : i)),
    history: [
      { id: newId(), itemId, itemName: item.name, change: actual, reason: actual < 0 ? 'use' : 'adjust', at: t },
      ...d.history,
    ],
  });
}

export function upsertItem(d: StockData, item: Item): StockData {
  const t = now();
  const exists = d.items.some((i) => i.id === item.id);
  const saved = { ...item, updatedAt: t };
  return touch({
    ...d,
    items: exists ? d.items.map((i) => (i.id === item.id ? saved : i)) : [...d.items, saved],
  });
}

const bury = (d: StockData, ids: string[]): Tombstone[] => [
  ...d.tombstones,
  ...ids.map((id) => ({ id, at: now() })),
];

export function deleteItem(d: StockData, itemId: string): StockData {
  const rows = d.shoppingList.filter((s) => s.itemId === itemId).map((s) => s.id);
  return touch({
    ...d,
    items: d.items.filter((i) => i.id !== itemId),
    shoppingList: d.shoppingList.filter((s) => s.itemId !== itemId),
    tombstones: bury(d, [itemId, ...rows]),
  });
}

export function addShop(d: StockData, name: string): StockData {
  return touch({ ...d, shops: [...d.shops, { id: newId(), name }] });
}
export function removeShop(d: StockData, id: string): StockData {
  return touch({ ...d, shops: d.shops.filter((x) => x.id !== id), tombstones: bury(d, [id]) });
}
export function addCategory(d: StockData, name: string): StockData {
  return touch({ ...d, categories: [...d.categories, { id: newId(), name, order: d.categories.length + 1 }] });
}
export function removeCategory(d: StockData, id: string): StockData {
  return touch({ ...d, categories: d.categories.filter((x) => x.id !== id), tombstones: bury(d, [id]) });
}

/** 品目を買い物リストへ（既にあれば何もしない）。数量は不足数、なければ1 */
export function addToShopping(d: StockData, itemId: string): StockData {
  const item = d.items.find((i) => i.id === itemId);
  if (!item || d.shoppingList.some((s) => s.itemId === itemId)) return d;
  return touch({
    ...d,
    shoppingList: [
      ...d.shoppingList,
      {
        id: newId(),
        itemId,
        name: item.name,
        quantity: shortage(item) || 1,
        unit: item.unit,
        shopId: item.preferredShopId ?? lastShopId(d.history, itemId),
        checked: false,
        addedAt: now(),
      },
    ],
  });
}

/** 不足（赤・黄）の品目をまとめて買い物リストへ */
export function addAllShortToShopping(d: StockData): StockData {
  return d.items.filter((i) => level(i) !== 'ok').reduce((acc, i) => addToShopping(acc, i.id), d);
}

export function addFreeShopping(d: StockData, name: string, quantity: number, unit: string, shopId?: string): StockData {
  return touch({
    ...d,
    shoppingList: [
      ...d.shoppingList,
      { id: newId(), name, quantity, unit, shopId, checked: false, addedAt: now() },
    ],
  });
}

export function updateShopping(d: StockData, entry: ShoppingEntry): StockData {
  return touch({ ...d, shoppingList: d.shoppingList.map((s) => (s.id === entry.id ? { ...entry, updatedAt: now() } : s)) });
}

export function removeShopping(d: StockData, entryId: string): StockData {
  return touch({ ...d, shoppingList: d.shoppingList.filter((s) => s.id !== entryId), tombstones: bury(d, [entryId]) });
}

/**
 * 購入完了: チェック済みの行を在庫へ反映し、購入履歴に記録し、リストから消す。
 * 1回の純粋関数で行うため、途中失敗で数量と履歴がずれることはない。
 * 在庫にない品目（自由入力）は新しい品目として登録する。
 */
export function completePurchase(d: StockData): StockData {
  const done = d.shoppingList.filter((s) => s.checked);
  if (done.length === 0) return d;
  const t = now();
  let items = [...d.items];
  const history: HistoryEntry[] = [];
  for (const s of done) {
    let item = s.itemId ? items.find((i) => i.id === s.itemId) : items.find((i) => i.name === s.name);
    if (!item) {
      item = { id: newId(), name: s.name, quantity: 0, unit: s.unit, threshold: 0, preferredShopId: s.shopId, updatedAt: t };
      items = [...items, item];
    }
    const target = item;
    items = items.map((i) => (i.id === target.id ? { ...i, quantity: i.quantity + s.quantity, updatedAt: t } : i));
    history.push({
      id: newId(),
      itemId: target.id,
      itemName: target.name,
      change: s.quantity,
      reason: 'purchase',
      shopId: s.shopId,
      price: s.price,
      at: t,
    });
  }
  return touch({
    ...d,
    items,
    history: [...history, ...d.history],
    shoppingList: d.shoppingList.filter((s) => !s.checked),
    tombstones: bury(d, done.map((s) => s.id)),
  });
}

/** 読み込んだJSONを検証し、現在の形式にそろえる */
export function parseData(json: unknown): StockData {
  if (!json || typeof json !== 'object') throw new Error('JSONの形式が違います');
  const o = json as Partial<StockData>;
  if (!Array.isArray(o.items)) throw new Error('items がありません');
  const base = emptyData();
  if ((o.schemaVersion ?? 1) > SCHEMA_VERSION) throw new Error('新しいバージョンのアプリで作られたデータです');
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: o.updatedAt ?? now(),
    items: o.items.map((i) => ({ ...i, quantity: Number(i.quantity) || 0, threshold: Number(i.threshold) || 0 })),
    shoppingList: o.shoppingList ?? [],
    history: o.history ?? [],
    shops: o.shops ?? [],
    categories: o.categories?.length ? o.categories : base.categories,
    tombstones: o.tombstones ?? [],
  };
}

const stamp = (x: { updatedAt?: string; addedAt?: string; at?: string }) => x.updatedAt ?? x.addedAt ?? x.at ?? '';

function mergeList<T extends { id: string }>(a: T[], b: T[], dead: Map<string, string>): T[] {
  const out = new Map<string, T>();
  for (const x of [...a, ...b]) {
    const cur = out.get(x.id);
    if (!cur || stamp(x as never) > stamp(cur as never)) out.set(x.id, x);
  }
  // 削除の記録より後に更新されたものだけ残す
  return [...out.values()].filter((x) => {
    const at = dead.get(x.id);
    return !at || stamp(x as never) > at;
  });
}

/**
 * 家族の別端末で更新されたデータと手元のデータを合わせる。
 * 品目・買い物行は新しく更新した方を採用、履歴は両方を残す、削除は削除記録で反映。
 */
export function mergeData(local: StockData, remote: StockData): StockData {
  const dead = new Map<string, string>();
  for (const t of [...local.tombstones, ...remote.tombstones]) {
    if (!dead.has(t.id) || t.at > dead.get(t.id)!) dead.set(t.id, t.at);
  }
  const keepTomb = new Date(Date.now() - 90 * 864e5).toISOString(); // 90日より古い削除記録は捨てる
  const history = mergeList(local.history, remote.history, new Map()).sort((x, y) => (x.at < y.at ? 1 : -1));
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt,
    items: mergeList(local.items, remote.items, dead),
    shoppingList: mergeList(local.shoppingList, remote.shoppingList, dead),
    history,
    shops: mergeList(local.shops, remote.shops, dead),
    categories: mergeList(local.categories, remote.categories, dead).sort((x, y) => x.order - y.order),
    tombstones: [...dead.entries()].filter(([, at]) => at > keepTomb).map(([id, at]) => ({ id, at })),
  };
}
