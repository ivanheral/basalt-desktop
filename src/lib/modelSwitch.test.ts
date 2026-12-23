import { describe, expect, it } from "vitest";
import {
  extractUnknownArguments,
  extractVramOomContextError,
  findMatchingProfileForModel,
  getUnsupportedConfigFlags,
  removeFlagFromCliArgs,
  removeFlagFromConfig,
  stepDownContext,
} from "./modelSwitch";
import type { BasaltConfigV2, LogEntry, ProfileRecord } from "@/types/config";

describe("modelSwitch", () => {
  const sampleConfig: BasaltConfigV2 = {
    version: 2,
    models: [
      {
        model: "C:\\models\\Swift-Qwen4.basalt",
        alias: "swift-qwen4",
        drafter: "dflash2",
        "ple-io": "direct",
        kv: "nvfp4",
        "max-context": 131072,
      },
    ],
    engine: {
      "expert-profile-save": "C:\\data\\qwen.prof",
      "ram-reserve-mib": 2048,
    },
  };

  it("detecta flags no soportadas usando la salida real de --list-flags", () => {
    const supported = ["--kv", "--max-context", "--ram-reserve-mib"];
    const unsupported = getUnsupportedConfigFlags(
      sampleConfig,
      supported,
      0,
      "--spec 8 --kv nvfp4",
    );
    expect(unsupported).toContain("drafter");
    expect(unsupported).toContain("ple-io");
    expect(unsupported).toContain("expert-profile-save");
    expect(unsupported).toContain("spec");
    expect(unsupported).not.toContain("kv");
    expect(unsupported).not.toContain("alias");
  });

  it("detecta unknown argument en logs del último arranque y elimina la flag", () => {
    const logs: LogEntry[] = [
      { id: 1, timestampMs: 1, stream: "system", level: "info", message: "Lanzando (PID 1): old" },
      { id: 2, timestampMs: 2, stream: "stderr", level: "error", message: "unknown argument: --obsolete" },
      { id: 3, timestampMs: 3, stream: "system", level: "info", message: "Lanzando (PID 2): new" },
      {
        id: 4,
        timestampMs: 4,
        stream: "stderr",
        level: "error",
        message: "error: unknown argument: --drafter (requested --kv nvfp4)",
      },
    ];
    expect(extractUnknownArguments(logs)).toEqual(["drafter"]);

    const cleaned = removeFlagFromConfig(sampleConfig, "drafter");
    expect(cleaned.models[0].drafter).toBeUndefined();
    expect(cleaned.models[0].kv).toBe("nvfp4");
    expect(removeFlagFromCliArgs("--spec 8 --drafter dflash2 --kv=nvfp4", "drafter")).toBe(
      "--spec 8 --kv=nvfp4",
    );
  });

  it("encuentra perfiles existentes por ruta completa o nombre de archivo", () => {
    const profiles: ProfileRecord[] = [
      {
        id: "muse",
        name: "Muse Glimmer 256K",
        description: "",
        createdAtMs: 1,
        updatedAtMs: 1,
        extraArgs: [],
        config: {
          version: 2,
          models: [{ model: "C:\\models\\Muse-Glimmer.basalt" }],
        },
      },
    ];
    expect(findMatchingProfileForModel(profiles, "c:/other/muse-glimmer.basalt")?.id).toBe("muse");
    expect(findMatchingProfileForModel(profiles, "c:/models/other.basalt")).toBeNull();
  });

  it("detecta errores de VRAM/contexto en logs y calcula el escalón inferior", () => {
    const logs: LogEntry[] = [
      { id: 1, timestampMs: 1, stream: "system", level: "info", message: "Lanzando (PID 16808): basalt.exe" },
      {
        id: 2,
        timestampMs: 2,
        stream: "stderr",
        level: "error",
        message: "[server] error: muse-glimmer did not load: --max-context 262144 needs 2504 MiB, 2375 MiB available; lower --max-context",
      },
    ];
    expect(extractVramOomContextError(logs)).toEqual({
      context: 262144,
      neededMib: 2504,
      availableMib: 2375,
    });
    expect(stepDownContext(262144)).toBe(131072);
    expect(stepDownContext(131072)).toBe(65536);
    expect(stepDownContext(8192)).toBeNull();
  });
});
