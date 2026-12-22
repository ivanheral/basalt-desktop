import { useCallback, useEffect, useState } from "react";
import { api, isTauriRuntime } from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  getLocaleDict,
  loadLocaleDict,
  normalizeLocale,
  type Locale,
} from "./translations";

/** Hook de internacionalización con carga diferida por idioma y sincronización con la bandeja Rust. */
export function useI18n() {
  const rawLang = useBasaltStore((s) => s.settings.language);
  const updateSettingsLocal = useBasaltStore((s) => s.updateSettingsLocal);
  const [, forceUpdate] = useState(0);

  const locale: Locale = rawLang ? normalizeLocale(rawLang) : "es";
  const t = getLocaleDict(locale);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
    let active = true;
    if (locale !== "es") {
      void loadLocaleDict(locale).then(() => {
        if (active) forceUpdate((n) => n + 1);
      });
    }
    return () => {
      active = false;
    };
  }, [locale]);

  const setLocale = useCallback(
    async (next: Locale) => {
      await loadLocaleDict(next);
      updateSettingsLocal({ language: next });
      forceUpdate((n) => n + 1);
      if (typeof document !== "undefined") {
        document.documentElement.lang = next;
      }
      if (isTauriRuntime()) {
        try {
          await api.setAppLanguage(next);
        } catch {
          // Si falla el comando IPC del tray, conservamos igualmente el cambio local.
        }
      }
    },
    [updateSettingsLocal],
  );

  return { locale, t, setLocale };
}
