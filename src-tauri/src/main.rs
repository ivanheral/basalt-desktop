// Evita la ventana de consola adicional en builds release de Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    basalt_gui_lib::run()
}
