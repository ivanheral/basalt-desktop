import type { StateCreator } from "zustand";
import { modelAliasFromPath } from "@/lib/status";
import {
  DEFAULT_BASALT_CONFIG,
  splitCliArgs,
  stripJsonLineComments,
  validateBasaltConfig,
} from "@/schemas/basaltConfig";
import type { BasaltConfigV2, BasaltModelConfig } from "@/types/config";
import {
  cleanRecord,
  getErrorMessage,
  prettyJson,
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

export const createConfigSlice: StateCreator<BasaltStore, [], [], ConfigSlice> = (set, get) => ({
  config: DEFAULT_BASALT_CONFIG,
  selectedModelIndex: 0,
  jsonText: prettyJson(DEFAULT_BASALT_CONFIG),
  jsonError: null,
  validationIssues: [],
  extraArgsRaw: "",
  extraArgsError: null,
  configDirty: false,
  needsRestart: false,

  setSelectedModelIndex: (index) => set({ selectedModelIndex: Math.max(0, index) }),

  updateConfig: (next) => {
    const validation = validateBasaltConfig(next);
    const running = get().serverSnapshot.pid !== null;
    set({
      config: next,
      jsonText: prettyJson(next),
      jsonError: null,
      validationIssues: validation.ok ? [] : validation.issues,
      configDirty: true,
      needsRestart: running ? true : get().needsRestart,
    });
  },

  updateFromJsonText: (text) => {
    set({ jsonText: text });
    let parsed: unknown;
    try {
      parsed = JSON.parse(stripJsonLineComments(text));
    } catch (err) {
      set({
        jsonError: `Error de sintaxis JSON: ${getErrorMessage(err)}`,
        validationIssues: [],
      });
      return;
    }

    const validation = validateBasaltConfig(parsed);
    if (!validation.ok) {
      set({ jsonError: null, validationIssues: validation.issues });
      return;
    }

    const running = get().serverSnapshot.pid !== null;
    set({
      config: validation.data,
      jsonError: null,
      validationIssues: [],
      configDirty: true,
      needsRestart: running ? true : get().needsRestart,
      selectedModelIndex: Math.min(
        get().selectedModelIndex,
        Math.max(0, validation.data.models.length - 1),
      ),
    });
  },

  formatJsonText: () => {
    const { jsonText, notify } = get();
    try {
      const parsed = JSON.parse(stripJsonLineComments(jsonText));
      set({ jsonText: JSON.stringify(parsed, null, 2), jsonError: null });
      notify("success", "JSON formateado.");
    } catch (err) {
      notify("error", `No se pudo formatear: ${getErrorMessage(err)}`);
    }
  },

  setExtraArgsRaw: (raw) =>
    set({
      extraArgsRaw: raw,
      extraArgsError: splitCliArgs(raw).error,
      configDirty: true,
      needsRestart: get().serverSnapshot.pid !== null ? true : get().needsRestart,
    }),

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
