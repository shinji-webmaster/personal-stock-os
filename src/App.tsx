import { useState } from 'react';
import { useStock } from './useStock';
import { InventoryTab } from './tabs/InventoryTab';
import { ShoppingTab } from './tabs/ShoppingTab';
import { HistoryTab } from './tabs/HistoryTab';
import { SettingsTab } from './tabs/SettingsTab';
import { level } from './model';

type Tab = 'inventory' | 'shopping' | 'history' | 'settings';

export default function App() {
  const { data, update, ready, replace } = useStock();
  const [tab, setTab] = useState<Tab>('inventory');
  const shortCount = data.items.filter((i) => level(i) !== 'ok').length;

  const tabs: { id: Tab; label: string; icon: string; badge?: number }[] = [
    { id: 'inventory', label: '在庫', icon: '▦', badge: shortCount || undefined },
    { id: 'shopping', label: '買い物', icon: '🛒', badge: data.shoppingList.length || undefined },
    { id: 'history', label: '履歴', icon: '⟲' },
    { id: 'settings', label: '設定', icon: '⚙' },
  ];

  return (
    <div className="app">
      <nav className="tabbar" aria-label="メニュー">
        <div className="brand">おうち在庫</div>
        {tabs.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)} aria-current={tab === t.id}>
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            <span>{t.label}</span>
            {t.badge ? <span className="badge">{t.badge}</span> : null}
          </button>
        ))}
      </nav>
      <main className="content">
        {!ready ? (
          <p className="empty">読み込み中…</p>
        ) : tab === 'inventory' ? (
          <InventoryTab data={data} update={update} goShopping={() => setTab('shopping')} />
        ) : tab === 'shopping' ? (
          <ShoppingTab data={data} update={update} />
        ) : tab === 'history' ? (
          <HistoryTab data={data} />
        ) : (
          <SettingsTab data={data} update={update} replace={replace} />
        )}
      </main>
    </div>
  );
}
