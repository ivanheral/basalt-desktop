import { describe, expect, it } from "vitest";
import {
  clearModelSpecificFlags,
  findMatchingProfileForModel,
  getActiveModelSpecificFlags,
} from "./modelSwitch";
import type { BasaltConfigV2, ProfileRecord } from "@/types/config";

describe("modelSwitch", () => {
  const sampleConfig: BasaltConfigV2 = {
    version: 2,
    models: [
      {
        model: "C:\\models\\Swift-Qwen4.basalt",
        alias: "swift-qwen4",
        drafter: "dflash2",
        "ple-io": "direct",
        "media-cache": true,
        kv: "nvfp4",
        "max-context": 131072,
      },
    ],
    engine: {
      "expert-profile-save": "C:\\data\\qwen.prof",
      "ram-reserve-mib": 2048,
    },
  };

  it("detecta y limpia flags específicas heredadas del modelo anterior", () => {
    const flags = getActiveModelSpecificFlags(sampleConfig, 0);
    expect(flags).toContain("drafter");
    expect(flags).toContain("ple-io");
    expect(flags).toContain("engine.expert-profile-save");

    const cleaned = clearModelSpecificFlags(sampleConfig, 0, "muse-glimmer");
    expect(cleaned.models[0].alias).toBe("muse-glimmer");
    expect(cleaned.models[0].drafter).toBeUndefined();
    expect(cleaned.models[0]["ple-io"]).toBeUndefined();
    expect(cleaned.models[0].kv).toBe("nvfp4");
    expect(cleaned.engine?.["expert-profile-save"]).toBeUndefined();
    expect(cleaned.engine?.["ram-reserve-mib"]).toBe(2048);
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
});
