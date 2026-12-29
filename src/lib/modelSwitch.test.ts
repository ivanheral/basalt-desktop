import { describe, expect, it } from "vitest";
import {
  detectDiskOffloadRisk,
  extractStartupDiagnostics,
  extractUnknownArguments,
  extractVramOomContextError,
  findMatchingProfileForModel,
  getUnsupportedConfigFlags,
  hasActiveDrafterSpec,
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

  it("detecta --flag is not an engine flag y errores accionables de arranque", () => {
    const logs: LogEntry[] = [
      { id: 1, timestampMs: 1, stream: "system", level: "info", message: "Lanzando (PID 500): basalt.exe" },
      {
        id: 2,
        timestampMs: 2,
        stream: "stderr",
        level: "error",
        message: "[server] error: model 'n': --config c.json: --kv is not an engine flag",
      },
      {
        id: 3,
        timestampMs: 3,
        stream: "stderr",
        level: "error",
        message: "this model file has no vision projector (vision/mmproj); drop --vision",
      },
      {
        id: 4,
        timestampMs: 4,
        stream: "stderr",
        level: "error",
        message: "no dialect for architecture 'nemotron_h_moe'",
      },
      {
        id: 5,
        timestampMs: 5,
        stream: "stderr",
        level: "error",
        message:
          "basalt serve: error: the Python environment of C:\\py\\python.exe has pillow 12.3.0 (uv.lock: 13.0.0): run `uv sync` in C:\\basalt-src",
      },
      {
        id: 6,
        timestampMs: 6,
        stream: "stderr",
        level: "error",
        message: "port 8080 on 127.0.0.1 is already in use",
      },
    ];

    expect(extractUnknownArguments(logs)).toEqual(["kv"]);
    const diag = extractStartupDiagnostics(logs);
    expect(diag.noVisionProjector).toBe(true);
    expect(diag.unsupportedArch).toBe("nemotron_h_moe");
    expect(diag.uvSyncMismatch).toEqual({
      pythonPath: "C:\\py\\python.exe",
      detail: "pillow 12.3.0",
      expected: "13.0.0",
      projectDir: "C:\\basalt-src",
    });
    expect(diag.portInUse).toBe(true);
    expect(diag.portNumber).toBe(8080);
  });

  it("detecta riesgo de offloading/escritura a disco por config y telemetría", () => {
    const cleanCfg: BasaltConfigV2 = {
      version: 2,
      models: [{ model: "models/clean.basalt" }],
    };
    expect(detectDiskOffloadRisk(cleanCfg, null).active).toBe(false);

    const diskCfg: BasaltConfigV2 = {
      version: 2,
      models: [{ model: "models/cache.basalt", "conversation-cache-disk-mib": 2048 }],
      engine: { "expert-profile-save": "C:\\data\\e.prof", "mmap-experts": true },
    };
    const warnCfg = detectDiskOffloadRisk(diskCfg, null);
    expect(warnCfg.active).toBe(true);
    expect(warnCfg.hasDiskCacheConfig).toBe(true);
    expect(warnCfg.reasons).toContain("conversation-cache-disk-mib=2048");
    expect(warnCfg.reasons).toContain("expert-profile-save");
    expect(warnCfg.reasons).toContain("mmap-experts");

    const warnTel = detectDiskOffloadRisk(cleanCfg, {
      uptimeS: 10,
      gpu: null,
      ram: { usedGib: 60, totalGib: 64 },
      diskReadMb: 120,
      concurrency: null,
      lastTimings: null,
    });
    expect(warnTel.active).toBe(true);
    expect(warnTel.hasRamPressure).toBe(true);
    expect(warnTel.hasHighDiskRead).toBe(true);
    expect(warnTel.reasons).toContain("RAM 94%");
    expect(warnTel.reasons).toContain("disk 120 MB/s");
  });

  it("detecta drafter especulativo activo por CLI, config o logs de verify-window", () => {
    const baseCfg: BasaltConfigV2 = {
      version: 2,
      models: [{ model: "C:\\models\\Muse.basalt" }],
    };
    const logWithVerify: LogEntry[] = [
      { id: 1, timestampMs: 1, stream: "system", level: "info", message: "Lanzando (PID 1): basalt.exe" },
      { id: 2, timestampMs: 2, stream: "stderr", level: "info", message: "muse kv=nvfp4 ctx=65536 verify-window=16 vision=gpu0" },
    ];
    expect(hasActiveDrafterSpec(baseCfg, "", logWithVerify)).toBe(true);
    expect(hasActiveDrafterSpec({ ...baseCfg, models: [{ ...baseCfg.models[0], spec: 0 }] }, "", logWithVerify)).toBe(false);
    expect(hasActiveDrafterSpec({ ...baseCfg, engine: { spec: 16 } }, "", [])).toBe(true);
    expect(hasActiveDrafterSpec(baseCfg, "--spec 16", [])).toBe(true);
    expect(hasActiveDrafterSpec({ ...baseCfg, models: [{ ...baseCfg.models[0], spec: 16 }] }, "--spec=0", [])).toBe(false);
  });
});
