import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BASALT_CONFIG } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import App from "./App";

describe("App (Fase 3)", () => {
  beforeEach(() => {
    useBasaltStore.setState({
      activeSection: "configurator",
      updateInfo: null,
      updatingBasalt: false,
      updateProgress: null,
      profiles: [
        {
          id: "perf-1",
          name: "Perfil Demo",
          description: "Perfil de prueba",
          favorite: true,
          executable: null,
          createdAtMs: 1,
          updatedAtMs: 1,
          config: DEFAULT_BASALT_CONFIG,
          extraArgs: [],
        },
      ],
      settings: {
        ...useBasaltStore.getState().settings,
        language: "es",
        activeProfileId: "perf-1",
      },
    });
  });

  it("renderiza la barra de control, perfiles en el lateral y permite cambiar de sección", async () => {
    render(<App />);
    expect(screen.getByText("Basalt Desktop")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Configurador" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar como…" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Comando CLI" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dividir" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "JSON" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ayuda: Contexto máximo" })).toBeInTheDocument();
    expect(screen.getByText("Lanzar")).toBeInTheDocument();
    // Sin sección dedicada de Perfiles ni Favoritos: los perfiles aparecen directamente en el lateral.
    expect(screen.queryByRole("button", { name: "Perfiles" })).not.toBeInTheDocument();
    expect(screen.queryByText("Favoritos")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Perfil Demo" }).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    expect(
      await screen.findByRole("textbox", { name: "Mensaje para el modelo" }, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modelos" }));
    expect(
      await screen.findByText("Instalar modelos .basalt desde Hugging Face", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Agentes" }));
    expect(
      await screen.findByText("Agentes de programación conectados a Basalt", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Monitor y Entorno" }));
    expect(
      await screen.findByText("Rendimiento en tiempo real (tok/s)", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      (await screen.findAllByText("Consola de logs en vivo", {}, { timeout: 5000 })).length,
    ).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("tab", { name: "Entorno y Doctor" }));
    expect(
      await screen.findByText("Rutas del entorno local", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  }, 15000);

  it("muestra el botón de actualización en la cabecera cuando hay nueva release de Basalt", () => {
    useBasaltStore.setState({
      updateInfo: {
        currentVersion: "0.10.2",
        currentRaw: "basalt 0.10.2",
        latestVersion: "0.11.0",
        latestTag: "v0.11.0",
        updateAvailable: true,
        releaseUrl: "https://github.com/jesdga95/basalt/releases/tag/v0.11.0",
        releaseNotes: "Mejoras de rendimiento",
        publishedAt: "2026-12-22T00:00:00Z",
        assetName: "basalt-v0.11.0-windows-x64.zip",
        assetUrl: "https://github.com/jesdga95/basalt/releases/download/v0.11.0/basalt-v0.11.0-windows-x64.zip",
        assetSizeBytes: 50_000_000,
        supportedPlatform: true,
        checkedAtMs: Date.now(),
      },
    });
    render(<App />);
    expect(screen.getByRole("button", { name: "Actualizar v0.11.0" })).toBeInTheDocument();
  });

  it("permite cambiar el idioma de la interfaz en tiempo real desde Ajustes", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    const selector = await screen.findByLabelText("Idioma");
    fireEvent.change(selector, { target: { value: "en" } });
    expect(await screen.findByRole("heading", { name: "Configurator" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Launch" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "ja" } });
    expect(await screen.findByRole("button", { name: "起動" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("言語"), { target: { value: "zh" } });
    expect(await screen.findByRole("button", { name: "启动" })).toBeInTheDocument();
  });
});
