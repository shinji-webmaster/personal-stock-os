import { useState } from 'react';
import { isEmptyFilter, removeView, saveView, type Filter, type SavedView } from '../model';
import { Sheet, type TabProps } from './common';

const toggle = (arr: string[] | undefined, id: string) =>
  arr?.includes(id) ? arr.filter((x) => x !== id) : [...(arr ?? []), id];

/**
 * 保存リスト（名前付きの絞り込み）と、タグ・カテゴリ・店・不足のみの絞り込み。
 * 在庫と買い物リストで同じ部品を使う。季節も「夏」「冬」などのタグで扱う。
 */
export function FilterBar({ data, update, filter, setFilter, showShort = true }: TabProps & { filter: Filter; setFilter: (f: Filter) => void; showShort?: boolean }) {
  const [open, setOpen] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const active = !isEmptyFilter(filter);
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? '';
  const pick = (v: SavedView | null) => {
    setViewId(v?.id ?? null);
    setFilter(v?.filter ?? {});
  };

  const labels: { key: string; text: string; drop: () => void }[] = [
    ...(filter.onlyShort ? [{ key: 'short', text: '不足のみ', drop: () => setFilter({ ...filter, onlyShort: false }) }] : []),
    ...(filter.tagIds ?? []).map((id) => ({ key: `t${id}`, text: `#${name(data.tags, id)}`, drop: () => setFilter({ ...filter, tagIds: toggle(filter.tagIds, id) }) })),
    ...(filter.categoryIds ?? []).map((id) => ({ key: `c${id}`, text: name(data.categories, id) || '未分類', drop: () => setFilter({ ...filter, categoryIds: toggle(filter.categoryIds, id) }) })),
    ...(filter.shopIds ?? []).map((id) => ({ key: `s${id}`, text: name(data.shops, id) || '店の指定なし', drop: () => setFilter({ ...filter, shopIds: toggle(filter.shopIds, id) }) })),
  ];

  return (
    <div className="filterbar">
      <div className="chips" aria-label="保存リスト">
        <button className={`chip ${!viewId && !active ? 'on' : ''}`} onClick={() => pick(null)}>すべて</button>
        {data.savedViews.map((v) => (
          <button key={v.id} className={`chip ${viewId === v.id ? 'on' : ''}`} onClick={() => pick(v)}>★ {v.name}</button>
        ))}
        <button className={`chip outline ${active && !viewId ? 'on-outline' : ''}`} onClick={() => setOpen(true)}>絞り込み{active ? `（${labels.length}）` : ''}</button>
      </div>
      {active && (
        <div className="active-filters">
          {labels.map((l) => (
            <span key={l.key} className="tagchip">{l.text}<button aria-label={`${l.text}を外す`} onClick={() => { setViewId(null); l.drop(); }}>✕</button></span>
          ))}
        </div>
      )}
      {open && (
        <FilterSheet
          tab={{ data, update }}
          initial={filter}
          view={data.savedViews.find((v) => v.id === viewId)}
          showShort={showShort}
          onApply={(f, saved) => { setFilter(f); setViewId(saved ?? null); setOpen(false); }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function FilterSheet({ tab: { data, update }, initial, view, showShort, onApply, onClose }: {
  tab: TabProps; initial: Filter; view?: SavedView; showShort: boolean;
  onApply: (f: Filter, savedId?: string) => void; onClose: () => void;
}) {
  const [f, setF] = useState<Filter>(initial);
  const [saveName, setSaveName] = useState(view?.name ?? '');
  const Group = ({ title, list, keyName, none }: { title: string; list: { id: string; name: string }[]; keyName: 'tagIds' | 'categoryIds' | 'shopIds'; none?: string }) =>
    list.length === 0 && !none ? null : (
      <fieldset className="fgroup">
        <legend>{title}</legend>
        <div className="chips wrap">
          {list.map((x) => (
            <button type="button" key={x.id} className={`chip ${f[keyName]?.includes(x.id) ? 'on' : ''}`} onClick={() => setF({ ...f, [keyName]: toggle(f[keyName], x.id) })}>
              {keyName === 'tagIds' ? '#' : ''}{x.name}
            </button>
          ))}
          {none && (
            <button type="button" className={`chip ${f[keyName]?.includes('') ? 'on' : ''}`} onClick={() => setF({ ...f, [keyName]: toggle(f[keyName], '') })}>{none}</button>
          )}
        </div>
      </fieldset>
    );

  return (
    <Sheet title="絞り込み" onClose={onClose}>
      <div className="form">
        {showShort && (
          <label className="toggle big"><input type="checkbox" checked={!!f.onlyShort} onChange={(e) => setF({ ...f, onlyShort: e.target.checked })} /> 足りない物だけ</label>
        )}
        <Group title="タグ（季節など）" list={data.tags} keyName="tagIds" />
        <Group title="カテゴリ" list={data.categories} keyName="categoryIds" none="未分類" />
        {data.shops.length > 0 && <Group title="お店" list={data.shops} keyName="shopIds" none="店の指定なし" />}
        {data.tags.length === 0 && <p className="hint">タグは品目の編集画面で付けられます（例: 夏、冬、まとめ買い）。</p>}

        <fieldset className="fgroup">
          <legend>この条件をリストとして保存</legend>
          <div className="add-row">
            <input placeholder="例: Costco 週末、夏物" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
            <button type="button" className="btn" disabled={!saveName.trim() || isEmptyFilter(f)} onClick={() => {
              const id = view?.id ?? crypto.randomUUID().slice(0, 18);
              update((d) => saveView(d, saveName.trim(), f, id));
              onApply(f, id);
            }}>{view ? '上書き保存' : '保存'}</button>
          </div>
          <p className="hint">保存したリストは上の★から1タップで呼び出せます。中身はいつも今の在庫で表示されます。</p>
          {view && (
            <button type="button" className="btn danger ghost small" onClick={() => { update((d) => removeView(d, view.id)); onApply({}); }}>「{view.name}」を削除</button>
          )}
        </fieldset>

        <div className="actions">
          <button type="button" className="btn ghost" onClick={() => setF({})}>クリア</button>
          <button type="button" className="btn primary" onClick={() => onApply(f)}>この条件で表示</button>
        </div>
      </div>
    </Sheet>
  );
}
