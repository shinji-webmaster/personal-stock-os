import { useState } from 'react';
import { useStock } from './useStock';
import { InventoryTab } from './tabs/InventoryTab';
import { ShoppingTab } from './tabs/ShoppingTab';
import { HistoryTab } from './tabs/HistoryTab';
import { SettingsTab } from './tabs/SettingsTab';
import { level } from './model';
import { HomeTab } from './tabs/HomeTab';
import { Onboarding } from './Onboarding';

type Tab = 'home' | 'inventory' | 'shopping' | 'history' | 'settings';

export default function App() {
  const { data, update, ready, replace, sync } = useStock();
  const [tab, setTab] = useState<Tab>('home');
  const shortCount = data.items.filter((i) => level(i) !== 'ok').length;

  const tabs: { id: Tab; label: string; icon: string; badge?: number }[] = [
    { id: 'home', label: 'ホーム', icon: '⌂' },
    { id: 'inventory', label: '在庫', icon: '▦', badge: shortCount || undefined },
    { id: 'shopping', label: '買い物', icon: '🛒', badge: data.shoppingList.length || undefined },
    { id: 'history', label: '履歴', icon: '⟲' },
    { id: 'settings', label: '設定', icon: '⚙' },
  ];

  if (ready && !data.setupDone && data.items.length === 0) {
    return <Onboarding data={data} update={update} joinShared={() => void sync.joinShared()} />;
  }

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
        {sync.status === 'needLogin' && (
          <div className="callout info">
            <span>家族と共有中のデータを同期するには、もう一度ログインしてください。</span>
            <button className="btn small" onClick={() => void sync.relogin()}>Google でログイン</button>
          </div>
        )}
        {!ready ? (
          <p className="empty">読み込み中…</p>
        ) : tab === 'home' ? (
          <HomeTab data={data} update={update} go={setTab} />
        ) : tab === 'inventory' ? (
          <InventoryTab data={data} update={update} goShopping={() => setTab('shopping')} />
        ) : tab === 'shopping' ? (
          <ShoppingTab data={data} update={update} />
        ) : tab === 'history' ? (
          <HistoryTab data={data} update={update} />
        ) : (
          <SettingsTab data={data} update={update} replace={replace} sync={sync} />
        )}
      </main>
    </div>
  );
}
