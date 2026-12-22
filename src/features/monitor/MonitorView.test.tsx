import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { MonitorView } from "./MonitorView";

describe("MonitorView", () => {
  beforeEach(() => {
    useBasaltStore.setState({
      settings: { ...useBasaltStore.getState().settings, language: "es" },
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

  it("muestra telemetría en vivo, modelos cargados y procesos externos con controles de parada", () => {
    render(<MonitorView />);
    expect(screen.getByText("Telemetría en vivo")).toBeInTheDocument();
    expect(screen.getByText("NVIDIA RTX 5090")).toBeInTheDocument();
    expect(screen.getByText("swift-qwen4-35b")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descargar" })).toBeInTheDocument();
    expect(screen.getByText("PID 4242")).toBeInTheDocument();
    expect(screen.getByText("Externo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Parar todos" })).toBeEnabled();
  });
});
