package dev.litedd.lifecycle;

import dev.litedd.store.DataPaths;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;

/**
 * Ventana, enlaces y carpeta en el escritorio. En Linux: google-chrome --app (o xdg-open), google-chrome
 * (o xdg-open) y xdg-open. En otros sistemas, solo para desarrollo, el navegador y el explorador por
 * defecto (ADR-0004).
 */
public final class Desktop {

    private static final Logger log = LoggerFactory.getLogger(Desktop.class);
    private static final boolean LINUX = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("linux");

    private Desktop() {
    }

    /** Clase de ventana; coincide con StartupWMClass y el nombre de packaging/litedd.desktop (ADR-0019). */
    public static final String WINDOW_CLASS = "litedd";

    /** Ciclo de vida, paso 3: Chrome en modo aplicación; si no está, xdg-open. */
    public static void openWindow(String url) {
        if (LINUX) {
            if (!start(chromeCommand(url, DataPaths.stateDir().resolve("chrome")).toArray(String[]::new))) {
                start("xdg-open", url);
            }
            return;
        }
        try {
            java.awt.Desktop.getDesktop().browse(URI.create(url));
        } catch (IOException | RuntimeException e) {
            log.warn("No se pudo abrir la ventana: {}. Abre {} en el navegador.", e.getMessage(), url);
        }
    }

    /**
     * N-95, N-96: trae al frente la ventana de LiteDD (ADR-0045). Solo en Linux y en un hilo aparte; si no se
     * puede, queda en el registro y la nota se abre igualmente.
     */
    public static void raiseWindow() {
        if (!LINUX) {
            return;
        }
        Thread.ofVirtual().name("litedd-raise").start(() -> {
            if (!X11Activator.raise(WINDOW_CLASS)) {
                log.info("No se pudo traer al frente la ventana de LiteDD");
            }
        });
    }

    /**
     * ADR-0019: un perfil propio arranca un proceso de Chrome aparte, de modo que la ventana no se une a un
     * Chrome ya abierto y conserva su clase. Con X11 (también bajo Wayland) la clase es la de --class y el
     * escritorio la asocia al lanzador de LiteDD y a su icono.
     */
    static List<String> chromeCommand(String url, Path profile) {
        return List.of("google-chrome", "--app=" + url, "--class=" + WINDOW_CLASS, "--user-data-dir=" + profile,
                "--ozone-platform=x11", "--no-first-run", "--no-default-browser-check");
    }

    /**
     * N-32: abre un enlace externo en una pestaña del Chrome habitual del usuario, no en la ventana de LiteDD
     * (ADR-0036). Si Chrome no está, y para mailto: y cajonsastre:// (ADR-0054), xdg-open.
     */
    public static void openLink(String url) {
        if (LINUX) {
            boolean opened = linkCommands(url).stream().anyMatch(command -> start(command.toArray(String[]::new)));
            if (!opened) {
                throw new IllegalStateException("No se pudo abrir el enlace " + url);
            }
            return;
        }
        try {
            java.awt.Desktop.getDesktop().browse(URI.create(url));
        } catch (IOException | RuntimeException e) {
            throw new IllegalStateException("No se pudo abrir el enlace " + url, e);
        }
    }

    /** ADR-0036: sin --app ni --user-data-dir, Chrome entrega la URL al proceso del perfil habitual como pestaña nueva. */
    static List<String> browserTabCommand(String url) {
        return List.of("google-chrome", url);
    }

    /**
     * N-32, N-101: los comandos que se prueban en orden en Linux. Los enlaces web van a Chrome y, si no está, a
     * xdg-open; mailto: y cajonsastre:// van a la aplicación que el escritorio tiene asociada (ADR-0054).
     */
    static List<List<String>> linkCommands(String url) {
        boolean web = url.regionMatches(true, 0, "http:", 0, 5) || url.regionMatches(true, 0, "https:", 0, 6);
        List<String> desktop = List.of("xdg-open", url);
        return web ? List.of(browserTabCommand(url), desktop) : List.of(desktop);
    }

    /** X-10: abre la carpeta de datos. */
    public static void openFolder(Path folder) {
        if (LINUX) {
            if (!start("xdg-open", folder.toString())) {
                throw new IllegalStateException("No se pudo abrir la carpeta " + folder);
            }
            return;
        }
        try {
            java.awt.Desktop.getDesktop().open(folder.toFile());
        } catch (IOException | RuntimeException e) {
            throw new IllegalStateException("No se pudo abrir la carpeta " + folder, e);
        }
    }

    /**
     * F-31, ADR-0056: muestra el fichero o la carpeta en el gestor de ficheros, seleccionado. En Linux, la interfaz
     * D-Bus FileManager1 (Nautilus); si falla, xdg-open de la carpeta que lo contiene. En Windows, explorer /select.
     */
    public static void reveal(Path target) {
        if (LINUX) {
            if (!runOk(revealCommand(target)) && !start("xdg-open", target.getParent().toString())) {
                throw new IllegalStateException("No se pudo abrir la carpeta de " + target);
            }
            return;
        }
        if (!start("explorer.exe", "/select," + target)) {
            openFolder(target.getParent());
        }
    }

    /** F-31: ShowItems con la URI del fichero, que el gestor abre con él seleccionado. */
    static List<String> revealCommand(Path target) {
        return List.of("dbus-send", "--session", "--print-reply", "--dest=org.freedesktop.FileManager1", "--type=method_call",
                "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1.ShowItems",
                "array:string:" + target.toUri().toASCIIString(), "string:");
    }

    /** Espera como mucho 5 s a que termine y dice si salió bien. */
    private static boolean runOk(List<String> command) {
        try {
            Process p = new ProcessBuilder(command).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
            return p.waitFor(5, java.util.concurrent.TimeUnit.SECONDS) && p.exitValue() == 0;
        } catch (IOException e) {
            log.debug("No se pudo ejecutar {}: {}", command.getFirst(), e.getMessage());
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static boolean start(String... command) {
        try {
            new ProcessBuilder(command).inheritIO().start();
            return true;
        } catch (IOException e) {
            log.debug("No se pudo ejecutar {}: {}", command[0], e.getMessage());
            return false;
        }
    }
}
