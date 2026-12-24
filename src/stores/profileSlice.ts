import type { StateCreator } from "zustand";
import { api, isTauriRuntime } from "@/lib/tauri";
import { quoteCliArg, splitCliArgs, validateBasaltConfig } from "@/schemas/basaltConfig";
import {
  configSnapshotKey,
  getErrorMessage,
  type BasaltStore,
  type ProfileSlice,
} from "./storeTypes";

export const createProfileSlice: StateCreator<BasaltStore, [], [], ProfileSlice> = (set, get) => {
  const runAction = async (
    errorLabel: string,
    fn: () => Promise<void>,
  ): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      get().notify("error", `${errorLabel}: ${getErrorMessage(err)}`);
    }
  };

  return {
    profiles: [],

    loadProfiles: async () => {
      if (!isTauriRuntime()) return;
      await runAction("Error al cargar perfiles", async () => {
        set({ profiles: await api.listProfiles() });
      });
    },

    applyProfile: (profile) => {
      const validation = validateBasaltConfig(profile.config);
      const extraRaw = profile.extraArgs.map(quoteCliArg).join(" ");
      const prevSettings = get().settings;
      const nextExecutable =
        profile.executable && profile.executable.trim()
          ? profile.executable.trim()
          : prevSettings.basaltExecutable;
      const nextPython =
        profile.pythonPath && profile.pythonPath.trim()
          ? profile.pythonPath.trim()
          : prevSettings.pythonPath;
      const cacheKey = nextExecutable.toLowerCase();
      const cachedFlags = get().flagsByExecutable[cacheKey];
      const running = get().serverSnapshot.pid !== null;
      const nextKey = configSnapshotKey(profile.config, extraRaw);
      const runningKey = get().runningConfigKey;
      set({
        config: profile.config,
        validationIssues: validation.ok ? [] : validation.issues,
        extraArgsRaw: extraRaw,
        extraArgsError: splitCliArgs(extraRaw).error,
        selectedModelIndex: 0,
        savedConfigKey: nextKey,
        configDirty: false,
        needsRestart: running && runningKey !== null && nextKey !== runningKey,
        preferredModel: "",
        // Limpia flags cacheados del binario anterior para no ocultar incompatibilidades al cambiar de perfil.
        supportedFlags: cachedFlags ?? [],
        settings: {
          ...prevSettings,
          basaltExecutable: nextExecutable,
          pythonPath: nextPython,
          lastConfigPath: "",
          activeProfileId: profile.id,
        },
      });
      if (isTauriRuntime()) {
        const nextSettings = get().settings;
        void api.saveSettings(nextSettings).catch(() => {});
        if (nextExecutable && !cachedFlags) {
          void get().fetchSupportedFlags(true);
        }
      }
    },

    createProfile: async (name, description = "", favorite = false) => {
      const { config, extraArgsRaw, settings, notify } = get();
      const { args, error } = splitCliArgs(extraArgsRaw);
      if (error) {
        notify("error", error);
        return false;
      }
      let ok = false;
      await runAction("Error al crear perfil", async () => {
        const saved = await api.saveProfile({
          id: "",
          name,
          description,
          favorite,
          executable: settings.basaltExecutable || null,
          pythonPath: settings.pythonPath || null,
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
          config,
          extraArgs: args,
        });
        await get().loadProfiles();
        await get().persistSettings({ activeProfileId: saved.id });
        get().markConfigSaved();
        notify("success", `Perfil '${saved.name}' creado.`);
        ok = true;
      });
      return ok;
    },

    saveCurrentToActiveProfile: async () => {
      const { profiles, settings, config, extraArgsRaw, validationIssues, notify } = get();
      if (validationIssues.length > 0) {
        return notify("error", "Corrige los errores de configuración antes de guardar en el perfil.");
      }
      const active = profiles.find((p) => p.id === settings.activeProfileId);
      if (!active) return notify("warn", "Selecciona o crea un perfil primero.");
      const { args, error } = splitCliArgs(extraArgsRaw);
      if (error) return notify("error", error);
      await runAction("Error al actualizar perfil", async () => {
        await api.saveProfile({
          ...active,
          executable: settings.basaltExecutable || active.executable || null,
          pythonPath: settings.pythonPath || active.pythonPath || null,
          config,
          extraArgs: args,
          updatedAtMs: Date.now(),
        });
        await get().loadProfiles();
        get().markConfigSaved();
        notify("success", `Cambios guardados en '${active.name}'.`);
      });
    },

    duplicateProfile: async (sourceId, newName) =>
      runAction("Error al duplicar perfil", async () => {
        const copy = await api.duplicateProfile(sourceId, newName);
        await get().loadProfiles();
        get().applyProfile(copy);
        get().notify("success", `Perfil duplicado como '${copy.name}'.`);
      }),

    renameProfile: async (id, newName) =>
      runAction("Error al renombrar perfil", async () => {
        await api.renameProfile(id, newName);
        await get().loadProfiles();
        get().notify("success", `Perfil renombrado a '${newName}'.`);
      }),

    deleteProfile: async (id) =>
      runAction("Error al eliminar perfil", async () => {
        await api.deleteProfile(id);
        const { settings } = get();
        if (settings.activeProfileId === id) {
          const nextSettings = { ...settings, activeProfileId: null };
          set({ settings: nextSettings });
          if (isTauriRuntime()) {
            void api.saveSettings(nextSettings).catch(() => {});
          }
        }
        await get().loadProfiles();
        get().notify("info", "Perfil eliminado.");
      }),

    importProfile: async (path) =>
      runAction("Error al importar perfil", async () => {
        const imported = await api.importProfile(path);
        await get().loadProfiles();
        get().applyProfile(imported);
        get().notify("success", `Perfil '${imported.name}' importado.`);
      }),

    exportProfile: async (profile, path) =>
      runAction("Error al exportar perfil", async () => {
        await api.exportProfile(profile, path);
        get().notify("success", `Perfil exportado a ${path}`);
      }),
  };
};
