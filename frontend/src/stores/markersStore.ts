import { create } from 'zustand';
import { api, ApiError, type Marker, type MarkerWithStatus } from '../api';

/**
 * Marcadores (K-01 a K-41, ADR-0058): la lista para el selector y el autocompletado, el estado de los que se muestran
 * en cajas, la petición de ir a uno y los diálogos de nombre y de selección.
 */
interface NamePrompt {
  title: string;
  value: string;
  confirm: string;
  resolve: (value: string | null) => void;
}

interface MarkersState {
  /** K-21: los más recientes primero. */
  list: Marker[];
  listLoaded: boolean;
  /** K-32, K-34: estado de cada marcador pedido; null si no existe. */
  details: Record<string, MarkerWithStatus | null>;
  loadList: () => Promise<void>;
  /** K-34: pide de nuevo el estado de estos marcadores. */
  load: (ids: string[]) => Promise<void>;
  /** K-31: la vista del origen se desplaza hasta el marcador; seq distingue dos peticiones seguidas. */
  reveal: { originId: string; markerId: string; seq: number } | null;
  requestReveal: (originId: string, markerId: string) => void;
  clearReveal: () => void;
  added: (marker: MarkerWithStatus) => void;
  renamed: (marker: MarkerWithStatus) => void;
  removed: (id: string) => void;
  /** K-03, K-11 */
  namePrompt: NamePrompt | null;
  /** K-21 */
  picker: { resolve: (marker: Marker | null) => void } | null;
}

let listInFlight: Promise<void> | null = null;
let seq = 0;

export const useMarkers = create<MarkersState>((set) => ({
  list: [],
  listLoaded: false,
  details: {},
  reveal: null,
  namePrompt: null,
  picker: null,

  loadList() {
    // Si ya hay una lectura en marcha, se espera a esa.
    listInFlight ??= Promise.resolve()
      .then(() => api.markers())
      .then((list) => set({ list: Array.isArray(list) ? list : [], listLoaded: true }))
      .finally(() => {
        listInFlight = null;
      });
    return listInFlight;
  },

  async load(ids) {
    await Promise.all(
      ids.map(async (id) => {
        try {
          const marker = await api.marker(id);
          set((s) => ({ details: { ...s.details, [id]: marker } }));
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) set((s) => ({ details: { ...s.details, [id]: null } }));
        }
      }),
    );
  },

  requestReveal(originId, markerId) {
    set({ reveal: { originId, markerId, seq: ++seq } });
  },
  clearReveal() {
    set({ reveal: null });
  },

  added(marker) {
    set((s) => ({ list: [marker, ...s.list.filter((m) => m.id !== marker.id)], details: { ...s.details, [marker.id]: marker } }));
  },
  renamed(marker) {
    set((s) => ({
      list: s.list.map((m) => (m.id === marker.id ? { ...m, name: marker.name } : m)),
      details: { ...s.details, [marker.id]: marker },
    }));
  },
  removed(id) {
    set((s) => ({ list: s.list.filter((m) => m.id !== id), details: { ...s.details, [id]: null } }));
  },
}));

/** K-03, K-11: pide un nombre; null si se cancela. */
export function promptName(title: string, value: string, confirm: string): Promise<string | null> {
  return new Promise((resolve) => {
    useMarkers.getState().namePrompt?.resolve(null);
    useMarkers.setState({ namePrompt: { title, value, confirm, resolve } });
  });
}

/** K-21: abre el selector de marcadores; null si se cancela. */
export function pickMarker(): Promise<Marker | null> {
  return new Promise((resolve) => {
    useMarkers.getState().picker?.resolve(null);
    useMarkers.setState({ picker: { resolve } });
  });
}
