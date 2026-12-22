import type { StateCreator } from "zustand";
import { api, isTauriRuntime } from "@/lib/tauri";
import type { AppSettings } from "@/types/config";
import { getErrorMessage, type BasaltStore, type WizardSlice } from "./storeTypes";

export const createWizardSlice: StateCreator<BasaltStore, [], [], WizardSlice> = (set, get) => ({
  wizardOpen: false,
  systemInspection: null,
  systemInspecting: false,

  openWizard: () => set({ wizardOpen: true }),
  closeWizard: () => set({ wizardOpen: false }),

  inspectSystem: async (params) => {
    if (!isTauriRuntime()) return null;
    const { settings, notify } = get();
    set({ systemInspecting: true });
    try {
      const report = await api.inspectSystem({
        targetPath: params?.targetPath ?? (settings.modelsDir || settings.installRoot || undefined),
        basaltExecutable: params?.basaltExecutable ?? (settings.basaltExecutable || undefined),
        pythonPath: params?.pythonPath ?? (settings.pythonPath || undefined),
      });
      set({ systemInspection: report });
      return report;
    } catch (err) {
      notify("error", `No se pudo inspeccionar el sistema: ${getErrorMessage(err)}`);
      return null;
    } finally {
      set({ systemInspecting: false });
    }
  },

  prepareInstallWorkspace: async (installRoot) => {
    if (!isTauriRuntime()) {
      get().notify("warn", "Crear carpetas requiere ejecutar la app de escritorio Tauri.");
      return null;
    }
    try {
      const result = await api.prepareInstallWorkspace(installRoot);
      get().notify(
        "success",
        result.createdDirs.length > 0
          ? `Workspace preparado (${result.createdDirs.length} carpeta(s) creada(s)).`
          : "El workspace ya existía y está listo.",
      );
      return result;
    } catch (err) {
      get().notify("error", `No se pudo preparar la carpeta: ${getErrorMessage(err)}`);
      return null;
    }
  },

  completeSetup: async (options) => {
    const prev = get().settings;
    let modelsDir = options.modelsDir.trim();
    const installRoot = options.installRoot.trim();

    if (isTauriRuntime() && installRoot) {
      try {
        const ws = await api.prepareInstallWorkspace(installRoot);
        if (!modelsDir) modelsDir = ws.modelsDir;
      } catch (err) {
        get().notify("warn", `No se pudo crear la carpeta base: ${getErrorMessage(err)}`);
      }
    }

    const profile = options.profileId
      ? get().profiles.find((p) => p.id === options.profileId)
      : undefined;

    if (profile) {
      get().applyProfile(profile);
      if (options.markFavorite && !profile.favorite && isTauriRuntime()) {
        try {
          await api.saveProfile({ ...profile, favorite: true, updatedAtMs: Date.now() });
          await get().loadProfiles();
        } catch {
          // No bloqueamos el cierre del asistente por el estado de favorito.
        }
      }
    }

    get().setServerField("host", options.host.trim() || "127.0.0.1");
    get().setServerField("port", options.port || 8080);

    const nextSettings: AppSettings = {
      ...prev,
      installRoot,
      basaltExecutable: options.basaltExecutable.trim(),
      modelsDir,
      pythonPath: options.pythonPath.trim(),
      probeExecutable: options.probeExecutable.trim(),
      minimizeToTray: options.minimizeToTray,
      setupCompleted: true,
      lastConfigPath: profile ? "" : prev.lastConfigPath,
      activeProfileId: profile?.id ?? prev.activeProfileId,
    };

    set({
      settings: nextSettings,
      wizardOpen: false,
      ...(options.navigateTo ? { activeSection: options.navigateTo } : {}),
    });

    if (isTauriRuntime()) {
      try {
        await api.saveSettings(nextSettings);
        await api.setMinimizeToTray(nextSettings.minimizeToTray);
        if (nextSettings.modelsDir) await get().refreshModels(nextSettings.modelsDir);
      } catch (err) {
        get().notify("error", `No se pudieron guardar los ajustes: ${getErrorMessage(err)}`);
        return;
      }
    }

    get().notify("success", "Basalt Desktop configurado y listo para usar.");
  },
});
