import { create } from "zustand";
import type { ThroughputSample } from "@/types/config";

const LEGACY_STORAGE_KEY = "basalt-desktop-throughput-v1";
const MAX_SAMPLES = 80;

// Limpia datos persistidos antiguos: el rendimiento solo vive durante la sesión actual.
if (typeof window !== "undefined") {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Silencioso si localStorage no está disponible.
  }
}

const LOG_TIMINGS_RE =
  /prompt\s+(\d+)\s+tokens[\s\S]*?\(\s*(\d+(?:\.\d+)?)\s+tok\/s\s*\)[\s\S]*?(\d+)\s+generated\s+in\s+\d+(?:\.\d+)?\s*ms\s*\(\s*(\d+(?:\.\d+)?)\s+tok\/s\s*\)/i;

/** Extrae métricas reales de `prompt`/`generated` desde una línea de log del motor Basalt. */
export function parseThroughputLogLine(
  logId: number,
  timestampMs: number,
  message: string,
): ThroughputSample | null {
  const match = LOG_TIMINGS_RE.exec(message);
  if (!match) return null;
  const promptTokens = Number(match[1]);
  const prefillTokPerSec = Number(match[2]);
  const outputTokens = Number(match[3]);
  const decodeTokPerSec = Number(match[4]);
  if (!Number.isFinite(decodeTokPerSec) && !Number.isFinite(prefillTokPerSec)) return null;
  return {
    id: `log-${logId}`,
    timestampMs,
    promptTokens: Number.isFinite(promptTokens) ? promptTokens : null,
    outputTokens: Number.isFinite(outputTokens) ? outputTokens : null,
    cachedTokens: null,
    prefillTokPerSec: Number.isFinite(prefillTokPerSec) && prefillTokPerSec > 0 ? prefillTokPerSec : null,
    decodeTokPerSec: Number.isFinite(decodeTokPerSec) && decodeTokPerSec > 0 ? decodeTokPerSec : null,
    source: "log",
  };
}

interface ThroughputStore {
  samples: ThroughputSample[];
  recordSample: (sample: ThroughputSample) => void;
  clearSamples: () => void;
}

/** Historial en memoria de velocidad real (`tok/s`); se reinicia al cerrar la app. */
export const useThroughputStore = create<ThroughputStore>()((set, get) => ({
  samples: [],

  recordSample: (sample) => {
    if (
      (sample.decodeTokPerSec === null || sample.decodeTokPerSec <= 0) &&
      (sample.prefillTokPerSec === null || sample.prefillTokPerSec <= 0)
    ) {
      return;
    }
    const existing = get().samples;
    if (existing.some((s) => s.id === sample.id)) return;
    const next = [...existing, sample].slice(-MAX_SAMPLES);
    set({ samples: next });
  },

  clearSamples: () => {
    set({ samples: [] });
  },
}));
