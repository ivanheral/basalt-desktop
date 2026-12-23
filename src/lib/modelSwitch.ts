import { splitCliArgs } from "@/schemas/basaltConfig";
import type { BasaltConfigV2, LogEntry, ProfileRecord } from "@/types/config";

/** Claves gestionadas por el servidor HTTP Python (no aparecen en `basalt --list-flags`). */
const SERVER_ONLY_KEYS = new Set([
  "model",
  "alias",
  "max-running",
  "kv-pool",
  "pool-spread",
  "vision",
  "vision-exe",
  "media-cache",
  "image-url-host",
  "image-dir",
  "image-remote-only",
  "host",
  "script",
  "port",
  "web-host",
  "web-port",
  "open",
  "fit-max-tokens",
  "grammar",
  "more-samplers",
  "gbnf-grammar",
  "api-key",
  "api-key-file",
  "allowed-host",
  "cors-origin",
  "session-headers",
  "max-payload-mib",
  "debug",
  "request-lines",
  "lazy",
  "idle-unload",
  "model-cache-mib",
  "max-loaded-models",
  "max-queue",
  "queue-timeout",
  "idle-sleep",
  "temperature",
  "top-p",
  "top-k",
  "min-p",
  "presence-penalty",
  "frequency-penalty",
  "repetition-penalty",
  "penalty-last-n",
  "seed",
  "tfs",
  "typical",
  "top-a",
  "xtc-threshold",
  "xtc-probability",
  "dynatemp-min",
  "dynatemp-max",
  "dynatemp-exponent",
  "smoothing-factor",
  "smoothing-curve",
  "thinking-temperature",
  "min-free-vram-mib",
  "reasoning-effort",
  "reasoning-budget-tokens",
  "reasoning-wrap-up",
  "thinking-loop-tokens",
  "thinking-max-codeblocks",
  "force-call-on-reopen",
  "video-max-tokens",
  "answer-room",
  "totals-file",
  "health-loading",
  "totals-reset",
  "cost-in",
  "cost-out",
  "cost-cache-write",
  "cost-cache-hit",
]);

function normalizePathKey(raw: string): string {
  return raw.trim().replace(/\\/g, "/").toLowerCase();
}

function fileNameKey(raw: string): string {
  const norm = normalizePathKey(raw);
  const parts = norm.split("/");
  return parts[parts.length - 1] ?? norm;
}

export function normalizeFlagName(flag: string): string {
  return flag.trim().replace(/^-+/, "").toLowerCase();
}

/**
 * Compara las claves de motor en `config` y `extraArgsRaw` contra la salida real
 * de `basalt --list-flags` del binario seleccionado.
 */
export function getUnsupportedConfigFlags(
  config: BasaltConfigV2,
  supportedFlags: string[],
  modelIndex = 0,
  extraArgsRaw = "",
): string[] {
  if (supportedFlags.length === 0) return [];
  const known = new Set(supportedFlags.map(normalizeFlagName));
  const unsupported: string[] = [];
  const seen = new Set<string>();

  const checkKey = (key: string) => {
    const norm = normalizeFlagName(key);
    if (!norm || SERVER_ONLY_KEYS.has(norm) || known.has(norm) || seen.has(norm)) return;
    seen.add(norm);
    unsupported.push(norm);
  };

  const model = config.models[modelIndex];
  if (model) {
    for (const [key, val] of Object.entries(model)) {
      if (val !== undefined && val !== "" && val !== false) checkKey(key);
    }
  }
  if (config.engine) {
    for (const [key, val] of Object.entries(config.engine)) {
      if (val !== undefined && val !== "" && val !== false) checkKey(key);
    }
  }
  if (extraArgsRaw.trim()) {
    const { args } = splitCliArgs(extraArgsRaw);
    for (const arg of args) {
      if (!arg.startsWith("--")) continue;
      const flag = arg.split("=")[0];
      checkKey(flag);
    }
  }
  return unsupported;
}

/**
 * Detecta `unknown argument: --xxx` en los logs del último arranque de Basalt.
 * Funciona con cualquier modelo presente o futuro sin depender de listas estáticas.
 */
