import { create } from 'zustand';
import { api, DEFAULT_CONFIG, type AppConfig } from '../api';

/** Estado de interfaz guardado en la tabla setting (ADR-0005): panel (U-01), plegado (N-01), alto del cuerpo raw (H-19) y reparto de la vista dividida (P-18). */
export const SIDEBAR_MIN = 180;
export const SIDEBAR_MAX = 600;
const SIDEBAR_DEFAULT = 280;
/** H-19, ADR-0039: sin máximo, porque la nota HTTP se desplaza. */
export const HTTP_BODY_MIN = 120;
const HTTP_BODY_DEFAULT = 220;
/** P-18, ADR-0053: fracción del ancho para el panel izquierdo de la vista dividida. */
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;
const SPLIT_DEFAULT = 0.5;
const PERSIST_DELAY = 400;

export interface Notice {
  id: number;
  kind: 'info' | 'error';
  text: string;
}

export type SidebarView = 'tree' | 'trash';

/** U-10: categorías de «Ajustes», en su orden. */
export type SettingsCategory = 'general' | 'connection' | 'sql' | 'references' | 'types' | 'http' | 'headers' | 'environments' | 'data' | 'updates';

interface UiState {
  /** ADR-0009: el panel izquierdo muestra el árbol o la papelera. */
  sidebarView: SidebarView;
  setSidebarView: (view: SidebarView) => void;
  sidebarWidth: number;
  sidebarVisible: boolean;
  /** P-18 */
  splitRatio: number;
  /** H-19: común a todas las notas HTTP. */
  httpBodyHeight: number;
  collapsed: ReadonlySet<string>;
  /** F-13, ADR-0056: las fuentes y sus carpetas empiezan plegadas; aquí van las desplegadas. */
  sourcesExpanded: ReadonlySet<string>;
  toggleSourceExpanded: (id: string) => void;
  notices: Notice[];
  /** N-73 */
  quickSearchOpen: boolean;
  /** N-96: el texto con el que se abre; vacío con Ctrl+K. */
  quickSearchQuery: string;
  setQuickSearch: (open: boolean, query?: string) => void;
  /** N-80: el menú contextual «Etiquetas…» lleva el foco al editor de etiquetas de esa nota. */
  focusTagsFor: string | null;
  setFocusTags: (noteId: string | null) => void;
  /** N-89: la nota cuyo diálogo «Importante…» está abierto. */
  importantFor: string | null;
  setImportantFor: (noteId: string | null) => void;
  /** U-10 */
  config: AppConfig;
  setConfig: (config: AppConfig) => void;
  settingsOpen: boolean;
  /** U-13: la categoría con la que se abre «Ajustes». */
  settingsCategory: SettingsCategory;
  setSettingsOpen: (open: boolean, category?: SettingsCategory) => void;
  /** M-65 */
  constantsOpen: boolean;
  setConstantsOpen: (open: boolean) => void;
  /** H-75: diálogo «Desde cURL…»; parentId es la madre de la nota nueva (null, la raíz). */
  curlImport: { parentId: string | null } | null;
  setCurlImport: (value: { parentId: string | null } | null) => void;
  /** M-67: cambia al guardar las constantes, para volver a analizar las notas SQL abiertas. */
  constantsVersion: number;
  constantsSaved: () => void;
  /** U-11: sin contacto con el servidor. */
  contactLost: boolean;
  setContactLost: (lost: boolean) => void;
  /** R-45: se pidió actualizar y el servidor va a reiniciarse. */
  updating: boolean;
  setUpdating: (updating: boolean) => void;
  load: () => Promise<void>;
  setSidebarWidth: (width: number) => void;
  setHttpBodyHeight: (height: number) => void;
  setSplitRatio: (ratio: number) => void;
  toggleSidebar: () => void;
  toggleCollapsed: (id: string) => void;
  expand: (id: string) => void;
  /** N-09: pliega todas las notas indicadas (las que tienen hijas). */
  collapseAll: (ids: string[]) => void;
  /** N-09: despliega las madres de la nota y pide al árbol que la muestre y le dé el foco. */
  revealNote: (id: string, ancestorIds: string[]) => void;
  /** F-20: despliega las carpetas de un fichero de una fuente y pide al árbol que lo muestre. */
  revealSource: (id: string, ancestorIds: string[]) => void;
  /** N-09: última petición de localizar; seq distingue dos peticiones seguidas de la misma nota. */
  reveal: { id: string; seq: number } | null;
  notify: (text: string, kind?: Notice['kind']) => void;
  dismiss: (id: number) => void;
}

let pending: Record<string, unknown> = {};
let persistTimer: ReturnType<typeof setTimeout> | undefined;
let noticeId = 0;

function persist(changes: Record<string, unknown>) {
  pending = { ...pending, ...changes };
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const batch = pending;
    pending = {};
    api.putSettings(batch).catch(() => {
      // El estado de interfaz no es crítico; se reintentará en el siguiente cambio.
      pending = { ...batch, ...pending };
    });
  }, PERSIST_DELAY);
}

/** Un config.json anterior no trae todos los campos. */
function withDefaults(config: Partial<AppConfig>): AppConfig {
  return { ...DEFAULT_CONFIG, ...config, http: { ...DEFAULT_CONFIG.http, ...(config.http ?? {}) } };
}

