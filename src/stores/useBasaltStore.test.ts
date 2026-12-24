import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BASALT_CONFIG } from "@/schemas/basaltConfig";
import { useBasaltStore } from "./useBasaltStore";

describe("useBasaltStore (estado de configuración y perfiles)", () => {
  beforeEach(() => {
    useBasaltStore.getState().updateConfig(DEFAULT_BASALT_CONFIG);
    useBasaltStore.getState().markConfigSaved();
    useBasaltStore.getState().setExtraArgsRaw("");
    useBasaltStore.getState().markConfigSaved();
    useBasaltStore.getState().setSelectedModelIndex(0);
  });

  it("actualiza config y calcula configDirty correctamente al modificar y revertir", () => {
    expect(useBasaltStore.getState().configDirty).toBe(false);
    useBasaltStore.getState().setModelField(0, "max-context", 131072);
    useBasaltStore.getState().setEngineField("pool-workers", 12);
    expect(useBasaltStore.getState().config.models[0]["max-context"]).toBe(131072);
    expect(useBasaltStore.getState().config.engine?.["pool-workers"]).toBe(12);
    expect(useBasaltStore.getState().configDirty).toBe(true);

    // Revertir al estado guardado limpia configDirty.
    useBasaltStore.getState().updateConfig(DEFAULT_BASALT_CONFIG);
    expect(useBasaltStore.getState().configDirty).toBe(false);
  });

  it("limpia needsRestart al revertir cambios respecto al config en ejecución", () => {
    const runningKey = JSON.stringify({ config: DEFAULT_BASALT_CONFIG, extraArgsRaw: "" });
    useBasaltStore.setState({
      serverSnapshot: { ...useBasaltStore.getState().serverSnapshot, pid: 1234 },
      runningConfigKey: runningKey,
      needsRestart: false,
    });
    useBasaltStore.getState().setModelField(0, "max-context", 65536);
    expect(useBasaltStore.getState().needsRestart).toBe(true);
    useBasaltStore.getState().updateConfig(DEFAULT_BASALT_CONFIG);
    expect(useBasaltStore.getState().needsRestart).toBe(false);
    useBasaltStore.setState({
      serverSnapshot: { ...useBasaltStore.getState().serverSnapshot, pid: null },
      runningConfigKey: null,
    });
  });

  it("reporta validationIssues cuando la configuración es inválida", () => {
    useBasaltStore.getState().updateConfig({
      version: 2,
      models: [{ model: "" }],
    });
    expect(useBasaltStore.getState().validationIssues.length).toBeGreaterThan(0);

    useBasaltStore.getState().updateConfig({
      version: 2,
      models: [{ model: "models/nuevo.basalt", alias: "actualizado" }],
      server: { port: 9000 },
    });
    expect(useBasaltStore.getState().validationIssues).toHaveLength(0);
    expect(useBasaltStore.getState().config.models[0].alias).toBe("actualizado");
    expect(useBasaltStore.getState().config.server?.port).toBe(9000);
  });

  it("soporta múltiples modelos y campos JSON arbitrarios", () => {
    useBasaltStore.getState().addModel("models/segundo.basalt");
    expect(useBasaltStore.getState().config.models).toHaveLength(2);
    useBasaltStore.getState().setCustomField("engine", "nuevo-flag-experimental", true);
    expect(useBasaltStore.getState().config.engine?.["nuevo-flag-experimental"]).toBe(true);
    useBasaltStore.getState().removeCustomField("engine", "nuevo-flag-experimental");
    expect(useBasaltStore.getState().config.engine?.["nuevo-flag-experimental"]).toBeUndefined();
    useBasaltStore.getState().removeModel(1);
    expect(useBasaltStore.getState().config.models).toHaveLength(1);
  });

  it("applyProfile aplica el binario del perfil y limpia lastConfigPath externo", () => {
    useBasaltStore.getState().updateSettingsLocal({
      basaltExecutable: "C:/global/basalt.exe",
      lastConfigPath: "C:/external/basalt_config.json",
    });
    useBasaltStore.getState().applyProfile({
      id: "muse-fav",
      name: "Muse Favorito",
      description: "Test",
      favorite: true,
      executable: "C:/muse/src-v010/bin/basalt.exe",
      createdAtMs: 1,
      updatedAtMs: 2,
      config: DEFAULT_BASALT_CONFIG,
      extraArgs: [],
    });
    const { settings, configDirty } = useBasaltStore.getState();
    expect(settings.basaltExecutable).toBe("C:/muse/src-v010/bin/basalt.exe");
    expect(settings.lastConfigPath).toBe("");
    expect(settings.activeProfileId).toBe("muse-fav");
    expect(configDirty).toBe(false);
  });

  it("lowerContextAndRestart con disableSpec fija models[0].spec = 0 y limpia engine/CLI", async () => {
    useBasaltStore.getState().updateConfig({
      ...DEFAULT_BASALT_CONFIG,
      models: [{ ...DEFAULT_BASALT_CONFIG.models[0], "max-context": 65536, spec: 16 }],
      engine: { spec: 16, "vram-reserve-mib": 256 },
    });
    useBasaltStore.getState().setExtraArgsRaw("--spec 16 --debug");

    await useBasaltStore.getState().lowerContextAndRestart(65536, false, true);

    const { config, extraArgsRaw } = useBasaltStore.getState();
    expect(config.models[0].spec).toBe(0);
    expect(config.models[0]["max-context"]).toBe(65536);
    expect(config.engine?.spec).toBeUndefined();
    expect(config.engine?.["vram-reserve-mib"]).toBe(256);
    expect(extraArgsRaw).toBe("--debug");
  });
});
