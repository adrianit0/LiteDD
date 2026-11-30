import { create } from 'zustand';
import { api } from '../api';
import type { SourceNode } from '../sources';

/**
 * Nodos de las fuentes de solo lectura (F-10 a F-17, ADR-0056). Se piden al servidor, que los lee del disco, al
 * cargar la aplicación, al recuperar la ventana el foco y con «Actualizar» (F-14).
 */
interface SourcesState {
  nodes: SourceNode[];
  load: () => Promise<void>;
}

let inFlight: Promise<void> | null = null;

export const useSources = create<SourcesState>((set) => ({
  nodes: [],

  load() {
    // Si ya hay una lectura en marcha, se espera a esa en lugar de repetirla.
    inFlight ??= Promise.resolve()
      .then(() => api.sourceTree())
      .then((nodes) => set({ nodes: Array.isArray(nodes) ? nodes : [] }))
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  },
}));