const clamp = (w: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));
const splitRatio = (r: number) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(r * 1000) / 1000));
const bodyHeight = (h: number) => Math.max(HTTP_BODY_MIN, Math.round(h));

export const useUi = create<UiState>((set, get) => ({
  sidebarView: 'tree',
  setSidebarView: (view) => set({ sidebarView: view }),
  sidebarWidth: SIDEBAR_DEFAULT,
  sidebarVisible: true,
  splitRatio: SPLIT_DEFAULT,
  httpBodyHeight: HTTP_BODY_DEFAULT,
  collapsed: new Set(),
  sourcesExpanded: new Set(),
  reveal: null,
  notices: [],
  quickSearchOpen: false,
  quickSearchQuery: '',
  setQuickSearch: (open, query = '') => set({ quickSearchOpen: open, quickSearchQuery: open ? query : '' }),
  focusTagsFor: null,
  setFocusTags: (noteId) => set({ focusTagsFor: noteId }),
  importantFor: null,
  setImportantFor: (noteId) => set({ importantFor: noteId }),
  config: DEFAULT_CONFIG,
  setConfig: (config) => set({ config }),
  settingsOpen: false,
  settingsCategory: 'general',
  setSettingsOpen: (open, category = 'general') => set({ settingsOpen: open, settingsCategory: category }),
  constantsOpen: false,
  setConstantsOpen: (open) => set({ constantsOpen: open }),
  curlImport: null,
  setCurlImport: (value) => set({ curlImport: value }),
  constantsVersion: 0,
  constantsSaved: () => set({ constantsVersion: get().constantsVersion + 1 }),
  contactLost: false,
  setContactLost: (lost) => {
    if (get().contactLost !== lost) set({ contactLost: lost });
  },
  updating: false,
  setUpdating: (updating) => set({ updating }),

  async load() {
    const s = await api.getSettings();
    set({
      sidebarWidth: typeof s['ui.sidebarWidth'] === 'number' ? clamp(s['ui.sidebarWidth']) : SIDEBAR_DEFAULT,
      sidebarVisible: s['ui.sidebarVisible'] !== false,
      splitRatio: typeof s['ui.splitRatio'] === 'number' ? splitRatio(s['ui.splitRatio']) : SPLIT_DEFAULT,
      httpBodyHeight: typeof s['ui.httpBodyHeight'] === 'number' ? bodyHeight(s['ui.httpBodyHeight']) : HTTP_BODY_DEFAULT,
      collapsed: new Set(Array.isArray(s['ui.collapsed']) ? (s['ui.collapsed'] as string[]) : []),
      sourcesExpanded: new Set(Array.isArray(s['ui.sourcesExpanded']) ? (s['ui.sourcesExpanded'] as string[]) : []),
      config: s.config && typeof s.config === 'object' ? withDefaults(s.config as Partial<AppConfig>) : DEFAULT_CONFIG,
    });
  },

  setSidebarWidth(width) {
    const w = clamp(width);
    set({ sidebarWidth: w });
    persist({ 'ui.sidebarWidth': w });
  },

  setSplitRatio(ratio) {
    const r = splitRatio(ratio);
    if (r === get().splitRatio) return;
    set({ splitRatio: r });
    persist({ 'ui.splitRatio': r });
  },

  setHttpBodyHeight(height) {
    const h = bodyHeight(height);
    set({ httpBodyHeight: h });
    persist({ 'ui.httpBodyHeight': h });
  },

  toggleSidebar() {
    const visible = !get().sidebarVisible;
    set({ sidebarVisible: visible });
    persist({ 'ui.sidebarVisible': visible });
  },

  toggleCollapsed(id) {
    const next = new Set(get().collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    set({ collapsed: next });
    persist({ 'ui.collapsed': [...next] });
  },

  expand(id) {
    if (!get().collapsed.has(id)) return;
    get().toggleCollapsed(id);
  },

  collapseAll(ids) {
    const next = new Set(ids);
    // F-13: también pliega las fuentes.
    set({ collapsed: next, sourcesExpanded: new Set() });
    persist({ 'ui.collapsed': [...next], 'ui.sourcesExpanded': [] });
  },

  revealNote(id, ancestorIds) {
    const current = get().collapsed;
    if (ancestorIds.some((a) => current.has(a))) {
      const next = new Set(current);
      for (const a of ancestorIds) next.delete(a);
      set({ collapsed: next });
      persist({ 'ui.collapsed': [...next] });
    }
    set({ reveal: { id, seq: (get().reveal?.seq ?? 0) + 1 } });
  },

  toggleSourceExpanded(id) {
    const next = new Set(get().sourcesExpanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    set({ sourcesExpanded: next });
    persist({ 'ui.sourcesExpanded': [...next] });
  },

  revealSource(id, ancestorIds) {
    const current = get().sourcesExpanded;
    if (ancestorIds.some((a) => !current.has(a))) {
      const next = new Set([...current, ...ancestorIds]);
      set({ sourcesExpanded: next });
      persist({ 'ui.sourcesExpanded': [...next] });
    }
    set({ reveal: { id, seq: (get().reveal?.seq ?? 0) + 1 } });
  },

  notify(text, kind = 'info') {
    const id = ++noticeId;
    set({ notices: [...get().notices, { id, kind, text }] });
    setTimeout(() => get().dismiss(id), kind === 'error' ? 8000 : 4000);
  },

  dismiss(id) {
    set({ notices: get().notices.filter((n) => n.id !== id) });
  },
}));