export function extractUnknownArguments(logs: LogEntry[]): string[] {
  let startIdx = 0;
  for (let i = logs.length - 1; i >= 0; i--) {
    if (logs[i].stream === "system" && logs[i].message.includes("Lanzando (PID")) {
      startIdx = i;
      break;
    }
  }
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /unknown argument:\s*--([a-z0-9][a-z0-9-]*)/gi;
  for (let i = startIdx; i < logs.length; i++) {
    const msg = logs[i].message;
    let match: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((match = re.exec(msg)) !== null) {
      const flag = match[1].toLowerCase();
      if (!seen.has(flag)) {
        seen.add(flag);
        found.push(flag);
      }
    }
  }
  return found;
}

/** Elimina una flag concreta de `models[*]`, `engine` y `server`. */
export function removeFlagFromConfig(config: BasaltConfigV2, rawFlag: string): BasaltConfigV2 {
  const flag = normalizeFlagName(rawFlag);
  const models = config.models.map((entry) => {
    const next = { ...entry };
    delete next[flag];
    return next;
  });
  let engine = config.engine;
  if (engine && flag in engine) {
    const nextEngine = { ...engine };
    delete nextEngine[flag];
    engine = Object.keys(nextEngine).length > 0 ? nextEngine : undefined;
  }
  let server = config.server;
  if (server && flag in server) {
    const nextServer = { ...server };
    delete nextServer[flag];
    server = Object.keys(nextServer).length > 0 ? nextServer : undefined;
  }
  const out: BasaltConfigV2 = { ...config, models };
  if (engine) out.engine = engine;
  else delete out.engine;
  if (server) out.server = server;
  else delete out.server;
  return out;
}

/** Elimina `--flag` (y su valor si no empieza por `-`) o `--flag=valor` de `extraArgsRaw`. */
export function removeFlagFromCliArgs(extraArgsRaw: string, rawFlag: string): string {
  const target = `--${normalizeFlagName(rawFlag)}`;
  const { args, error } = splitCliArgs(extraArgsRaw);
  if (error || args.length === 0) return extraArgsRaw;
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const cur = args[i];
    if (cur.toLowerCase() === target) {
      if (i + 1 < args.length && !args[i + 1].startsWith("-")) i++;
      continue;
    }
    if (cur.toLowerCase().startsWith(`${target}=`)) continue;
    out.push(cur);
  }
  return out.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(" ");
}

/** Busca si existe un perfil guardado cuyo modelo coincida con la ruta `.basalt` elegida. */
export function findMatchingProfileForModel(
  profiles: ProfileRecord[],
  modelPath: string,
): ProfileRecord | null {
  const targetFull = normalizePathKey(modelPath);
  const targetBase = fileNameKey(modelPath);
  if (!targetBase) return null;

  const exact = profiles.find((p) => {
    const pm = p.config.models?.[0]?.model;
    return typeof pm === "string" && normalizePathKey(pm) === targetFull;
  });
  if (exact) return exact;

  return (
    profiles.find((p) => {
      const pm = p.config.models?.[0]?.model;
      return typeof pm === "string" && fileNameKey(pm) === targetBase;
    }) ?? null
  );
}

export interface VramOomError {
  context: number;
  neededMib: number;
  availableMib: number;
}

const CONTEXT_STEPS = [1048576, 524288, 262144, 131072, 65536, 32768, 16384, 8192];

/** Devuelve el siguiente escalón seguro por debajo del `max-context` actual. */
export function stepDownContext(currentContext: number): number | null {
  for (const step of CONTEXT_STEPS) {
    if (step < currentContext) return step;
  }
  return null;
}

/**
 * Detecta el error real de Basalt cuando `--max-context` no cabe en VRAM:
 * `--max-context 131072 needs 2480 MiB, 0 MiB available; lower --max-context`.
 */
export function extractVramOomContextError(logs: LogEntry[]): VramOomError | null {
  let startIdx = 0;
  for (let i = logs.length - 1; i >= 0; i--) {
    if (logs[i].stream === "system" && logs[i].message.includes("Lanzando (PID")) {
      startIdx = i;
      break;
    }
  }
  const re = /--max-context\s+(\d+)\s+needs\s+(\d+)\s*MiB,\s*(\d+)\s*MiB\s+available/i;
  for (let i = logs.length - 1; i >= startIdx; i--) {
    const match = re.exec(logs[i].message);
    if (match) {
      return {
        context: Number(match[1]),
        neededMib: Number(match[2]),
        availableMib: Number(match[3]),
      };
    }
  }
  return null;
}
