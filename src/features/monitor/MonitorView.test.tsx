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
          driver: "580.12",
          cuda: "13.1",
          cpuPct: 24.5,
          diskReadMb: 112.4,
          liveState: "generating",
          liveTokS: 44.2,
          gpu: {
            index: 0,
            name: "NVIDIA RTX 5090",
            bus: "0000:01:00.0",
            usedMib: 20480,
            totalMib: 32768,
            peakMib: 22528,
            utilPct: 75,
            tempC: 62,
            powerW: 410,
            powerLimitW: 575,
            smClockMhz: 2790,
            memClockMhz: 14001,
            pcieGen: 5,
            pcieGenMax: 5,
            pcieWidth: 16,
            pcieRxMb: 920,
            pcieTxMb: 280,
            h2dGbps: 49.2,
            source: "metrics",
          },
          gpus: [
            {
              index: 0,
              name: "NVIDIA RTX 5090",
              bus: "0000:01:00.0",
              usedMib: 20480,
              totalMib: 32768,
              peakMib: 22528,
              utilPct: 75,
              tempC: 62,
              powerW: 410,
              powerLimitW: 575,
              smClockMhz: 2790,
              memClockMhz: 14001,
              pcieGen: 5,
              pcieGenMax: 5,
              pcieWidth: 16,
              pcieRxMb: 920,
              pcieTxMb: 280,
              h2dGbps: 49.2,
              source: "metrics",
            },
          ],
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

  it("muestra gráfico tok/s, aviso de unknown argument, telemetría minimalista, logs simples y sub-pestaña Entorno", () => {
    render(<MonitorView />);
    expect(screen.getByText("Rendimiento en tiempo real (tok/s)")).toBeInTheDocument();
    expect(screen.getAllByText(/42\.5/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("El modelo rechazó argumentos desconocidos al arrancar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Quitar y reintentar.*--drafter/ })).toBeInTheDocument();
    expect(screen.getByText("Telemetría en vivo")).toBeInTheDocument();
    expect(screen.getByText(/NVIDIA RTX 5090/)).toBeInTheDocument();
    expect(screen.getByText(/2790\/14001 MHz/)).toBeInTheDocument();
    expect(screen.getByText(/Gen5\/5×16/)).toBeInTheDocument();
    expect(screen.getByText(/410\/575 W/)).toBeInTheDocument();
    // Sección "Modelos y procesos activos" eliminada.
    expect(screen.queryByText("Modelos y procesos activos")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Descargar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Parar todos" })).not.toBeInTheDocument();
    // Consola de logs muestra el log con filtro compacto en la misma fila de pestañas (sin Auto-scroll/Exportar).
    expect(screen.getByText("Lanzando (PID 100): basalt serve")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Auto-scroll" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Errores" }));
    expect(screen.queryByText("Lanzando (PID 100): basalt serve")).not.toBeInTheDocument();
    expect(screen.getByText("[server] error: unknown argument: --drafter")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar en logs…"), {
      target: { value: "PID 100" },
    });
    expect(screen.getByText("Lanzando (PID 100): basalt serve")).toBeInTheDocument();
    expect(screen.queryByText("[server] error: unknown argument: --drafter")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Buscar en logs…"), { target: { value: "" } });
    // Solo queda el botón icono de limpiar del gráfico tok/s, ninguno en la consola de logs.
    expect(screen.getAllByRole("button", { name: "Limpiar gráfico" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("tab", { name: "Entorno y Doctor" }));
    expect(screen.getByText("Rutas del entorno local")).toBeInTheDocument();
  });

  it("no persiste muestras de rendimiento tok/s en localStorage", () => {
    const store = new Map<string, string>();
    const origDesc = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() {
          return store.size;
        },
      } as Storage,
      configurable: true,
    });
    try {
      useThroughputStore.getState().recordSample({
        id: "mem-only-1",
        timestampMs: Date.now(),
        decodeTokPerSec: 88,
        prefillTokPerSec: 1200,
        promptTokens: 100,
        outputTokens: 50,
        cachedTokens: 0,
        source: "chat",
      });
      expect(store.get("basalt-desktop-throughput-v1")).toBeUndefined();
      expect(useThroughputStore.getState().samples.some((s) => s.id === "mem-only-1")).toBe(true);
    } finally {
      if (origDesc) Object.defineProperty(window, "localStorage", origDesc);
      else Reflect.deleteProperty(window, "localStorage");
    }
  });

  it("renderiza únicamente el gráfico de área y lo mantiene visible tras limpiarlo", () => {
    render(<MonitorView />);
    const svg = screen.getByRole("img", { name: "Rendimiento en tiempo real (tok/s)" });
    expect(svg).toHaveAttribute("data-chart-design", "area");
    expect(screen.queryByRole("button", { name: "Barras" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Línea" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar gráfico" }));
    expect(useThroughputStore.getState().samples).toHaveLength(0);
    expect(screen.getByRole("img", { name: "Rendimiento en tiempo real (tok/s)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ir a Chat" })).toBeInTheDocument();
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

  it("muestra acciones guiadas para sin vision, arquitectura no soportada y uv.lock incompatible", () => {
    useBasaltStore.setState({
      logs: [
        { id: 1, timestampMs: 1, stream: "system", level: "info", message: "Lanzando (PID 700): basalt.exe" },
        { id: 2, timestampMs: 2, stream: "stderr", level: "error", message: "this model file has no vision projector (vision/mmproj); drop --vision" },
        { id: 3, timestampMs: 3, stream: "stderr", level: "error", message: "no dialect for architecture 'nemotron_h_moe'" },
        {
          id: 4,
          timestampMs: 4,
          stream: "stderr",
          level: "error",
          message:
            "the Python environment of C:\\py\\python.exe has pillow 12.3.0 (uv.lock: 13.0.0): run `uv sync` in C:\\basalt-src",
        },
      ],
    });

    render(<MonitorView />);
    expect(screen.getByText("Este modelo no incluye proyector de visión")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar --vision y reintentar" })).toBeInTheDocument();
    expect(screen.getByText("Arquitectura no soportada por este binario")).toBeInTheDocument();
    expect(screen.getByText("nemotron_h_moe")).toBeInTheDocument();
    expect(screen.getByText("Entorno Python incompatible con uv.lock")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ejecutar uv sync y reintentar" })).toBeInTheDocument();
  });

  it("muestra el botón para desactivar el drafter (--spec 0) ante error OOM con verify-window activo", () => {
    const prevConfig = useBasaltStore.getState().config;
    const prevExtra = useBasaltStore.getState().extraArgsRaw;
    useBasaltStore.setState({
      extraArgsRaw: "",
      config: {
        ...prevConfig,
        models: [
          {
            ...prevConfig.models[0],
            "max-context": 65536,
            spec: 16,
            vision: "dynamic",
          },
        ],
      },
      logs: [
        { id: 1, timestampMs: 1, stream: "system", level: "info", message: "Lanzando (PID 900): basalt.exe" },
        {
          id: 2,
          timestampMs: 2,
          stream: "stderr",
          level: "error",
          message:
            "[server] error: muse-glimmer did not load: --max-context 65536 needs 1789 MiB, 1761 MiB available; lower --max-context",
        },
      ],
    });
    const { unmount } = render(<MonitorView />);
    try {
      expect(screen.getByRole("button", { name: /Bajar contexto a 32.?768/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Quitar visión y reintentar" })).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Desactivar drafter (--spec 0) y reintentar" }),
      ).toBeInTheDocument();
    } finally {
      unmount();
      useBasaltStore.setState({ config: prevConfig, extraArgsRaw: prevExtra });
    }
  });
});
