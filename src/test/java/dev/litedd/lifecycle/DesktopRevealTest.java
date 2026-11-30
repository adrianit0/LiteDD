package dev.litedd.lifecycle;

import org.junit.jupiter.api.Test;

import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

/** F-31, ADR-0056: «Mostrar en carpeta» con la interfaz D-Bus del gestor de ficheros. */
class DesktopRevealTest {

    @Test
    void f31_reveal_command_uses_the_file_manager_interface() {
        String command = String.join(" ", Desktop.revealCommand(Path.of("docs", "guía de uso.md").toAbsolutePath()));
        assertThat(command).startsWith("dbus-send --session")
                .contains("org.freedesktop.FileManager1.ShowItems")
                .contains("array:string:file:")
                .contains("gu%C3%ADa%20de%20uso.md");
    }
}
