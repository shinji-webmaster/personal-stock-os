// データモデルと業務ロジック（画面から独立した純粋関数）
export const SCHEMA_VERSION = 1;

export type Item = {
  id: string;
  name: string;
  /** 読み（検索・名前順用。任意） */
  reading?: string;
  quantity: number;
  unit: string;
  threshold: number; // これを下回ったら買う（ざっくり管理では使わない）
  /** count: 数で管理 / rough: まだある・もうすぐ・なし の3段階（数は 2/1/0 で持つ） */
  mode?: 'count' | 'rough';
  categoryId?: string;
  tagIds?: string[];
  preferredShopId?: string;
  memo?: string;
  /** 「そろそろ」の予測に「まだある」と答えた日時。この日までは予測で出さない */
  snoozeUntil?: string;
  /** 予測の品目ごとの補正（1 = 補正なし）。「まだある」で長く、予測より早く切れたら短く学習する */
  paceFactor?: number;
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
  /** チェックした人（家族共有時。Google アカウントの名前） */
  checkedBy?: string;
};

export type HistoryReason = 'purchase' | 'use' | 'adjust' | 'loss';
export const REASON_LABEL: Record<HistoryReason, string> = { purchase: '購入', use: '使用', adjust: '調整', loss: 'なくした・こわした' };

export type HistoryEntry = {
  id: string;
  /** 在庫に入れなかった購入は空文字 */
  itemId: string;
  itemName: string;
  unit?: string;
  change: number;
  reason: HistoryReason;
  shopId?: string;
  price?: number;
  note?: string;
  at: string;
  /** 購入完了（記録）した人。家族共有時の Google アカウントの名前 */
  by?: string;
  /** 買い物リストでチェックした人（購入完了した人と違うことがある） */
  checkedBy?: string;
  /** 更新した日時（同期で新しい方を採用するため） */
  updatedAt?: string;
  /** 利用者が手で修正した */
  edited?: boolean;
};

export type Shop = { id: string; name: string };
/** 削除の記録（同期時に削除を復活させないため） */
export type Tombstone = { id: string; at: string };
export type Category = { id: string; name: string; order: number };
export type Tag = { id: string; name: string };

/** 共通の絞り込み条件（在庫・買い物リスト・保存リストで共用） */
export type Filter = { tagIds?: string[]; categoryIds?: string[]; shopIds?: string[]; onlyShort?: boolean };
/** 名前を付けて保存した絞り込み（例: Costco 週末、夏物）。保存時点の固定リストではなく、いつも今の在庫で表示する */
export type SavedView = { id: string; name: string; filter: Filter; updatedAt: string };

export type StockData = {
  schemaVersion: number;
  updatedAt: string;
  items: Item[];
  shoppingList: ShoppingEntry[];
  history: HistoryEntry[];
  shops: Shop[];
  categories: Category[];
  tags: Tag[];
  savedViews: SavedView[];
  /** 初回の初期値選択を済ませたか */
  setupDone?: boolean;
  tombstones: Tombstone[];
  /** 端末ごとの「最後にドライブへ書いた印」。書き込みが届いたかを確かめ、再試行での二重反映を防ぐ */
  applied?: Record<string, string>;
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
    tags: [],
    savedViews: [],
    tombstones: [],
  };
}

/** 不足数（しきい値 − 現在数、0未満は0） */
export const shortage = (i: Item) => (isRough(i) ? 0 : Math.max(0, i.threshold - i.quantity));

export const ROUGH = { ok: 2, low: 1, out: 0 } as const;
export const ROUGH_LABEL: Record<Level, string> = { ok: 'まだある', low: 'もうすぐ', out: 'なし' };
export const isRough = (i: Item) => i.mode === 'rough';

export function level(i: Item): Level {
  if (isRough(i)) return i.quantity <= 0 ? 'out' : i.quantity < ROUGH.ok ? 'low' : 'ok';
  if (i.threshold <= 0) return i.quantity <= 0 ? 'low' : 'ok';
  if (i.quantity <= 0) return 'out';
  if (i.quantity < i.threshold) return 'low';
  return 'ok';
}

const levelRank: Record<Level, number> = { out: 0, low: 1, ok: 2 };

/** 在庫の充足率（ゲージ表示用 0〜1） */
export function fillRatio(i: Item): number {
  if (isRough(i)) return i.quantity / ROUGH.ok;
  if (i.threshold <= 0) return i.quantity > 0 ? 1 : 0;
  return Math.min(1, i.quantity / (i.threshold * 2));
}

