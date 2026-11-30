package dev.litedd.sources;

import dev.litedd.http.ApiError;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * F-01, ADR-0056: el selector de carpetas del sistema. Devuelve la carpeta elegida o vacío si se cancela. La API
 * nunca recibe una ruta: solo se añade lo que devuelve este selector.
 */
@FunctionalInterface
public interface FolderPicker {

    Optional<Path> pick();

    String TITLE = "Elegir la carpeta de la fuente";

    /** zenity en Linux; en Windows, solo para desarrollo (ADR-0004), el FolderBrowserDialog de PowerShell. */
    static FolderPicker system() {
        boolean linux = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("linux");
        return () -> run(linux ? zenityCommand() : powershellCommand());
    }

    static List<String> zenityCommand() {
        return List.of("zenity", "--file-selection", "--directory", "--title=" + TITLE);
    }

    static List<String> powershellCommand() {
        String script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;"
                + "Add-Type -AssemblyName System.Windows.Forms;"
                + "$o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true};"
                + "$d=New-Object System.Windows.Forms.FolderBrowserDialog;"
                + "$d.Description='" + TITLE + "';"
                + "if($d.ShowDialog($o) -eq 'OK'){[Console]::Out.Write($d.SelectedPath)}";
        return List.of("powershell", "-NoProfile", "-STA", "-Command", script);
    }

    /** Salida 0 con una ruta: la carpeta. Cualquier otra salida: cancelado. Sin el programa: 500 picker_unavailable. */
    private static Optional<Path> run(List<String> command) {
        Process process;
        try {
            process = new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        } catch (IOException e) {
            throw new ApiError(500, "picker_unavailable",
                    "No se pudo abrir el selector de carpetas (" + command.getFirst() + "). En Ubuntu, instala zenity.");
        }
        try (InputStream out = process.getInputStream()) {
            String path = new String(out.readAllBytes(), StandardCharsets.UTF_8).strip();
            int code = process.waitFor();
            return code == 0 && !path.isEmpty() ? Optional.of(Path.of(path)) : Optional.empty();
        } catch (IOException e) {
            return Optional.empty();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        }
    }
}
