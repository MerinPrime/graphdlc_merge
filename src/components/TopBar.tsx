import React, { useState } from 'react';
import { Check, Copy, Link2, Moon, Plus, SquareDashed, Sun } from 'lucide-react';
import type { MergeLayer, ThemeMode } from '../types/merge';

interface TopBarProps {
  activeTab: string;
  merges: MergeLayer[];
  mergeUrl: string;
  theme: ThemeMode;
  showRegions: boolean;
  onSelectTab: (tab: string) => void;
  onAddMerge: () => void;
  onToggleTheme: () => void;
  onToggleRegions: () => void;
  onOpenImportModal: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  merges,
  mergeUrl,
  theme,
  showRegions,
  onSelectTab,
  onAddMerge,
  onToggleTheme,
  onToggleRegions,
  onOpenImportModal,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(mergeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <header className="topbar">
      <nav className="tabs-strip" aria-label="Вкладки карт">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'main' ? 'active' : ''}`}
          onClick={() => onSelectTab('main')}
        >
          <span>Main</span>
        </button>

        {merges.map((m) => (
          <button
            key={m.uid}
            type="button"
            className={`tab-btn ${activeTab === m.uid ? 'active' : ''} ${!m.visible ? 'dimmed' : ''}`}
            onClick={() => onSelectTab(m.uid)}
          >
            <span className="color-dot" style={{ backgroundColor: m.color }} />
            <span className="tab-label">{m.name.trim() || m.mapId || 'Модуль'}</span>
            <span className="tab-coords">
              {m.offsetX}:{m.offsetY}
            </span>
          </button>
        ))}

        <button type="button" className="tab-add-btn" onClick={onAddMerge}>
          <Plus size={14} />
        </button>
      </nav>

      <div className="topbar-actions">
        <button
          type="button"
          className={`icon-btn ${showRegions ? 'active' : ''}`}
          onClick={onToggleRegions}
        >
          <SquareDashed size={14} />
          <span className="btn-label">Регионы</span>
        </button>

        <button type="button" className="icon-btn" onClick={onOpenImportModal}>
          <Link2 size={14} />
          <span className="btn-label">Импорт URL</span>
        </button>

        <button type="button" className="icon-btn primary" onClick={handleCopyUrl}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span className="btn-label">{copied ? 'Скопировано' : 'Merge URL'}</span>
        </button>

        <button type="button" className="icon-btn" onClick={onToggleTheme}>
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </header>
  );
};
