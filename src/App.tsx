import React, { useEffect, useMemo, useRef, useState } from 'react';
import { pickLeastUsedColor } from './core/arrowTypes';
import { createDemoWorkspace } from './core/demoData';
import {
  buildCompositeScene,
  buildGraphDlcUrl,
  computeBounds,
  fetchMapById,
  parseMapData,
  type ParsedGraphDlcUrl,
} from './core/mapCodec';
import { ImportModal } from './components/ImportModal';
import { MapCanvas } from './components/MapCanvas';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import type {
  MainMapState,
  MergeLayer,
  ParsedArrow,
  ThemeMode,
  WorkspaceState,
} from './types/merge';

const STORAGE_KEY = 'graphdlc_merge_workspace_v2';
const THEME_KEY = 'graphdlc_merge_theme_v1';

function makeUid(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function safeParse(rawData: string): ParsedArrow[] {
  try {
    return parseMapData(rawData);
  } catch {
    return [];
  }
}

function hydrateWorkspace(raw: WorkspaceState): WorkspaceState {
  const mainArrows = raw.main.rawData ? safeParse(raw.main.rawData) : raw.main.arrows || [];
  const usedColors: string[] = [];
  return {
    ...raw,
    main: {
      ...raw.main,
      visible: raw.main.visible ?? true,
      arrows: mainArrows,
      bounds: computeBounds(mainArrows),
      clips: raw.main.clips || [],
    },
    merges: (raw.merges || []).map((m) => {
      const arrows = m.rawData ? safeParse(m.rawData) : m.arrows || [];
      const color = m.color || pickLeastUsedColor(usedColors);
      usedColors.push(color);
      return {
        ...m,
        color,
        arrows,
        bounds: computeBounds(arrows),
        clips: m.clips || [],
      };
    }),
  };
}

export const App: React.FC = () => {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [workspace, setWorkspace] = useState<WorkspaceState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return hydrateWorkspace(JSON.parse(saved) as WorkspaceState);
      }
    } catch {
      // fall back to demo
    }
    return createDemoWorkspace();
  });

  const [activeTab, setActiveTab] = useState<string>('main');
  const [selectedMergeUid, setSelectedMergeUid] = useState<string | null>(null);
  const [showRegions, setShowRegions] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    try {
      const serializable: WorkspaceState = {
        ...workspace,
        main: {
          ...workspace.main,
          rawData: workspace.main.rawData.length > 32768 ? '' : workspace.main.rawData,
          arrows: [],
        },
        merges: workspace.merges.map((m) => ({
          ...m,
          rawData: m.rawData.length > 32768 ? '' : m.rawData,
          arrows: [],
        })),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // ignore storage quota errors
    }
  }, [workspace]);

  // Hydrate large cached maps (like "computer") from IndexedDB on initial load
  useEffect(() => {
    if (workspace.main.mapId && !workspace.main.isDemo && workspace.main.arrows.length === 0) {
      scheduleFetchForTarget('main', workspace.main.mapId);
    }
    for (const m of workspace.merges) {
      if (m.mapId && !m.isDemo && m.arrows.length === 0) {
        scheduleFetchForTarget(m.uid, m.mapId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scene = useMemo(
    () => buildCompositeScene(workspace.main, workspace.merges, activeTab, selectedMergeUid),
    [workspace.main, workspace.merges, activeTab, selectedMergeUid],
  );

  const mergeUrl = useMemo(
    () =>
      buildGraphDlcUrl(
        workspace.main.mapId,
        workspace.merges,
        true,
        workspace.main.clips,
      ),
    [workspace.main.mapId, workspace.main.clips, workspace.merges],
  );

  const handleAddMerge = () => {
    const idx = workspace.merges.length;
    const uid = makeUid();
    const color = pickLeastUsedColor(workspace.merges.map((m) => m.color));
    const newMerge: MergeLayer = {
      uid,
      mapId: '',
      name: `Module ${idx + 1}`,
      offsetX: 0,
      offsetY: 0,
      color,
      visible: true,
      rawData: '',
      arrows: [],
      bounds: null,
      clips: [],
    };
    setWorkspace((prev) => ({ ...prev, merges: [...prev.merges, newMerge] }));
    setSelectedMergeUid(uid);
  };

  const handleDeleteMerge = (uid: string) => {
    setWorkspace((prev) => ({
      ...prev,
      merges: prev.merges.filter((m) => m.uid !== uid),
    }));
    if (selectedMergeUid === uid) setSelectedMergeUid(null);
    if (activeTab === uid) setActiveTab('main');
  };

  const fetchTimersRef = useRef<Map<string, number>>(new Map());
  const fetchControllersRef = useRef<Map<string, AbortController>>(new Map());

  const scheduleFetchForTarget = (target: 'main' | string, mapId: string) => {
    const prevTimer = fetchTimersRef.current.get(target);
    if (prevTimer !== undefined) window.clearTimeout(prevTimer);

    const prevCtrl = fetchControllersRef.current.get(target);
    if (prevCtrl) prevCtrl.abort();

    const cleanId = mapId.trim().replace(/^map-/, '');
    if (!cleanId) return;

    const timer = window.setTimeout(async () => {
      const controller = new AbortController();
      fetchControllersRef.current.set(target, controller);

      if (target === 'main') {
        setWorkspace((prev) => ({
          ...prev,
          main: { ...prev.main, loadStatus: 'loading', loadError: undefined },
        }));
      } else {
        setWorkspace((prev) => ({
          ...prev,
          merges: prev.merges.map((m) =>
            m.uid === target ? { ...m, loadStatus: 'loading', loadError: undefined } : m,
          ),
        }));
      }

      try {
        const info = await fetchMapById(cleanId, controller.signal);
        const arrows = parseMapData(info.data);
        const bounds = computeBounds(arrows);

        if (target === 'main') {
          setWorkspace((prev) =>
            prev.main.mapId.trim().replace(/^map-/, '') !== cleanId
              ? prev
              : {
                  ...prev,
                  main: {
                    ...prev.main,
                    rawData: info.data,
                    arrows,
                    bounds,
                    isDemo: false,
                    loadStatus: 'loaded',
                    loadError: undefined,
                  },
                },
          );
        } else {
          setWorkspace((prev) => ({
            ...prev,
            merges: prev.merges.map((m) => {
              if (m.uid !== target) return m;
              if (m.mapId.trim().replace(/^map-/, '') !== cleanId) return m;
              return {
                ...m,
                rawData: info.data,
                arrows,
                bounds,
                isDemo: false,
                loadStatus: 'loaded',
                loadError: undefined,
              };
            }),
          }));
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Ошибка загрузки';
        const errorText = msg.includes('Failed to fetch')
          ? 'CORS-блокировка или нет сети'
          : msg;

        if (target === 'main') {
          setWorkspace((prev) => ({
            ...prev,
            main: { ...prev.main, loadStatus: 'error', loadError: errorText },
          }));
        } else {
          setWorkspace((prev) => ({
            ...prev,
            merges: prev.merges.map((m) =>
              m.uid === target
                ? { ...m, loadStatus: 'error', loadError: errorText }
                : m,
            ),
          }));
        }
      }
    }, 450);

    fetchTimersRef.current.set(target, timer);
  };

  const handleUpdateMain = (patch: Partial<MainMapState>) => {
    const mapIdChanged =
      patch.mapId !== undefined && patch.mapId !== workspace.main.mapId;

    setWorkspace((prev) => ({
      ...prev,
      main: {
        ...prev.main,
        ...patch,
        ...(mapIdChanged
          ? {
              rawData: '',
              arrows: [],
              bounds: null,
              isDemo: false,
              loadStatus: 'idle',
              loadError: undefined,
            }
          : {}),
      },
    }));

    if (mapIdChanged && patch.mapId !== undefined) {
      scheduleFetchForTarget('main', patch.mapId);
    }
  };

  const handleUpdateMerge = (uid: string, patch: Partial<MergeLayer>) => {
    const existing = workspace.merges.find((m) => m.uid === uid);
    const mapIdChanged =
      patch.mapId !== undefined && existing !== undefined && patch.mapId !== existing.mapId;

    setWorkspace((prev) => ({
      ...prev,
      merges: prev.merges.map((m) =>
        m.uid === uid
          ? {
              ...m,
              ...patch,
              ...(mapIdChanged
                ? {
                    rawData: '',
                    arrows: [],
                    bounds: null,
                    isDemo: false,
                    loadStatus: 'idle',
                    loadError: undefined,
                  }
                : {}),
            }
          : m,
      ),
    }));

    if (mapIdChanged && patch.mapId !== undefined) {
      scheduleFetchForTarget(uid, patch.mapId);
    }
  };

  const handleApplyUrl = (parsed: ParsedGraphDlcUrl) => {
    const assignedColors: string[] = [];
    const nextMerges: MergeLayer[] = parsed.merges.map((item, idx) => {
      const existing = workspace.merges.find((m) => m.mapId === item.mapId);
      const color = existing?.color || pickLeastUsedColor(assignedColors);
      assignedColors.push(color);
      return {
        uid: existing?.uid ?? makeUid(),
        mapId: item.mapId,
        name: existing?.name || `Module ${idx + 1}`,
        offsetX: item.offsetX,
        offsetY: item.offsetY,
        color,
        visible: true,
        rawData: existing?.rawData || '',
        arrows: existing?.arrows || [],
        bounds: existing?.bounds || null,
        clips: item.clips,
      };
    });

    const mainChanged =
      Boolean(parsed.mainId) && parsed.mainId !== workspace.main.mapId;

    setWorkspace((prev) => ({
      ...prev,
      main: {
        ...prev.main,
        mapId: parsed.mainId || prev.main.mapId,
        clips: parsed.mainClips,
        ...(mainChanged
          ? { rawData: '', arrows: [], bounds: null, isDemo: false, loadStatus: 'idle' }
          : {}),
      },
      merges: nextMerges,
    }));

    if (mainChanged) {
      scheduleFetchForTarget('main', parsed.mainId);
    }
    for (const m of nextMerges) {
      if (m.arrows.length === 0 && m.mapId) {
        scheduleFetchForTarget(m.uid, m.mapId);
      }
    }
    setActiveTab('main');
  };

  return (
    <div className="app-shell">
      <Sidebar
        main={workspace.main}
        merges={workspace.merges}
        selectedMergeUid={selectedMergeUid}
        onSelectMerge={setSelectedMergeUid}
        onAddMerge={handleAddMerge}
        onDeleteMerge={handleDeleteMerge}
        onUpdateMain={handleUpdateMain}
        onUpdateMerge={handleUpdateMerge}
      />

      <div className="main-column">
        <TopBar
          activeTab={activeTab}
          merges={workspace.merges}
          mergeUrl={mergeUrl}
          theme={theme}
          showRegions={showRegions}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            if (tab !== 'main') setSelectedMergeUid(tab);
          }}
          onAddMerge={handleAddMerge}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onToggleRegions={() => setShowRegions((v) => !v)}
          onOpenImportModal={() => setImportOpen(true)}
        />

        <main className="preview-pane">
          <MapCanvas
            scene={scene}
            activeTab={activeTab}
            selectedMergeUid={selectedMergeUid}
            theme={theme}
            showRegions={showRegions}
            onSelectMerge={setSelectedMergeUid}
            onOpenMergeTab={(uid) => {
              setSelectedMergeUid(uid);
              setActiveTab(uid);
            }}
            onUpdateMergeOffset={(uid, offsetX, offsetY) =>
              handleUpdateMerge(uid, { offsetX, offsetY })
            }
            onUpdateClipCoords={(ownerUid, clipUid, x1, y1, x2, y2) => {
              if (ownerUid === 'main') {
                setWorkspace((prev) => ({
                  ...prev,
                  main: {
                    ...prev.main,
                    clips: prev.main.clips.map((c) =>
                      c.uid === clipUid ? { ...c, x1, y1, x2, y2 } : c,
                    ),
                  },
                }));
              } else {
                setWorkspace((prev) => ({
                  ...prev,
                  merges: prev.merges.map((m) =>
                    m.uid === ownerUid
                      ? {
                          ...m,
                          clips: m.clips.map((c) =>
                            c.uid === clipUid ? { ...c, x1, y1, x2, y2 } : c,
                          ),
                        }
                      : m,
                  ),
                }));
              }
            }}
          />
        </main>
      </div>

      {importOpen && (
        <ImportModal
          onClose={() => setImportOpen(false)}
          onApplyUrl={handleApplyUrl}
        />
      )}
    </div>
  );
};

export default App;