export function sortItems(items: Item[], mode: SortMode, data: Pick<StockData, 'categories' | 'shops'>): Item[] {
  const byName = (a: Item, b: Item) => normalize(a.reading || a.name).localeCompare(normalize(b.reading || b.name), 'ja');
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
  const reason: HistoryReason = actual < 0 ? 'use' : 'adjust';
  const top = d.history[0];
  // 1分以内に同じ品目を続けて＋/−した場合は、履歴を1件にまとめる
  const merge = top && top.itemId === itemId && top.reason === reason && Date.parse(t) - Date.parse(top.at) < 60_000;
  const history = merge
    ? [{ ...top, change: top.change + actual, at: t, updatedAt: t }, ...d.history.slice(1)]
    : [{ id: newId(), itemId, itemName: item.name, unit: item.unit, change: actual, reason, at: t }, ...d.history];
  return touch({
    ...d,
    items: d.items.map((i) => (i.id === itemId ? { ...i, quantity: next, updatedAt: t } : i)),
    history,
  });
}

/** ざっくり管理の状態を変える。下げたときは「使用」として履歴に残す */
export function setRough(d: StockData, itemId: string, lv: Level): StockData {
  const item = d.items.find((i) => i.id === itemId);
  if (!item) return d;
  return changeQuantity(d, itemId, ROUGH[lv] - item.quantity);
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
  // 予測より早く足りなくなった → この品目は予測を短めに学習
  const p = predict(item, d.history);
  const early = p && p.remainDays > Math.max(3, p.expectedDays * 0.2);
  const items = early ? d.items.map((i) => (i.id === itemId ? { ...i, paceFactor: Math.max(0.33, (i.paceFactor ?? 1) * 0.9), updatedAt: now() } : i)) : d.items;
  return touch({
    ...d,
    items,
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

// 操作した人。家族共有でログインしているときだけ入る（操作は増やさない）
let actor: string | undefined;
export const setActor = (name?: string) => { actor = name || undefined; };

export function updateShopping(d: StockData, entry: ShoppingEntry): StockData {
  return touch({ ...d, shoppingList: d.shoppingList.map((s) => {
    if (s.id !== entry.id) return s;
    const checkedBy = entry.checked ? (s.checked ? s.checkedBy : actor) : undefined;
    return { ...entry, checkedBy, updatedAt: now() };
  }) });
}

export function removeShopping(d: StockData, entryId: string): StockData {
  return touch({ ...d, shoppingList: d.shoppingList.filter((s) => s.id !== entryId), tombstones: bury(d, [entryId]) });
}

/** ひもづいていない買い物行の扱い */
export type StockDecision = { action: 'link'; itemId: string } | { action: 'new' } | { action: 'skip' };

/** 自由入力の名前に近い既存品目（最大4件） */
export function findCandidates(items: Item[], name: string): Item[] {
  const q = normalize(name);
  if (!q) return [];
  const scored = items
    .map((i) => {
      const n = normalize(i.name);
      const r = normalize(i.reading ?? '');
      const score = n === q || r === q ? 3 : n.startsWith(q) || r.startsWith(q) ? 2 : n.includes(q) || r.includes(q) || (n.length > 0 && q.includes(n)) ? 1 : 0;
      return { i, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i.name.length - b.i.name.length);
  return scored.slice(0, 4).map((x) => x.i);
}

/** 既定の扱い: 同じ名前（よみ）の品目があれば足す、なければ新規登録 */
export function defaultDecision(items: Item[], s: ShoppingEntry): StockDecision {
  const exact = findCandidates(items, s.name).find((i) => normalize(i.name) === normalize(s.name) || normalize(i.reading ?? '') === normalize(s.name));
  return exact ? { action: 'link', itemId: exact.id } : { action: 'new' };
}

/** 購入完了の前に確認が必要な行（チェック済みで、品目にひもづいていない物） */
export const needsDecision = (d: StockData) => d.shoppingList.filter((s) => s.checked && !s.itemId);

/**
 * 購入完了: チェック済みの行を在庫へ反映し、購入履歴に記録し、リストから消す。
 * 1回の純粋関数で行うため、途中失敗で数量と履歴がずれることはない。
 * ひもづいていない行は decisions（なければ既定）に従い、既存に足す / 新規登録 / 在庫に入れない。
 */
export function completePurchase(d: StockData, decisions: Record<string, StockDecision> = {}, at?: string): StockData {
  const done = d.shoppingList.filter((s) => s.checked);
  if (done.length === 0) return d;
  const t = now();
  const when = at ?? t;
  let items = [...d.items];
  const history: HistoryEntry[] = [];
  for (const s of done) {
    const dec: StockDecision = s.itemId ? { action: 'link', itemId: s.itemId } : decisions[s.id] ?? defaultDecision(items, s);
    if (dec.action === 'skip') {
      history.push({ id: newId(), itemId: '', itemName: s.name, unit: s.unit, change: s.quantity, reason: 'purchase', shopId: s.shopId, price: s.price, at: when, by: actor, checkedBy: s.checkedBy });
      continue;
    }
    let item = dec.action === 'link' ? items.find((i) => i.id === dec.itemId) : undefined;
    if (!item) {
      item = { id: newId(), name: s.name, quantity: 0, unit: s.unit, threshold: 0, mode: 'count', preferredShopId: s.shopId, categoryId: guessCategory(s.name, { items, categories: d.categories }), updatedAt: t };
      items = [...items, item];
    }
    const target = item;
    items = items.map((i) => (i.id === target.id ? { ...i, quantity: isRough(i) ? ROUGH.ok : i.quantity + s.quantity, updatedAt: t } : i));
    history.push({
      id: newId(),
      itemId: target.id,
      itemName: target.name,
      unit: target.unit,
      change: s.quantity,
      reason: 'purchase',
      shopId: s.shopId,
      price: s.price,
      at: when,
      by: actor,
      checkedBy: s.checkedBy,
    });
  }
  return touch({
    ...d,
    items,
    history: [...history, ...d.history].sort((x, y) => (x.at < y.at ? 1 : -1)),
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
    tags: o.tags ?? [],
    savedViews: o.savedViews ?? [],
    setupDone: o.setupDone ?? o.items.length > 0,
    tombstones: o.tombstones ?? [],
    applied: o.applied && typeof o.applied === 'object' ? o.applied : {},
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
/**
 * 数量だけは「足し算」で合わせる（3方向マージ）。
 * 前回同期した時点(base)から、手元と家族の両方が同じ品目の数を変えていたら、両方の増減を足す。
 * 例: base 2本 → 手元で+1(3本)、家族も+1(3本) → 4本。後勝ちだと3本になり1本消える。
 */
function mergeApplied(a: Record<string, string> = {}, b: Record<string, string> = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (!out[k] || v > out[k]) out[k] = v;
  return out;
}

/**
 * 3方向マージの基準(base)を選ぶ。
 * 前回の書き込みが「届いたか分からない」まま終わった場合（通信が途中で切れた等）、
 * ドライブ側にこの端末の印が残っていれば届いている → その書き込み内容を基準にする。
 * これで同じ増減が二重に足されない。
 */
export function chooseBase(remote: StockData, device: string, base?: StockData, pending?: { mark: string; data: StockData }): StockData | undefined {
  if (pending && remote.applied?.[device] && remote.applied[device] >= pending.mark) return pending.data;
  return base;
}

function mergeCounts(merged: Item[], local: StockData, remote: StockData, base?: StockData): Item[] {
  if (!base) return merged;
  const L = new Map(local.items.map((i) => [i.id, i]));
  const R = new Map(remote.items.map((i) => [i.id, i]));
  const B = new Map(base.items.map((i) => [i.id, i]));
  return merged.map((i) => {
    const l = L.get(i.id), r = R.get(i.id), b = B.get(i.id);
    if (!l || !r || !b || isRough(i) || isRough(l) || isRough(r) || isRough(b)) return i;
    if (l.quantity === b.quantity || r.quantity === b.quantity) return i; // 片方しか変えていない → 後勝ちで正しい
    if (l.updatedAt === r.updatedAt && l.quantity === r.quantity) return i; // 同じ変更（自分の書き込みが戻ってきた）
    return { ...i, quantity: Math.max(0, b.quantity + (l.quantity - b.quantity) + (r.quantity - b.quantity)) };
  });
}

export function mergeData(local: StockData, remote: StockData, base?: StockData): StockData {
  const dead = new Map<string, string>();
  for (const t of [...local.tombstones, ...remote.tombstones]) {
    if (!dead.has(t.id) || t.at > dead.get(t.id)!) dead.set(t.id, t.at);
  }
  const keepTomb = new Date(Date.now() - 90 * 864e5).toISOString(); // 90日より古い削除記録は捨てる
  const history = mergeList(local.history, remote.history, dead).sort((x, y) => (x.at < y.at ? 1 : -1));
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: local.updatedAt > remote.updatedAt ? local.updatedAt : remote.updatedAt,
    items: mergeCounts(mergeList(local.items, remote.items, dead), local, remote, base),
    shoppingList: mergeList(local.shoppingList, remote.shoppingList, dead),
    history,
    shops: mergeList(local.shops, remote.shops, dead),
    categories: mergeList(local.categories, remote.categories, dead).sort((x, y) => x.order - y.order),
    tags: mergeList(local.tags, remote.tags, dead),
    savedViews: mergeList(local.savedViews, remote.savedViews, dead),
    setupDone: local.setupDone || remote.setupDone,
    applied: mergeApplied(local.applied, remote.applied),
    tombstones: [...dead.entries()].filter(([, at]) => at > keepTomb).map(([id, at]) => ({ id, at })),
  };
}

// ---- タグ・絞り込み・保存リスト ----
export function addTag(d: StockData, name: string): { data: StockData; id: string } {
  const exist = d.tags.find((t) => t.name === name);
  if (exist) return { data: d, id: exist.id };
  const id = newId();
  return { data: touch({ ...d, tags: [...d.tags, { id, name }] }), id };
}
export function removeTag(d: StockData, id: string): StockData {
  const t = now();
  return touch({
    ...d,
    tags: d.tags.filter((x) => x.id !== id),
    items: d.items.map((i) => (i.tagIds?.includes(id) ? { ...i, tagIds: i.tagIds.filter((x) => x !== id), updatedAt: t } : i)),
    tombstones: bury(d, [id]),
  });
}

export const isEmptyFilter = (f: Filter) =>
  !f.onlyShort && !f.tagIds?.length && !f.categoryIds?.length && !f.shopIds?.length;

/** 条件の種類どうしは AND、同じ種類の中は OR */
export function matchItem(i: Item, f: Filter): boolean {
  if (f.onlyShort && level(i) === 'ok') return false;
  if (f.tagIds?.length && !f.tagIds.some((t) => i.tagIds?.includes(t))) return false;
  if (f.categoryIds?.length && !f.categoryIds.includes(i.categoryId ?? '')) return false;
  if (f.shopIds?.length && !f.shopIds.includes(i.preferredShopId ?? '')) return false;
  return true;
}

export function matchShopping(s: ShoppingEntry, items: Item[], f: Filter): boolean {
  const item = s.itemId ? items.find((i) => i.id === s.itemId) : undefined;
  if (f.shopIds?.length && !f.shopIds.includes(s.shopId ?? '')) return false;
  if (!item) return !f.tagIds?.length && !f.categoryIds?.length;
  return matchItem(item, { ...f, shopIds: undefined, onlyShort: false });
}

export function saveView(d: StockData, name: string, filter: Filter, id = newId()): StockData {
  const v: SavedView = { id, name, filter, updatedAt: now() };
  const exists = d.savedViews.some((x) => x.id === id);
  return touch({ ...d, savedViews: exists ? d.savedViews.map((x) => (x.id === id ? v : x)) : [...d.savedViews, v] });
}
export function removeView(d: StockData, id: string): StockData {
  return touch({ ...d, savedViews: d.savedViews.filter((x) => x.id !== id), tombstones: bury(d, [id]) });
}

/** 絞り込みに合う不足品を買い物リストへ */
export function addShortMatchingToShopping(d: StockData, f: Filter): StockData {
  return d.items.filter((i) => level(i) !== 'ok' && matchItem(i, f)).reduce((acc, i) => addToShopping(acc, i.id), d);
}

// ---- ホーム用の集計 ----
export function summary(d: StockData, today = new Date()) {
  const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const purchases = d.history.filter((h) => h.reason === 'purchase');
  const monthPurchases = purchases.filter((h) => toLocalMonth(h.at) === month);
  return {
    out: d.items.filter((i) => level(i) === 'out').length,
    low: d.items.filter((i) => level(i) === 'low').length,
    ok: d.items.filter((i) => level(i) === 'ok').length,
    shopping: d.shoppingList.length,
    monthSpend: monthPurchases.reduce((a, h) => a + (h.price ?? 0), 0),
    monthCount: monthPurchases.length,
  };
}
const toLocalMonth = (iso: string) => {
  const x = new Date(iso);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
};

// ---- 初回の初期値 ----
type Tpl = [name: string, unit: string, threshold: number, cat: string, tags?: string[], rough?: boolean];
const TEMPLATE: Tpl[] = [
  ['お米', 'kg', 2, 'food'], ['牛乳', '本', 1, 'food'], ['卵', 'パック', 1, 'food'], ['食パン', '袋', 1, 'food'],
  ['しょうゆ', '本', 1, 'seasoning', [], true], ['砂糖', '袋', 1, 'seasoning', [], true], ['塩', '袋', 1, 'seasoning', [], true], ['サラダ油', '本', 1, 'seasoning', [], true],
  ['トイレットペーパー', 'ロール', 6, 'daily', ['まとめ買い']], ['ティッシュ', '箱', 2, 'daily', ['まとめ買い']],
  ['食器用洗剤', '本', 1, 'daily', [], true], ['洗濯用洗剤', '本', 1, 'daily', [], true], ['ゴミ袋', '袋', 1, 'daily'], ['ラップ', '本', 1, 'daily'],
  ['シャンプー', '本', 1, 'care', [], true], ['歯みがき粉', '本', 1, 'care', [], true], ['ハンドソープ', '本', 1, 'care', [], true],
  ['日焼け止め', '本', 1, 'care', ['夏']], ['虫よけ', '本', 1, 'daily', ['夏']], ['カイロ', '袋', 1, 'daily', ['冬']],
];
const TEMPLATE_CATEGORIES: Category[] = [
  { id: 'food', name: '食品', order: 1 },
  { id: 'seasoning', name: '調味料', order: 2 },
  { id: 'daily', name: '日用品', order: 3 },
  { id: 'care', name: '衛生・ケア', order: 4 },
  { id: 'other', name: 'その他', order: 5 },
];
export const TEMPLATE_PREVIEW = TEMPLATE.map((t) => t[0]);

/** おすすめの品目で始める。数量は0（あとで今ある数を入れてもらう） */
export function applyTemplate(d: StockData): StockData {
  let data: StockData = { ...d, categories: TEMPLATE_CATEGORIES };
  const t = now();
  const READINGS: Record<string, string> = {"お米": "おこめ", "牛乳": "ぎゅうにゅう", "卵": "たまご", "食パン": "しょくぱん", "砂糖": "さとう", "塩": "しお", "サラダ油": "さらだあぶら", "食器用洗剤": "しょっきようせんざい", "洗濯用洗剤": "せんたくようせんざい", "ゴミ袋": "ごみぶくろ", "歯みがき粉": "はみがきこ", "日焼け止め": "ひやけどめ", "虫よけ": "むしよけ"};
  for (const [name, unit, threshold, cat, tags, rough] of TEMPLATE) {
    const tagIds: string[] = [];
    for (const tn of tags ?? []) {
      const r = addTag(data, tn);
      data = r.data;
      tagIds.push(r.id);
    }
    data = { ...data, items: [...data.items, { id: newId(), name, reading: READINGS[name], quantity: rough ? ROUGH.ok : 0, unit, threshold, categoryId: cat, tagIds, mode: rough ? 'rough' : 'count', updatedAt: t }] };
  }
  return touch({ ...data, setupDone: true });
}
export const finishSetup = (d: StockData): StockData => touch({ ...d, setupDone: true });

/** メモ内の URL を取り出す（購入ページなどを開けるように） */
export const urlsIn = (text?: string) => (text?.match(/https?:\/\/[^\s]+/g) ?? []).slice(0, 3);

/** 検索用の正規化: 全角半角・大文字小文字をそろえ、カタカナをひらがなに */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, '');
}

/** 品名・読み・メモ・タグ名のどれかに含まれれば一致 */
export function searchItem(i: Item, query: string, tags: Tag[] = []): boolean {
  const q = normalize(query);
  if (!q) return true;
  const tagNames = (i.tagIds ?? []).map((t) => tags.find((x) => x.id === t)?.name ?? '');
  return [i.name, i.reading ?? '', i.memo ?? '', ...tagNames].some((f) => normalize(f).includes(q));
}

// ---- 履歴の修正・削除、紛失の記録 ----
/** 在庫の数を差分だけ動かす（ざっくり管理の品目と、在庫外の履歴は動かさない） */
function shiftStock(items: Item[], itemId: string, delta: number, t: string): Item[] {
  return items.map((i) =>
    i.id === itemId && !isRough(i) && delta !== 0 ? { ...i, quantity: Math.max(0, i.quantity + delta), updatedAt: t } : i,
  );
}

export type HistoryPatch = { change?: number; shopId?: string; price?: number; note?: string };

/** 履歴を直す。数量を変えた場合は在庫もその差分だけ直す */
export function editHistory(d: StockData, id: string, patch: HistoryPatch): StockData {
  const h = d.history.find((x) => x.id === id);
  if (!h) return d;
  const t = now();
  const next: HistoryEntry = { ...h, ...patch, updatedAt: t, edited: true };
  const delta = (next.change ?? h.change) - h.change;
  return touch({
    ...d,
    items: h.itemId ? shiftStock(d.items, h.itemId, delta, t) : d.items,
    history: d.history.map((x) => (x.id === id ? next : x)),
  });
}

/** 履歴を消す。在庫への影響も取り消す */
export function deleteHistory(d: StockData, id: string): StockData {
  const h = d.history.find((x) => x.id === id);
  if (!h) return d;
  const t = now();
  return touch({
    ...d,
    items: h.itemId ? shiftStock(d.items, h.itemId, -h.change, t) : d.items,
    history: d.history.filter((x) => x.id !== id),
    tombstones: bury(d, [id]),
  });
}

/** なくした・こわした物を記録して在庫から減らす */
export function recordLoss(d: StockData, itemId: string, quantity: number, note?: string): StockData {
  const item = d.items.find((i) => i.id === itemId);
  if (!item || quantity <= 0) return d;
  const t = now();
  const actual = isRough(item) ? -item.quantity : -Math.min(quantity, item.quantity);
  return touch({
    ...d,
    items: d.items.map((i) => (i.id === itemId ? { ...i, quantity: i.quantity + actual, updatedAt: t } : i)),
    history: [{ id: newId(), itemId, itemName: item.name, unit: item.unit, change: actual, reason: 'loss', note, at: t }, ...d.history],
  });
}

// ---- カテゴリの自動推測 ----
// 1) 同じ家の似た名前の品目に付けたカテゴリ（家ごとの使い方を学ぶ）
// 2) 一般的なキーワード → カテゴリ名の候補（家のカテゴリ名に含まれる語で照合）
const CATEGORY_HINTS: [keywords: string[], categoryWords: string[]][] = [
  [['シャンプー', 'リンス', 'コンディショナー', 'ボディソープ', 'ハンドソープ', '石鹸', 'せっけん', '歯', '歯ブラシ', '綿棒', 'マスク', '化粧', 'ひげ', 'カミソリ', '生理', 'ナプキン', 'おむつ', 'オムツ', '目薬', '薬', '絆創膏', 'ばんそうこう', '日焼け', 'コンタクト', 'ローション', 'クリーム'], ['衛生', 'ケア', '日用品']],
  [['ペットフード', 'ペットシーツ', 'ドッグ', 'キャット', '猫', '犬', 'トイレ砂'], ['ペット', '日用品']],
  [['ペーパー', 'ティッシュ', '洗剤', '柔軟剤', '漂白', 'ゴミ袋', 'ごみ袋', 'ラップ', 'ホイル', 'スポンジ', '電池', '乾電池', 'ふきん', 'キッチン', 'ハンガー', '殺虫', '虫よけ', 'カイロ', '消臭', '芳香', '掃除', 'クリーナー', 'フィルター', '袋', 'テープ', '電球'], ['日用品']],
  [['冷凍'], ['冷凍', '食品']],
  [['しょうゆ', '醤油', 'みそ', '味噌', '塩', '砂糖', '酢', 'みりん', '酒', '油', 'オイル', 'ソース', 'ケチャップ', 'マヨ', 'だし', 'コンソメ', 'こしょう', '胡椒', 'スパイス', 'ドレッシング', 'たれ', 'タレ', '小麦粉', '片栗粉', 'ごま', 'わさび', 'からし', 'つゆ'], ['調味料', '食品']],
  [['水', 'お茶', '茶', 'コーヒー', 'ジュース', '牛乳', '豆乳', 'ビール', 'ワイン', '炭酸', '飲料'], ['飲料', '飲み物', '食品']],
  [['米', 'パン', '麺', 'パスタ', 'うどん', 'そば', '卵', 'たまご', '肉', '魚', '野菜', '豆腐', '納豆', 'ハム', 'ベーコン', 'チーズ', 'ヨーグルト', 'バター', '缶詰', 'カレー', 'シリアル', 'お菓子', '菓子', 'ふりかけ', 'のり', '海苔', 'レトルト', 'インスタント', 'カップ'], ['食品']],
];

export function guessCategory(name: string, d: Pick<StockData, 'items' | 'categories'>, excludeId?: string): string | undefined {
  const q = normalize(name);
  if (!q || d.categories.length === 0) return undefined;
  const live = new Set(d.categories.map((c) => c.id));
  // 1) 似た名前の既存品目（完全一致 → 含む）
  const same = d.items.filter((i) => i.id !== excludeId && i.categoryId && live.has(i.categoryId));
  const hit =
    same.find((i) => normalize(i.name) === q || normalize(i.reading ?? '') === q) ??
    same.find((i) => { const n = normalize(i.name); return n.length >= 2 && (q.includes(n) || n.includes(q)); });
  if (hit) return hit.categoryId;
  // 2) キーワード
  for (const [keys, catWords] of CATEGORY_HINTS) {
    if (!keys.some((k) => q.includes(normalize(k)))) continue;
    for (const w of catWords) {
      const c = d.categories.find((x) => x.name.includes(w));
      if (c) return c.id;
    }
  }
  return undefined;
}

// ---- 取り消し ----
type Ent = { id: string; updatedAt?: string };
const LISTS = ['items', 'shoppingList', 'history', 'shops', 'categories', 'tags', 'savedViews'] as const;

/**
 * 操作の取り消し。before→after で変わった物だけを、今のデータ(cur)上で元に戻す。
 * 取り消しの後に同期で入った家族の変更は消さない。戻した物は今の時刻で更新扱いにし、
 * すでに同期された削除記録より新しくして、マージで復活が負けないようにする。
 */
export function undoChange(before: StockData, after: StockData, cur: StockData): StockData {
  // 削除記録と同じ時刻だと復活が負けるので、必ずそれより後にする
  const t = new Date(Math.max(Date.now(), ...cur.tombstones.map((x) => new Date(x.at).getTime() + 1))).toISOString();
  const out = { ...cur } as StockData;
  const newDead: string[] = [];
  const revived = new Set<string>();
  for (const key of LISTS) {
    const b = new Map((before[key] as Ent[]).map((x) => [x.id, x]));
    const a = new Map((after[key] as Ent[]).map((x) => [x.id, x]));
    let list = [...(cur[key] as Ent[])];
    for (const [id, bx] of b) {
      const ax = a.get(id);
      if (ax && JSON.stringify(ax) === JSON.stringify(bx)) continue; // 変わっていない
      const restored = { ...bx, updatedAt: t };
      revived.add(id);
      list = list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? restored : x)) : [...list, restored];
    }
    for (const id of a.keys()) {
      if (b.has(id)) continue; // 操作で新しくできた物は消す
      list = list.filter((x) => x.id !== id);
      newDead.push(id);
    }
    (out as Record<string, unknown>)[key] = list;
  }
  out.history = [...out.history].sort((x, y) => (x.at < y.at ? 1 : -1));
  out.tombstones = [...cur.tombstones.filter((x) => !revived.has(x.id)), ...newDead.map((id) => ({ id, at: t }))];
  out.updatedAt = t;
  return out;
}

// ---- 買い時の予測 ----
export type Prediction = { daysPerUnit: number; expectedDays: number; sinceDays: number; remainDays: number; purchases: number };
const DAY = 864e5;

/**
 * 購入履歴から、次に切れるまでの目安を出す。購入が3回以上ある品目だけ。
 * まとめ買いを考えて「1つあたり何日もつか」で計算する（2本買えば2倍もつ）。
 */
export function predict(item: Item, history: HistoryEntry[], today = new Date()): Prediction | undefined {
  // 同じ日の購入はまとめる
  const byDay = new Map<string, { t: number; q: number }>();
  for (const h of history) {
    if (h.itemId !== item.id || h.reason !== 'purchase' || h.change <= 0) continue;
    const k = h.at.slice(0, 10);
    const cur = byDay.get(k);
    byDay.set(k, { t: Math.min(cur?.t ?? Infinity, new Date(h.at).getTime()), q: (cur?.q ?? 0) + h.change });
  }
  const ps = [...byDay.values()].sort((a, b) => a.t - b.t);
  if (ps.length < 3) return undefined;
  const span = (ps[ps.length - 1].t - ps[0].t) / DAY;
  const used = ps.slice(0, -1).reduce((a, b) => a + b.q, 0);
  if (span <= 0 || used <= 0) return undefined;
  const daysPerUnit = span / used;
  const last = ps[ps.length - 1];
  const expectedDays = last.q * daysPerUnit * (item.paceFactor ?? 1);
  const sinceDays = (today.getTime() - last.t) / DAY;
  return { daysPerUnit, expectedDays, sinceDays, remainDays: expectedDays - sinceDays, purchases: ps.length };
}

/** 予測で「そろそろ」か（残り2割、または3日以内）。足りない物・リスト済み・「まだある」中は除く */
export function predictedSoon(d: StockData, today = new Date()): { item: Item; p: Prediction }[] {
  const inList = new Set(d.shoppingList.map((s) => s.itemId));
  const out: { item: Item; p: Prediction }[] = [];
  for (const item of d.items) {
    if (level(item) !== 'ok' || inList.has(item.id)) continue;
    if (item.snoozeUntil && item.snoozeUntil > today.toISOString()) continue;
    const p = predict(item, d.history, today);
    if (p && p.remainDays <= Math.max(3, p.expectedDays * 0.2)) out.push({ item, p });
  }
  return out.sort((a, b) => a.p.remainDays - b.p.remainDays);
}

/** 予測に「まだある」と答える。もつ日数の3割（最低3日）だけ先送り */
export function snoozePrediction(d: StockData, itemId: string, today = new Date()): StockData {
  const item = d.items.find((i) => i.id === itemId);
  if (!item) return d;
  const p = predict(item, d.history, today);
  const days = Math.max(3, (p?.expectedDays ?? 10) * 0.3);
  const until = new Date(today.getTime() + days * DAY).toISOString();
  const paceFactor = Math.min(3, (item.paceFactor ?? 1) * 1.15);
  return touch({ ...d, items: d.items.map((i) => (i.id === itemId ? { ...i, snoozeUntil: until, paceFactor, updatedAt: now() } : i)) });
}

// ---- 品名から初期値を推測（単位・管理のしかた） ----
const UNIT_HINTS: [string[], string][] = [
  [['トイレットペーパー', 'キッチンペーパー'], 'ロール'], [['ティッシュ'], '箱'], [['卵', 'たまご'], 'パック'], [['米'], 'kg'],
  [['牛乳', '豆乳', '油', 'しょうゆ', '醤油', 'みりん', '酢', 'ソース', 'ケチャップ', 'マヨ', 'ドレッシング', '洗剤', '柔軟剤', 'シャンプー', 'リンス', 'ソープ', 'ラップ', 'ホイル', '水', 'お茶', 'ジュース', 'ビール'], '本'],
  [['パン', 'ゴミ袋', 'ごみ袋', '砂糖', '塩', '小麦粉', 'カイロ', 'パスタ', 'お菓子'], '袋'], [['納豆', '豆腐', 'ヨーグルト', 'ハム', 'ベーコン'], 'パック'], [['電池'], '個'],
];
const ROUGH_HINTS = ['しょうゆ', '醤油', 'みそ', '味噌', '塩', '砂糖', '酢', 'みりん', '油', 'オイル', 'ソース', 'ケチャップ', 'マヨ', 'だし', 'こしょう', '胡椒', 'ドレッシング', '小麦粉', '片栗粉', '洗剤', '柔軟剤', '漂白', 'シャンプー', 'リンス', 'コンディショナー', 'ソープ', '歯みがき', '歯磨き', 'ハンドソープ', '日焼け'];

export function guessDefaults(name: string, d: Pick<StockData, 'items' | 'categories'>): { categoryId?: string; unit?: string; mode?: 'count' | 'rough' } {
  const q = normalize(name);
  if (!q) return {};
  const same = d.items.find((i) => normalize(i.name) === q || normalize(i.reading ?? '') === q);
  if (same) return { categoryId: same.categoryId, unit: same.unit, mode: same.mode ?? 'count' };
  const unit = UNIT_HINTS.find(([ks]) => ks.some((k) => q.includes(normalize(k))))?.[1];
  const mode = ROUGH_HINTS.some((k) => q.includes(normalize(k))) ? 'rough' : 'count';
  return { categoryId: guessCategory(name, d), unit, mode };
}
