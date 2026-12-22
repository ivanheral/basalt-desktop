import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useBasaltStore } from "@/stores/useBasaltStore";
import App from "./App";

describe("App (Fase 3)", () => {
  beforeEach(() => {
    useBasaltStore.setState({
      activeSection: "configurator",
      updateInfo: null,
      updatingBasalt: false,
      updateProgress: null,
      settings: {
        ...useBasaltStore.getState().settings,
        language: "es",
      },
    });
  });

  it("renderiza la barra de control, el configurador y permite cambiar de sección", async () => {
    render(<App />);
    expect(screen.getByText("Basalt Desktop")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Configurador" })).toBeInTheDocument();
    expect(screen.getByText("basalt_config.json")).toBeInTheDocument();
    expect(screen.getByText("Lanzar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Chat" }));
    expect(
      await screen.findByText("Chat con el modelo cargado", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modelos HF" }));
    expect(
      await screen.findByText("Instalar modelos .basalt desde Hugging Face", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Agentes" }));
    expect(
      await screen.findByText("Agentes de programación conectados a Basalt", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Perfiles" }));
    expect(
      await screen.findByText("Guardar configuración actual como perfil", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Entorno y Doctor" }));
    expect(
      await screen.findByText("Rutas del entorno local", {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Monitor y Logs" }));
    expect(
      await screen.findByText("Consola de logs en vivo", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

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

  it("permite cambiar el idioma de la interfaz en tiempo real", async () => {
    render(<App />);
    const selector = screen.getByLabelText("Idioma");
    fireEvent.change(selector, { target: { value: "en" } });
    expect(await screen.findByRole("heading", { name: "Configurator" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Launch" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "ja" } });
    expect(await screen.findByRole("button", { name: "起動" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("言語"), { target: { value: "zh" } });
    expect(await screen.findByRole("button", { name: "启动" })).toBeInTheDocument();
  });
});
