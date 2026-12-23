import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { parseThroughputLogLine, useThroughputStore } from "@/stores/useThroughputStore";
import { MonitorView } from "./MonitorView";

describe("MonitorView (unificado)", () => {
  beforeEach(() => {
    useThroughputStore.getState().clearSamples();
    useThroughputStore.getState().recordSample({
      id: "chat-demo-1",
      timestampMs: 1797976754000,
      decodeTokPerSec: 42.5,
      prefillTokPerSec: 2350,
      promptTokens: 512,
      outputTokens: 120,
      cachedTokens: 64,
      source: "chat",
    });

    useBasaltStore.setState({
      settings: { ...useBasaltStore.getState().settings, language: "es" },
      logs: [
        {
          id: 10,
          timestampMs: 1797976755000,
          stream: "system",
          level: "info",
          message: "Lanzando (PID 100): basalt serve",
        },
        {
          id: 11,
          timestampMs: 1797976756000,
          stream: "stderr",
          level: "error",
          message: "[server] error: unknown argument: --drafter",
        },
      ],
      loadedModels: {
        serverReachable: true,
        models: [
          {
            id: "swift-qwen4-35b",
            status: "loaded",
            contextLength: 131072,
            asleep: false,
            running: 1,
          },
        ],
        telemetry: {
          uptimeS: 3720,
          gpu: {
            name: "NVIDIA RTX 5090",
            usedMib: 20480,
            totalMib: 32768,
            utilPct: 75,
            tempC: 62,
            powerW: 410,
          },
          ram: { usedGib: 16.4, totalGib: 64.0 },
          concurrency: { running: 1, queued: 0 },
          lastTimings: null,
        },
        processes: [
          {
            pid: 4242,
            name: "basalt.exe",
            commandLine: "basalt.exe serve --config a.json",
            managed: false,
          },
        ],
      },
    });
  });

  it("muestra gráfico tok/s, aviso de unknown argument, telemetría, modelos y sub-pestaña Entorno", () => {
    render(<MonitorView />);
    expect(screen.getByText("Rendimiento en tiempo real (tok/s)")).toBeInTheDocument();
    expect(screen.getAllByText(/42\.5/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("El modelo rechazó argumentos desconocidos al arrancar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Quitar y reintentar.*--drafter/ })).toBeInTheDocument();
    expect(screen.getByText("Telemetría en vivo")).toBeInTheDocument();
    expect(screen.getByText("NVIDIA RTX 5090")).toBeInTheDocument();
    expect(screen.getByText("swift-qwen4-35b")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descargar" })).toBeInTheDocument();
    expect(screen.getByText("PID 4242")).toBeInTheDocument();
    expect(screen.getByText("Externo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parar todos" })).toBeEnabled();

    fireEvent.click(screen.getByRole("tab", { name: "Entorno y Doctor" }));
    expect(screen.getByText("Rutas del entorno local")).toBeInTheDocument();
  });

  it("permite cambiar el diseño del gráfico de tokens entre Área, Barras y Línea", () => {
    render(<MonitorView />);
    const svg = screen.getByRole("img", { name: "Rendimiento en tiempo real (tok/s)" });
    expect(svg).toHaveAttribute("data-chart-design", "area");

    fireEvent.click(screen.getByRole("button", { name: "Barras" }));
    expect(svg).toHaveAttribute("data-chart-design", "bars");

    fireEvent.click(screen.getByRole("button", { name: "Línea" }));
    expect(svg).toHaveAttribute("data-chart-design", "line");
  });

  it("extrae tok/s reales desde líneas de log de Basalt", () => {
    const line =
      "[server] prompt 15455 tokens = 13332 reused + 2123 read in 895 ms (2372.3 tok/s), net read in 777 ms (2732.9 tok/s), 85 generated in 2077 ms (40.9 tok/s)";
    const parsed = parseThroughputLogLine(99, 123456, line);
    expect(parsed).not.toBeNull();
    expect(parsed?.prefillTokPerSec).toBe(2372.3);
    expect(parsed?.decodeTokPerSec).toBe(40.9);
    expect(parsed?.promptTokens).toBe(15455);
    expect(parsed?.outputTokens).toBe(85);
  });
});
