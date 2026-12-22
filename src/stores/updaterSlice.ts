import type { StateCreator } from "zustand";
import { api, isTauriRuntime } from "@/lib/tauri";
import { splitCliArgs } from "@/schemas/basaltConfig";
import {
  buildStartOptions,
  getErrorMessage,
  type BasaltStore,
  type UpdaterSlice,
} from "./storeTypes";

export const createUpdaterSlice: StateCreator<BasaltStore, [], [], UpdaterSlice> = (set, get) => ({
  updateInfo: null,
  updateChecking: false,
  updateProgress: null,
  updatingBasalt: false,
  desktopUpdateInfo: null,
  desktopUpdateChecking: false,

  setUpdateProgress: (progress) => set({ updateProgress: progress }),

  checkForDesktopUpdate: async (silent = false) => {
    if (!isTauriRuntime()) return null;
    set({ desktopUpdateChecking: true });
    try {
      const info = await api.checkDesktopUpdate();
      set({ desktopUpdateInfo: info });
      if (!silent) {
        get().notify(
          info.updateAvailable ? "info" : "success",
          info.updateAvailable
            ? `Basalt Desktop ${info.latestTag} disponible.`
            : `Basalt Desktop está actualizado (${info.currentVersion}).`,
        );
      }
      return info;
    } catch (err) {
      if (!silent) {
        get().notify("error", `No se pudo comprobar Basalt Desktop: ${getErrorMessage(err)}`);
      }
      return null;
    } finally {
      set({ desktopUpdateChecking: false });
    }
  },

  checkForBasaltUpdate: async (silent = false) => {
    if (!isTauriRuntime()) {
      if (!silent) {
        get().notify("warn", "Comprobar actualizaciones requiere la app de escritorio Tauri.");
      }
      return null;
    }
    const exec = get().settings.basaltExecutable.trim();
    if (!exec) {
      if (!silent) {
        get().notify("warn", "Selecciona primero la ruta del ejecutable basalt.");
      }
      return null;
    }
    set({ updateChecking: true });
    try {
      const info = await api.checkBasaltUpdate(exec);
      set({ updateInfo: info });
      if (!silent) {
        get().notify(
          info.updateAvailable ? "info" : "success",
          info.updateAvailable
            ? `Nueva versión disponible de Basalt: ${info.latestTag}`
            : `Basalt está actualizado (${info.currentVersion ?? info.latestTag}).`,
        );
      }
      return info;
    } catch (err) {
      if (!silent) {
        get().notify("error", `No se pudo comprobar actualizaciones: ${getErrorMessage(err)}`);
      }
      return null;
    } finally {
      set({ updateChecking: false });
    }
  },

  installBasaltUpdate: async () => {
    if (!isTauriRuntime()) {
      get().notify("warn", "La actualización automática requiere la app de escritorio Tauri.");
      return;
    }
    const state = get();
    const { settings, extraArgsRaw, serverSnapshot, jsonError, validationIssues, notify } = state;
    const exec = settings.basaltExecutable.trim();
    if (!exec) {
      notify("warn", "Selecciona primero la ruta del ejecutable basalt.");
      return;
    }
    const { args, error: argsError } = splitCliArgs(extraArgsRaw);
    const canRestart =
      serverSnapshot.pid !== null && !jsonError && validationIssues.length === 0 && !argsError;
    if (serverSnapshot.pid !== null && !canRestart) {
      notify(
        "warn",
        argsError ?? "Se actualizará el motor sin reiniciar automáticamente por errores en la configuración.",
      );
    }
    const restartOptions = canRestart ? buildStartOptions(state, args) : undefined;

    set({ updatingBasalt: true, updateProgress: null });
    try {
      const result = await api.updateBasaltEngine({
        currentExecutable: exec,
        restartOptions,
        forceRestart: canRestart,
      });
      set({ updateProgress: result });

      if (result.newExecutable && result.newExecutable !== exec) {
        await get().persistSettings({ basaltExecutable: result.newExecutable });
      }
      await get().checkForBasaltUpdate(true);
      if (result.restarted) {
        set({ activeSection: "monitor" });
      }
      notify("success", result.message);
    } catch (err) {
      notify("error", `Error al actualizar Basalt: ${getErrorMessage(err)}`);
    } finally {
      set({ updatingBasalt: false });
    }
  },
});
