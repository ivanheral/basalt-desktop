# Guía de contribución

¡Gracias por contribuir a **Basalt Desktop**! Este proyecto es open-source y busca ofrecer una interfaz técnica limpia y fiable para [Basalt](https://github.com/jesdga95/basalt).

## Flujo de trabajo

1. Haz un fork del repositorio y crea una rama desde `main`:
   ```bash
   git checkout -b feat/mi-mejora
   ```
2. Implementa tus cambios siguiendo las convenciones del proyecto.
3. Verifica que pasan todas las comprobaciones antes de abrir el Pull Request:
   ```bash
   npm run lint
   npm run typecheck
   npm test
   cargo fmt --manifest-path src-tauri/Cargo.toml --check
   cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
   cargo test --manifest-path src-tauri/Cargo.toml
   ```
4. Abre un Pull Request describiendo claramente el cambio y cómo probarlo.

## Convenciones

- **Commits:** formato [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`, `ci:`).
- **Frontend:** TypeScript estricto, React funcional, validación con Zod, estilos con Tailwind CSS y componentes en `src/components/ui/`.
- **Backend:** Rust idiomático (`cargo fmt` + `cargo clippy`), evitando `.unwrap()` en rutas de producción y propagando errores legibles hacia la interfaz.
- **Seguridad:** los comandos IPC de Tauri deben declarar únicamente los permisos necesarios en `src-tauri/capabilities/default.json` y evitar invocaciones por shell innecesarias.

## Reportar errores o proponer mejoras

Usa las plantillas de Issues en `.github/ISSUE_TEMPLATE/` e incluye:
- Sistema operativo y versión.
- Versión de Basalt Desktop y de Basalt (`basalt doctor --json` si aplica).
- Pasos para reproducir el problema o caso de uso esperado.
