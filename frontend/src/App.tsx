import { useEffect, useState } from 'react';
import { matchShortcut } from './keyboard';
import { createAndOpen } from './actions';
import { autosaveEnabled, isDirty, useTabs } from './stores/tabsStore';
import { useTree } from './stores/treeStore';
import { useUi } from './stores/uiStore';
import { Sidebar } from './components/Sidebar';
import { TabsArea } from './components/TabsArea';
import { DialogHost } from './components/DialogHost';
import { MarkerDialogsHost } from './components/MarkerDialogs';
import { useMarkers } from './stores/markersStore';
import { HttpProfileSelect } from './components/HttpProfileSelect';
import { ConfirmKeyDialog } from './components/ConfirmKeyDialog';
import { useConnection } from './stores/connectionStore';
import { useHttpProfile } from './stores/httpProfileStore';
import { useSqlRuns } from './stores/sqlRunStore';
import { useHttpRuns } from './stores/httpRunStore';
import { useWorkflowRuns } from './stores/workflowRunStore';
import { QuickSearch } from './components/QuickSearch';
import { SettingsDialog } from './components/SettingsDialog';
import { ConstantsDialog } from './components/ConstantsDialog';
import { ImportantDialog } from './components/ImportantDialog';
import { CurlImportDialog } from './components/http/CurlImportDialog';
import { startPresence } from './presence';
import { useSources } from './stores/sourcesStore';

