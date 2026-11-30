import { create } from 'zustand';
import { api } from '../api';
import { parseSourceId } from '../sources';

/**
 * F-22, F-23: caché de imágenes de las fuentes como URL data:, por identificador de nodo. A diferencia de los
 * adjuntos, el fichero puede cambiar tras un `git pull`: forget() la vacía al actualizar.
 */
interface SourceImageCache {
  urls: Record<string, string>;
  failed: Record<string, true>;
  load: (ids: string[]) => void;
  forget: () => void;
}

const pending = new Set<string>();

export const useSourceImages = create<SourceImageCache>((set, get) => ({
  urls: {},
  failed: {},

  load(ids) {
    for (const id of ids) {
      const parsed = parseSourceId(id);
      if (!parsed || get().urls[id] || get().failed[id] || pending.has(id)) continue;
      pending.add(id);
      api
        .sourceImageDataUrl(parsed.sourceId, parsed.path)
        .then((url) => set({ urls: { ...get().urls, [id]: url } }))
        .catch(() => set({ failed: { ...get().failed, [id]: true } }))
        .finally(() => pending.delete(id));
    }
  },

  forget() {
    set({ urls: {}, failed: {} });
  },
}));
