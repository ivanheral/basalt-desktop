import type { StateCreator } from "zustand";
import { modelAliasFromPath } from "@/lib/status";
import {
  DEFAULT_BASALT_CONFIG,
  splitCliArgs,
  validateBasaltConfig,
} from "@/schemas/basaltConfig";
import type { BasaltConfigV2, BasaltModelConfig } from "@/types/config";
import {
  cleanRecord,
  configSnapshotKey,
  type BasaltStore,
  type ConfigSlice,
} from "./storeTypes";

function patchConfigSection(
  config: BasaltConfigV2,
  section: "engine" | "server",
  key: string,
  value: unknown,
): BasaltConfigV2 {
  const nextSection = { ...(config[section] ?? {}) };
  if (value === undefined || value === "") {
    delete nextSection[key];
  } else {
    nextSection[key] = value;
  }
  const cleaned = cleanRecord(nextSection);
  const next: BasaltConfigV2 = { ...config };
  if (Object.keys(cleaned).length > 0) next[section] = cleaned;
  else delete next[section];
  return next;
}

const INITIAL_CONFIG_KEY = configSnapshotKey(DEFAULT_BASALT_CONFIG, "");

export const createConfigSlice: StateCreator<BasaltStore, [], [], ConfigSlice> = (set, get) => ({
  config: DEFAULT_BASALT_CONFIG,
  selectedModelIndex: 0,
  validationIssues: [],
  extraArgsRaw: "",
  extraArgsError: null,
  savedConfigKey: INITIAL_CONFIG_KEY,
  runningConfigKey: null,
  configDirty: false,
  needsRestart: false,

  setSelectedModelIndex: (index) => set({ selectedModelIndex: Math.max(0, index) }),

  updateConfig: (next) => {
    const validation = validateBasaltConfig(next);
    const { savedConfigKey, runningConfigKey, extraArgsRaw, serverSnapshot } = get();
    const currentKey = configSnapshotKey(next, extraArgsRaw);
    const dirty = currentKey !== savedConfigKey;
    const needsRestart =
      serverSnapshot.pid !== null && runningConfigKey !== null && currentKey !== runningConfigKey;
    set({
      config: next,
      validationIssues: validation.ok ? [] : validation.issues,
      configDirty: dirty,
      needsRestart,
    });
  },

  markConfigSaved: () => {
    const { config, extraArgsRaw } = get();
    set({
      savedConfigKey: configSnapshotKey(config, extraArgsRaw),
      configDirty: false,
    });
  },

  setExtraArgsRaw: (raw) => {
    const { savedConfigKey, runningConfigKey, config, serverSnapshot } = get();
    const currentKey = configSnapshotKey(config, raw);
    const dirty = currentKey !== savedConfigKey;
    const needsRestart =
      serverSnapshot.pid !== null && runningConfigKey !== null && currentKey !== runningConfigKey;
    set({
      extraArgsRaw: raw,
      extraArgsError: splitCliArgs(raw).error,
      configDirty: dirty,
      needsRestart,
    });
  },

  setModelField: (index, key, value) => {
    const { config, updateConfig } = get();
    const models = config.models.map((entry, idx) => {
      if (idx !== index) return entry;
      const nextEntry = { ...entry };
      if (value === undefined || value === "") delete nextEntry[key];
      else nextEntry[key] = value;
      return nextEntry as BasaltModelConfig;
    });
    updateConfig({ ...config, models });
  },

  addModel: (modelPath) => {
    const { config, updateConfig, models } = get();
    const fallbackPath = modelPath ?? models[0]?.path ?? "models/model.basalt";
    const nextModels: BasaltModelConfig[] = [
      ...config.models,
      {
        model: fallbackPath,
        alias: modelAliasFromPath(fallbackPath),
        gpu: "0",
        kv: "int8",
        "max-context": 32768,
      },
    ];
    updateConfig({ ...config, models: nextModels });
    set({ selectedModelIndex: nextModels.length - 1 });
  },

  duplicateModel: (index) => {
    const { config, updateConfig } = get();
    const target = config.models[index];
    if (!target) return;
    const copy: BasaltModelConfig = {
      ...JSON.parse(JSON.stringify(target)),
      alias: target.alias ? `${target.alias}-copy` : undefined,
    };
    const nextModels = [...config.models];
    nextModels.splice(index + 1, 0, copy);
    updateConfig({ ...config, models: nextModels });
    set({ selectedModelIndex: index + 1 });
  },

  removeModel: (index) => {
    const { config, updateConfig, selectedModelIndex } = get();
    if (config.models.length <= 1) return;
    const nextModels = config.models.filter((_, idx) => idx !== index);
    updateConfig({ ...config, models: nextModels });
    set({ selectedModelIndex: Math.min(selectedModelIndex, nextModels.length - 1) });
  },

  setEngineField: (key, value) =>
    get().updateConfig(patchConfigSection(get().config, "engine", key, value)),

  setServerField: (key, value) =>
    get().updateConfig(patchConfigSection(get().config, "server", key, value)),

  setCustomField: (scope, key, value, modelIndex = 0) => {
    const trimmed = key.trim();
    if (!trimmed) return;
    const { config, updateConfig, setEngineField, setServerField, setModelField } = get();
    if (scope === "root" && (trimmed === "version" || trimmed === "models" || trimmed === "engine" || trimmed === "server")) {
      return;
    }
    if (scope === "model" && trimmed === "model" && typeof value !== "string") {
      return;
    }
    if (scope === "engine") return setEngineField(trimmed, value);
    if (scope === "server") return setServerField(trimmed, value);
    if (scope === "model") return setModelField(modelIndex, trimmed, value);
    updateConfig({ ...config, [trimmed]: value });
  },

  removeCustomField: (scope, key, modelIndex = 0) => {
    const { config, updateConfig, setEngineField, setServerField, setModelField } = get();
    if (scope === "engine") return setEngineField(key, undefined);
    if (scope === "server") return setServerField(key, undefined);
    if (scope === "model") return setModelField(modelIndex, key, undefined);
    const next = { ...config };
    delete next[key];
    updateConfig(next);
  },
});