/** Disposición de tres zonas: barra superior, panel izquierdo y área principal con pestañas, en uno o dos paneles (P-15). */
export function App() {
  const sidebarVisible = useUi((s) => s.sidebarVisible);
  const notices = useUi((s) => s.notices);
  const hasTabs = useTabs((s) => s.tabs.length > 0);
  const quickSearch = useUi((s) => s.quickSearchOpen);
  const quickSearchQuery = useUi((s) => s.quickSearchQuery);
  const settingsOpen = useUi((s) => s.settingsOpen);
  const constantsOpen = useUi((s) => s.constantsOpen);
  const curlImport = useUi((s) => s.curlImport);
  const importantFor = useUi((s) => s.importantFor);
  const contactLost = useUi((s) => s.contactLost);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([useTree.getState().load(), useUi.getState().load(), useTabs.getState().restore()]).catch((e: Error) =>
      setLoadError(e.message),
    );
    // F-14: las fuentes no bloquean las notas; se vuelven a leer cada vez que la ventana recupera el foco.
    const loadSources = () => void useSources.getState().load().catch(() => {});
    loadSources();
    window.addEventListener('focus', loadSources);
    // K-10: los marcadores, para resaltarlos en su origen.
    void useMarkers.getState().loadList().catch(() => {});
    // C-02: el estado de la conexión no bloquea las notas.
    void useConnection.getState().load();
    // H-63: el perfil activo lo guarda el servidor; sin respuesta, se queda en Local.
    void useHttpProfile
      .getState()
      .load()
      .catch(() => {});
    const stopPresence = startPresence();

    const onKeyDown = (e: KeyboardEvent) => {
      const shortcut = matchShortcut(e);
      if (!shortcut) return;
      e.preventDefault();
      const tabs = useTabs.getState();
      const active = tabs.activeId;
      switch (shortcut) {
        case 'toggleMode': {
          // H-02: las notas HTTP no tienen modos.
          const tab = tabs.tabs.find((t) => t.id === active);
          if (tab && tab.note?.type !== 'http') void tabs.toggleMode(tab.id);
          break;
        }
        case 'save':
          if (active) void tabs.saveNow(active);
          break;
        case 'closeTab':
          if (active) void tabs.close(active);
          break;
        case 'previousTab':
          tabs.cycle(-1);
          break;
        case 'nextTab':
          tabs.cycle(1);
          break;
        case 'execute': {
          // Q-23: Ctrl+Intro ejecuta la nota SQL activa; desde edición, pasa antes a consulta.
          const tab = tabs.tabs.find((t) => t.id === active);
          // H-30: Ctrl+Intro envía la llamada de una nota HTTP.
          if (tab?.note?.type === 'http') {
            void useHttpRuns.getState().execute(tab.id);
            break;
          }
          // W-60: Ctrl+Intro ejecuta el workflow con los valores de la pestaña; desde edición, pasa antes a consulta.
          if (tab?.note?.type === 'workflow') {
            const runWorkflow = async () => {
              if (tab.mode === 'edit') await tabs.toggleMode(tab.id);
              const current = useTabs.getState().tabs.find((t) => t.id === tab.id);
              await useWorkflowRuns.getState().execute(tab.id, current?.workflow?.values ?? {});
            };
            void runWorkflow();
            break;
          }
          if (!tab?.note || tab.note.type !== 'sql') break;
          const run = async () => {
            if (tab.mode === 'edit') await tabs.toggleMode(tab.id);
            await useSqlRuns.getState().execute(tab.id);
          };
          void run();
          break;
        }
        case 'newMarkdown':
          void createAndOpen(null, 'md');
          break;
        case 'newSql':
          void createAndOpen(null, 'sql');
          break;
        case 'toggleSidebar':
          useUi.getState().toggleSidebar();
          break;
        case 'quickSearch':
          useUi.getState().setQuickSearch(true);
          break;
      }
    };
    // N-40: al cerrar la ventana se guarda lo pendiente.
    const onPageHide = () => useTabs.getState().flushOnUnload();
    // N-46: con el guardado manual y cambios pendientes, el navegador pide confirmación al cerrar.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (autosaveEnabled() || !useTabs.getState().tabs.some((t) => t.note && isDirty(t))) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('focus', loadSources);
      stopPresence();
    };
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        {/* U-14 */}
        <img className="brand" src="/litedd-logo.svg" alt="LiteDD" />
        <div className="topbar-end">
          <HttpProfileSelect />
          <button type="button" className="icon-button" aria-label="Ajustes" title="Ajustes" onClick={() => useUi.getState().setSettingsOpen(true)}>
            ⚙
          </button>
        </div>
      </header>
      {contactLost && (
        // U-11
        <div className="contact-banner" role="alert">
          Sin contacto con LiteDD. Reintentando… Los cambios se guardarán al recuperar el contacto.
        </div>
      )}
      <div className="workspace">
        {sidebarVisible && <Sidebar />}
        <main className="main">
          {loadError ? (
            <div className="empty">
              <p className="error-text">No se pudieron cargar las notas: {loadError}</p>
            </div>
          ) : (
            <>
              {hasTabs ? (
                // P-15: uno o dos paneles, cada uno con su barra de pestañas.
                <TabsArea />
              ) : (
                // P-12: sin pestañas, accesos a nueva nota.
                <div className="empty">
                  <h1>LiteDD</h1>
                  <p className="muted">No hay ninguna nota abierta.</p>
                  <div className="empty-actions">
                    <button type="button" onClick={() => void createAndOpen(null, 'md')}>
                      Nueva nota Markdown
                    </button>
                    <button type="button" onClick={() => void createAndOpen(null, 'sql')}>
                      Nueva nota SQL
                    </button>
                    <button type="button" onClick={() => useUi.getState().setQuickSearch(true)} aria-keyshortcuts="Control+K">
                      Búsqueda rápida (Ctrl+K)
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
      {settingsOpen && <SettingsDialog />}
      {constantsOpen && <ConstantsDialog />}
      {curlImport && <CurlImportDialog parentId={curlImport.parentId} />}
      {importantFor && <ImportantDialog key={importantFor} noteId={importantFor} />}
      <DialogHost />
      <MarkerDialogsHost />
      <ConfirmKeyDialog />
      {quickSearch && <QuickSearch key={quickSearchQuery} />}
      <div className="notices" aria-live="polite">
        {notices.map((n) => (
          <div key={n.id} className={`notice notice-${n.kind}`} role={n.kind === 'error' ? 'alert' : 'status'}>
            <span>{n.text}</span>
            <button type="button" aria-label="Cerrar aviso" onClick={() => useUi.getState().dismiss(n.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
