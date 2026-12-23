import { create } from "zustand";
import type { ThroughputSample } from "@/types/config";

const STORAGE_KEY = "basalt-desktop-throughput-v1";
const MAX_SAMPLES = 80;

function loadSamples(): ThroughputSample[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is ThroughputSample =>
          Boolean(s) &&
          typeof s.id === "string" &&
          typeof s.timestampMs === "number" &&
          (typeof s.decodeTokPerSec === "number" || typeof s.prefillTokPerSec === "number"),
      )
      .slice(-MAX_SAMPLES);
  } catch {
    return [];
  }
}

function saveSamples(samples: ThroughputSample[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(samples.slice(-MAX_SAMPLES)));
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

/** Historial persistente de velocidad real (`tok/s`) capturado desde `/v1/status`, logs y Chat. */
export const useThroughputStore = create<ThroughputStore>()((set, get) => ({
  samples: loadSamples(),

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
    saveSamples(next);
  },

  clearSamples: () => {
    set({ samples: [] });
    saveSamples([]);
  },
}));
