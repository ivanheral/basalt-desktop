import type { StateCreator } from "zustand";
import { detectBrowserLocale, getLocaleDict, normalizeLocale } from "@/i18n/translations";
import { removeFlagFromCliArgs, removeFlagFromConfig } from "@/lib/modelSwitch";
import { api, isTauriRuntime } from "@/lib/tauri";
import { pathKey } from "@/lib/utils";
import { extractCliApiKey, extractServerEndpoint, splitCliArgs } from "@/schemas/basaltConfig";
import type { AppSettings } from "@/types/config";
import { parseThroughputLogLine, useThroughputStore } from "./useThroughputStore";
import {
  buildStartOptions,
  configSnapshotKey,
  DEFAULT_SERVER_SNAPSHOT,
  DEFAULT_SETTINGS,
  getErrorMessage,
  MAX_UI_LOGS,
  type BasaltStore,
  type ServerSlice,
} from "./storeTypes";

let toastSeq = 1;
let loadedModelsSeq = 0;
let healthSeq = 0;

async function runServerLifecycle(
  action: "start" | "restart",
  get: () => BasaltStore,
  set: (partial: Partial<BasaltStore>) => void,
): Promise<boolean> {
  const { extraArgsRaw, validationIssues, notify } = get();
  const verb = action === "start" ? "lanzar" : "reiniciar";
  if (validationIssues.length > 0) {
    notify("error", `Corrige los errores de configuración antes de ${verb} Basalt.`);
    return false;
  }
  const { args, error } = splitCliArgs(extraArgsRaw);
  if (error) {
    notify("error", error);
    return false;
  }
  const launchedConfig = get().config;
  const launchedExtraRaw = extraArgsRaw;
  set({ busyAction: action });
  try {
    const options = buildStartOptions(get(), args);
    const snapshot =
      action === "start" ? await api.startServer(options) : await api.restartServer(options);
    const launchedKey = configSnapshotKey(launchedConfig, launchedExtraRaw);
    const currentKey = configSnapshotKey(get().config, get().extraArgsRaw);
    set({
      serverSnapshot: snapshot,
      activeSection: "monitor",
      runningConfigKey: launchedKey,
      needsRestart: currentKey !== launchedKey,
    });
    return true;
  } catch (err) {
    notify("error", `No se pudo ${verb} Basalt: ${getErrorMessage(err)}`);
    return false;
  } finally {
    set({ busyAction: null });
  }
}

