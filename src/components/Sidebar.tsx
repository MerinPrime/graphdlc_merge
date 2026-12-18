import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ClipMode, ClipZone, MainMapState, MergeLayer } from '../types/merge';

interface SidebarProps {
  main: MainMapState;
  merges: MergeLayer[];
  selectedMergeUid: string | null;
  onSelectMerge: (uid: string | null) => void;
  onAddMerge: () => void;
  onDeleteMerge: (uid: string) => void;
  onUpdateMain: (patch: Partial<MainMapState>) => void;
  onUpdateMerge: (uid: string, patch: Partial<MergeLayer>) => void;
}

function makeClipUid(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

interface ClipListEditorProps {
  clips: ClipZone[];
  onChange: (clips: ClipZone[]) => void;
}

const ClipListEditor: React.FC<ClipListEditorProps> = ({ clips, onChange }) => {
  const handleAdd = () => {
    onChange([
      ...clips,
      { uid: makeClipUid(), mode: 'keep', x1: 0, y1: 0, x2: 4, y2: 4 },
    ]);
  };

  const handleUpdate = (uid: string, patch: Partial<ClipZone>) => {
    onChange(clips.map((c) => (c.uid === uid ? { ...c, ...patch } : c)));
  };

  const handleDelete = (uid: string) => {
    onChange(clips.filter((c) => c.uid !== uid));
  };

  return (
    <div className="clip-section">
      <div className="clip-header">
        <span>Clip / Cut зоны</span>
        <button type="button" className="mini-btn" onClick={handleAdd}>
          <Plus size={12} /> Зона
        </button>
      </div>

      {clips.map((clip) => (
        <div key={clip.uid} className={`clip-item mode-${clip.mode}`}>
          <div className="clip-item-top">
            <div className="clip-mode-group">
              <button
                type="button"
                className={`clip-mode-btn ${clip.mode === 'keep' ? 'active-keep' : ''}`}
                onClick={() => handleUpdate(clip.uid, { mode: 'keep' as ClipMode })}
              >
                Обрезать (оставить)
              </button>
              <button
                type="button"
                className={`clip-mode-btn ${clip.mode === 'cut' ? 'active-cut' : ''}`}
                onClick={() => handleUpdate(clip.uid, { mode: 'cut' as ClipMode })}
              >
                Вырезать
              </button>
            </div>
            <button
              type="button"
              className="icon-tiny danger"
              onClick={() => handleDelete(clip.uid)}
            >
              <Trash2 size={12} />
            </button>
          </div>

          <div className="clip-coords-grid">
            <label>
              x1
              <input
                type="number"
                value={clip.x1}
                onChange={(e) =>
                  handleUpdate(clip.uid, {
                    x1: Number.parseInt(e.target.value || '0', 10) || 0,
                  })
                }
              />
            </label>
            <label>
              y1
              <input
                type="number"
                value={clip.y1}
                onChange={(e) =>
                  handleUpdate(clip.uid, {
                    y1: Number.parseInt(e.target.value || '0', 10) || 0,
                  })
                }
              />
            </label>
            <label>
              x2
              <input
                type="number"
                value={clip.x2}
                onChange={(e) =>
                  handleUpdate(clip.uid, {
                    x2: Number.parseInt(e.target.value || '0', 10) || 0,
                  })
                }
              />
            </label>
            <label>
              y2
              <input
                type="number"
                value={clip.y2}
                onChange={(e) =>
                  handleUpdate(clip.uid, {
                    y2: Number.parseInt(e.target.value || '0', 10) || 0,
                  })
                }
              />
            </label>
          </div>
        </div>
      ))}
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  main,
  merges,
  selectedMergeUid,
  onSelectMerge,
  onAddMerge,
  onDeleteMerge,
  onUpdateMain,
  onUpdateMerge,
}) => {
  const [mainOpen, setMainOpen] = useState(false);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">Модули</span>
        <button type="button" className="mini-btn accent" onClick={onAddMerge}>
          <Plus size={13} /> Добавить
        </button>
      </div>

      <div className="sidebar-scroll">
        {/* Main accordion item */}
        <div
          className={`accordion-item ${mainOpen ? 'open' : ''} ${main.visible === false ? 'hidden-layer' : ''}`}
        >
          <div className="accordion-header" onClick={() => setMainOpen((v) => !v)}>
            {mainOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span className="badge-main">MAIN</span>
            <span className="accordion-name">{main.name.trim() || main.mapId || 'Main'}</span>

            <div className="accordion-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="icon-tiny"
                onClick={() => onUpdateMain({ visible: main.visible === false })}
              >
                {main.visible !== false ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </div>
          </div>

          {mainOpen && (
            <div className="accordion-body">
              <div className="field-row">
                <label>Название</label>
                <input
                  type="text"
                  value={main.name}
                  onChange={(e) => onUpdateMain({ name: e.target.value })}
                  placeholder="Main"
                />
              </div>

              <div className="field-row">
                <label>Map ID</label>
                <input
                  type="text"
                  value={main.mapId}
                  onChange={(e) => onUpdateMain({ mapId: e.target.value })}
                  placeholder="xyz123"
                />
                {main.loadStatus === 'loading' && (
                  <span className="load-status">Загрузка...</span>
                )}
                {main.loadStatus === 'error' && (
                  <span className="load-status error">{main.loadError}</span>
                )}
              </div>

              <ClipListEditor
                clips={main.clips}
                onChange={(clips) => onUpdateMain({ clips })}
              />
            </div>
          )}
        </div>

        {/* Merge modules accordion */}
        {merges.map((m) => {
          const isOpen = m.uid === selectedMergeUid;
          return (
            <div
              key={m.uid}
              className={`accordion-item ${isOpen ? 'open' : ''} ${!m.visible ? 'hidden-layer' : ''}`}
            >
              <div
                className="accordion-header"
                onClick={() => onSelectMerge(isOpen ? null : m.uid)}
              >
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span className="color-dot" style={{ backgroundColor: m.color }} />
                <span className="accordion-name">
                  {m.name.trim() || m.mapId || 'Модуль'}
                </span>
                <span className="accordion-coords">
                  {m.offsetX}:{m.offsetY}
                </span>

                <div className="accordion-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="icon-tiny"
                    onClick={() => onUpdateMerge(m.uid, { visible: !m.visible })}
                  >
                    {m.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button
                    type="button"
                    className="icon-tiny danger"
                    onClick={() => onDeleteMerge(m.uid)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="accordion-body">
                  <div className="field-row">
                    <label>Название</label>
                    <input
                      type="text"
                      value={m.name}
                      onChange={(e) => onUpdateMerge(m.uid, { name: e.target.value })}
                      placeholder="Модуль X"
                    />
                  </div>

                  <div className="field-row">
                    <label>Map ID</label>
                    <input
                      type="text"
                      value={m.mapId}
                      onChange={(e) => onUpdateMerge(m.uid, { mapId: e.target.value })}
                      placeholder="xyz123"
                    />
                    {m.loadStatus === 'loading' && (
                      <span className="load-status">Загрузка...</span>
                    )}
                    {m.loadStatus === 'error' && (
                      <span className="load-status error">{m.loadError}</span>
                    )}
                  </div>

                  <div className="coords-grid">
                    <div className="field-row">
                      <label>Offset X</label>
                      <input
                        type="number"
                        value={m.offsetX}
                        onChange={(e) =>
                          onUpdateMerge(m.uid, {
                            offsetX: Number.parseInt(e.target.value || '0', 10) || 0,
                          })
                        }
                      />
                    </div>
                    <div className="field-row">
                      <label>Offset Y</label>
                      <input
                        type="number"
                        value={m.offsetY}
                        onChange={(e) =>
                          onUpdateMerge(m.uid, {
                            offsetY: Number.parseInt(e.target.value || '0', 10) || 0,
                          })
                        }
                      />
                    </div>
                  </div>

                  <ClipListEditor
                    clips={m.clips}
                    onChange={(clips) => onUpdateMerge(m.uid, { clips })}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