export const createServerSlice: StateCreator<BasaltStore, [], [], ServerSlice> = (set, get) => ({
  tauriAvailable: isTauriRuntime(),
  activeSection: "configurator",
  settings: DEFAULT_SETTINGS,
  runtimeConfigPath: "basalt_config.json",
  models: [],
  detectedExecutables: [],
  serverSnapshot: DEFAULT_SERVER_SNAPSHOT,
  health: null,
  loadedModels: null,
  logs: [],
  doctorReport: null,
  doctorRunning: false,
  probeResult: null,
  probeRunning: false,
  supportedFlags: [],
  flagsByExecutable: {},
  hfDownloads: {},
  busyAction: null,
  toasts: [],
  settingsOpen: false,
  commandPaletteOpen: false,
  preferredModel: "",

  setActiveSection: (section) => set({ activeSection: section }),
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setPreferredModel: (model) => set({ preferredModel: model }),
  notify: (kind, text) =>
    set((state) => {
      const next = { id: toastSeq++, kind, text };
      return { toasts: [...state.toasts, next].slice(-3) };
    }),
  dismissToast: (id) =>
    set((state) => ({
      toasts: id === undefined ? [] : state.toasts.filter((item) => item.id !== id),
    })),

  appendLogs: (entries) => {
    if (entries.length === 0) return;
    const snap = get().serverSnapshot;
    const cfgModel = get().config.models[0];
    const activeModel =
      snap.model ||
      cfgModel?.alias ||
      cfgModel?.model?.split(/[\\/]/).pop() ||
      null;
    const throughputStore = useThroughputStore.getState();
    for (const entry of entries) {
      const sample = parseThroughputLogLine(entry.id, entry.timestampMs, entry.message);
      if (sample) {
        throughputStore.recordSample({ ...sample, model: activeModel });
      }
    }
    set((state) => {
      const merged =
        state.logs.length + entries.length > MAX_UI_LOGS
          ? [...state.logs, ...entries].slice(-MAX_UI_LOGS)
          : [...state.logs, ...entries];
      return { logs: merged };
    });
  },

  setServerSnapshot: (snapshot) => set({ serverSnapshot: snapshot }),

  upsertHfDownload: (progress) =>
    set((state) => {
      const prev = state.hfDownloads[progress.downloadId];
      const terminal = prev?.status === "completed" || prev?.status === "cancelled" || prev?.status === "error";
      const nonTerminal =
        progress.status === "starting" ||
        progress.status === "downloading" ||
        progress.status === "verifying";
      if (prev?.status === "completed" && progress.status !== "starting") {
        return state;
      }
      if (terminal && nonTerminal && progress.status !== "starting") {
        return state;
      }
      return {
        hfDownloads: { ...state.hfDownloads, [progress.downloadId]: progress },
      };
    }),

  removeHfDownloadByPath: (filePath) =>
    set((state) => {
      const norm = (p: string) =>
        pathKey(p.replace(/[\\/]+/g, "/").replace(/\.(part|tmp)$/i, ""));
      const target = norm(filePath);
      const next = { ...state.hfDownloads };
      let changed = false;
      for (const [id, dl] of Object.entries(next)) {
        if (norm(dl.destPath) === target) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? { hfDownloads: next } : state;
    }),

  bootstrap: async () => {
    if (!isTauriRuntime()) {
      set({ tauriAvailable: false });
      return;
    }
    try {
      const [settings, runtimeConfigPath, profiles, snapshot, recentLogs, detected] =
        await Promise.all([
          api.getSettings(),
          api.getRuntimeConfigPath(),
          api.listProfiles(),
          api.getServerStatus(),
          api.getRecentLogs(1000),
          api.detectEnvironment(),
        ]);

      const savedPython = /\\microsoft\\windowsapps\\/i.test(settings.pythonPath)
        ? ""
        : settings.pythonPath;
      const mergedSettings: AppSettings = {
        ...settings,
        basaltExecutable: settings.basaltExecutable || detected.basaltExecutable || "",
        modelsDir: settings.modelsDir || detected.modelsDir || "",
        pythonPath: savedPython || detected.pythonPath || "",
        probeExecutable: settings.probeExecutable || detected.probeExecutable || "",
        language: settings.language || detectBrowserLocale(),
      };
      if (
        mergedSettings.basaltExecutable !== settings.basaltExecutable ||
        mergedSettings.modelsDir !== settings.modelsDir ||
        mergedSettings.pythonPath !== settings.pythonPath ||
        mergedSettings.probeExecutable !== settings.probeExecutable ||
        mergedSettings.language !== settings.language
      ) {
        await api.saveSettings(mergedSettings);
      }
      if (mergedSettings.language) {
        void api.setAppLanguage(mergedSettings.language).catch(() => {});
      }

      set({
        tauriAvailable: true,
        settings: mergedSettings,
        runtimeConfigPath,
        profiles,
        serverSnapshot: snapshot,
        logs: recentLogs,
        detectedExecutables: detected.basaltExecutables,
        models: detected.discoveredModels,
        wizardOpen: !mergedSettings.setupCompleted,
      });

      let loadedExternal = false;
      const savedExternal = mergedSettings.lastConfigPath.trim();
      if (savedExternal) {
        try {
          const extCfg = await api.readConfigFile(savedExternal);
          get().updateConfig(extCfg);
          get().markConfigSaved();
          loadedExternal = true;
        } catch {
          mergedSettings.lastConfigPath = "";
          set({ settings: mergedSettings });
          await api.saveSettings(mergedSettings);
          get().notify(
            "warn",
            `No se pudo recargar '${savedExternal}'; se aplicó el perfil activo.`,
          );
        }
      }
      if (!loadedExternal) {
        const active =
          profiles.find((p) => p.id === mergedSettings.activeProfileId) ?? profiles[0];
        if (active) get().applyProfile(active);
      }
      await get().refreshModels();
      void get().refreshLoadedModels();
      void get().checkForDesktopUpdate(true);
      if (mergedSettings.basaltExecutable.trim()) {
        void get().fetchSupportedFlags(true);
        void get().checkForBasaltUpdate(true);
      }
    } catch (err) {
      set({ tauriAvailable: isTauriRuntime() });
      get().notify("error", `Error al inicializar Basalt Desktop: ${getErrorMessage(err)}`);
    }
  },

  updateSettingsLocal: (patch) =>
    set((state) => ({ settings: { ...state.settings, ...patch } })),

  persistSettings: async (patch) => {
    const next = { ...get().settings, ...(patch ?? {}) };
    set({ settings: next });
    if (!isTauriRuntime()) return;
    try {
      await api.saveSettings(next);
      get().notify("success", getLocaleDict(normalizeLocale(next.language)).extra.noticeSettingsSaved);
    } catch (err) {
      get().notify("error", `No se pudieron guardar los ajustes: ${getErrorMessage(err)}`);
    }
  },

  setMinimizeToTray: async (enabled) => {
    set((state) => ({ settings: { ...state.settings, minimizeToTray: enabled } }));
    if (!isTauriRuntime()) return;
    try {
      await api.setMinimizeToTray(enabled);
    } catch (err) {
      get().notify("error", `Error al actualizar bandeja del sistema: ${getErrorMessage(err)}`);
    }
  },

  detectEnvironment: async () => {
    if (!isTauriRuntime()) {
      return get().notify("warn", "La autodetección solo funciona en la app de escritorio Tauri.");
    }
    try {
      const detected = await api.detectEnvironment();
      const current = get().settings;
      const next: AppSettings = {
        ...current,
        basaltExecutable: detected.basaltExecutable ?? current.basaltExecutable,
        modelsDir: detected.modelsDir ?? current.modelsDir,
        pythonPath: detected.pythonPath ?? current.pythonPath,
        probeExecutable: detected.probeExecutable ?? current.probeExecutable,
      };
      set({
        settings: next,
        detectedExecutables: detected.basaltExecutables,
        models: detected.discoveredModels,
      });
      await api.saveSettings(next);
      await get().refreshModels();
      if (detected.discoveredModels.length > 0 || detected.basaltExecutables.length > 0) {
        get().notify(
          "success",
          `Detectados ${detected.basaltExecutables.length} ejecutable(s) y ${detected.discoveredModels.length} modelo(s) .basalt.`,
        );
      } else {
        get().notify("warn", "No se detectó basalt automáticamente; selecciónalo manualmente.");
      }
    } catch (err) {
      get().notify("error", `Error en autodetección: ${getErrorMessage(err)}`);
    }
  },

  refreshModels: async (dir) => {
    if (!isTauriRuntime()) return;
    const targetDir = (dir ?? get().settings.modelsDir).trim();
    if (!targetDir) return;
    try {
      set({ models: await api.listModels([targetDir]) });
    } catch (err) {
      get().notify("warn", `No se pudo escanear la carpeta de modelos: ${getErrorMessage(err)}`);
    }
  },

  startServer: () => runServerLifecycle("start", get, set),

  stopAllModels: async () => {
    set({ busyAction: "stop" });
    try {
      const count = await api.stopAllModels();
      const snapshot = await api.getServerStatus();
      set({
        serverSnapshot: snapshot,
        health: null,
        runningConfigKey: null,
        needsRestart: false,
      });
      await get().refreshLoadedModels();
      get().notify(
        "success",
        count > 0
          ? `Se detuvo ${count} proceso(s) de Basalt.`
          : getLocaleDict(normalizeLocale(get().settings.language)).extra.noticeNoModelsStopped,
      );
      return true;
    } catch (err) {
      get().notify("error", `Error al detener los modelos: ${getErrorMessage(err)}`);
      return false;
    } finally {
      set({ busyAction: null });
    }
  },

  refreshLoadedModels: async () => {
    if (!isTauriRuntime()) return;
    const seq = ++loadedModelsSeq;
    const { config, serverSnapshot, extraArgsRaw } = get();
    const { host, port } =
      serverSnapshot.pid !== null
        ? { host: serverSnapshot.host, port: serverSnapshot.port }
        : extractServerEndpoint(config);
    const apiKey = extractCliApiKey(extraArgsRaw);
    try {
      const snap = await api.listLoadedModels(host, port, apiKey, false);
      if (seq !== loadedModelsSeq) return;
      set({ loadedModels: snap });
      const activeModel =
        snap.models.find((m) => m.status === "loaded")?.id ||
        get().serverSnapshot.model ||
        config.models[0]?.alias ||
        null;
      const liveDecode = snap.telemetry?.liveTokS ?? 0;
      const livePrefill = snap.telemetry?.livePrefillTokS ?? 0;
      const liveState = snap.telemetry?.liveState;
      if (
        (liveState === "generating" || liveState === "reading") &&
        (liveDecode > 0 || livePrefill > 0)
      ) {
        const now = Date.now();
        useThroughputStore.getState().recordSample({
          id: `live-${Math.floor(now / 1000)}`,
          timestampMs: now,
          decodeTokPerSec: liveDecode > 0 ? liveDecode : null,
          prefillTokPerSec: livePrefill > 0 ? livePrefill : null,
          promptTokens: null,
          outputTokens: null,
          cachedTokens: null,
          source: "server",
          model: activeModel,
        });
      }
      const lt = snap.telemetry?.lastTimings;
      if (lt && ((lt.predictedPerSecond ?? 0) > 0 || (lt.promptPerSecond ?? 0) > 0)) {
        const atMs = lt.at ? lt.at * 1000 : Date.now();
        useThroughputStore.getState().recordSample({
          id: `srv-${lt.at ?? `${lt.promptN ?? 0}-${lt.predictedN ?? 0}-${lt.predictedPerSecond ?? 0}`}`,
          timestampMs: atMs,
          decodeTokPerSec:
            lt.predictedPerSecond && lt.predictedPerSecond > 0 ? lt.predictedPerSecond : null,
          prefillTokPerSec:
            lt.promptPerSecond && lt.promptPerSecond > 0 ? lt.promptPerSecond : null,
          promptTokens: lt.promptN ?? null,
          outputTokens: lt.predictedN ?? null,
          cachedTokens: lt.cacheN ?? null,
          source: "server",
          model: activeModel,
        });
      }
    } catch {
      // Silencioso para no inundar con toasts durante refrescos.
    }
  },

  restartServer: () => runServerLifecycle("restart", get, set),

  pollHealth: async () => {
    if (!isTauriRuntime()) return;
    const seq = ++healthSeq;
    const { config, serverSnapshot } = get();
    const { host, port } =
      serverSnapshot.pid !== null
        ? { host: serverSnapshot.host, port: serverSnapshot.port }
        : extractServerEndpoint(config);
    try {
      const res = await api.checkHealth(host, port);
      if (seq === healthSeq) set({ health: res });
    } catch {
      // Silencioso en polling periódico para no inundar la UI.
    }
  },

  runDoctor: async () => {
    const { settings, extraArgsRaw, notify } = get();
    const extra = getLocaleDict(normalizeLocale(settings.language)).extra;
    if (!settings.basaltExecutable.trim()) {
      return notify("warn", extra.noticeNoExe);
    }
    const { args } = splitCliArgs(extraArgsRaw);
    set({ doctorRunning: true });
    try {
      const report = await api.runDoctor({
        executable: settings.basaltExecutable,
        configPath: settings.lastConfigPath || undefined,
        modelsDir: settings.modelsDir || undefined,
        pythonPath: settings.pythonPath || undefined,
        extraArgs: args,
      });
      set({ doctorReport: report });
      notify(report.ok ? "success" : "warn", report.ok ? extra.noticeDoctorOk : extra.noticeDoctorWarn);
    } catch (err) {
      notify("error", `Error al ejecutar basalt doctor: ${getErrorMessage(err)}`);
    } finally {
      set({ doctorRunning: false });
    }
  },

  runProbe: async (applyWorkers = true) => {
    const { settings, config, notify } = get();
    set({ probeRunning: true });
    try {
      const result = await api.runProbe({
        probeExecutable: settings.probeExecutable || undefined,
        basaltExecutable: settings.basaltExecutable || undefined,
        modelPath: config.models[0]?.model,
      });
      set({ probeResult: result });
      if (result.suggestedPoolWorkers && applyWorkers) {
        get().setEngineField("pool-workers", result.suggestedPoolWorkers);
        notify("success", `Aplicado --pool-workers ${result.suggestedPoolWorkers} desde basalt-probe.`);
      } else {
        notify(result.found ? "info" : "warn", result.message);
      }
    } catch (err) {
      notify("error", `Error al ejecutar basalt-probe: ${getErrorMessage(err)}`);
    } finally {
      set({ probeRunning: false });
    }
  },

  fetchSupportedFlags: async (silent = false) => {
    const { settings, notify } = get();
    const exe = settings.basaltExecutable.trim();
    if (!exe) {
      if (!silent) notify("warn", "Selecciona primero el ejecutable basalt.");
      return;
    }
    try {
      const flags = await api.listBasaltFlags(exe);
      if (get().settings.basaltExecutable.trim() !== exe) return;
      const cacheKey = pathKey(exe);
      set((state) => ({
        supportedFlags: flags,
        flagsByExecutable: { ...state.flagsByExecutable, [cacheKey]: flags },
      }));
      if (!silent) {
        notify("success", `${flags.length} flags reportados por tu binario de Basalt.`);
      }
    } catch (err) {
      if (!silent) {
        notify("warn", `No se pudo leer --list-flags: ${getErrorMessage(err)}`);
      }
    }
  },

  removeFlagsAndRestart: async (flags) => {
    if (flags.length === 0) return;
    let nextConfig = get().config;
    let nextArgs = get().extraArgsRaw;
    for (const flag of flags) {
      nextConfig = removeFlagFromConfig(nextConfig, flag);
      nextArgs = removeFlagFromCliArgs(nextArgs, flag);
    }
    get().updateConfig(nextConfig);
    get().setExtraArgsRaw(nextArgs);
    await get().restartServer();
  },

  lowerContextAndRestart: async (nextContext, disableVision = false, disableSpec = false) => {
    const cfg = get().config;
    const models = cfg.models.map((entry, idx) => {
      if (idx !== 0) return entry;
      const updated = { ...entry, "max-context": nextContext };
      if (disableVision) delete updated.vision;
      if (disableSpec) updated.spec = 0;
      return updated;
    });
    let nextConfig = { ...cfg, models };
    if (disableSpec) {
      if (nextConfig.engine && "spec" in nextConfig.engine) {
        const nextEngine = { ...nextConfig.engine };
        delete nextEngine.spec;
        if (Object.keys(nextEngine).length > 0) {
          nextConfig = { ...nextConfig, engine: nextEngine };
        } else {
          const rest = { ...nextConfig };
          delete rest.engine;
          nextConfig = rest;
        }
      }
      const prevArgs = get().extraArgsRaw;
      const nextArgs = removeFlagFromCliArgs(prevArgs, "spec");
      if (nextArgs !== prevArgs) get().setExtraArgsRaw(nextArgs);
    }
    get().updateConfig(nextConfig);
    await get().restartServer();
  },

  runConfigCheck: async () => {
    const { settings, config, runtimeConfigPath, notify } = get();
    const extra = getLocaleDict(normalizeLocale(settings.language)).extra;
    if (!settings.basaltExecutable.trim()) {
      return notify("warn", extra.noticeNoExe);
    }
    // Escribe siempre en runtimeConfigPath para validar el estado actual sin sobrescribir archivos externos.
    try {
      await api.writeConfigFile(runtimeConfigPath, config);
      const res = await api.checkConfig({
        executable: settings.basaltExecutable,
        configPath: runtimeConfigPath,
        pythonPath: settings.pythonPath || undefined,
      });
      notify(
        res.ok ? "success" : "error",
        res.ok ? extra.noticeConfigCheckOk : extra.noticeConfigCheckErr,
      );
    } catch (err) {
      notify("error", `Error al validar con basalt: ${getErrorMessage(err)}`);
    }
  },
});
