import { quoteCliArg, splitCliArgs } from "@/schemas/basaltConfig";
import { pathKey } from "@/lib/utils";
import type { BasaltConfigV2, LogEntry, ProfileRecord, ServerTelemetry } from "@/types/config";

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
  return pathKey(raw.trim().replace(/\\/g, "/"));
}

function fileNameKey(raw: string): string {
  const norm = raw.trim().replace(/\\/g, "/");
  const parts = norm.split("/");
  return (parts[parts.length - 1] ?? norm).toLowerCase();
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

function getLatestLaunchLogs(logs: LogEntry[]): LogEntry[] {
  let latestLaunchId: number | null = null;
  for (let i = logs.length - 1; i >= 0; i--) {
    if (typeof logs[i].launchId === "number") {
      latestLaunchId = logs[i].launchId ?? null;
      break;
    }
  }
  if (latestLaunchId !== null) {
    return logs.filter((entry) => entry.launchId === latestLaunchId);
  }
  // Fallback para entradas antiguas o tests sin launchId estructurado.
  let startIdx = 0;
  for (let i = logs.length - 1; i >= 0; i--) {
    if (logs[i].stream === "system" && logs[i].message.includes("Lanzando (PID")) {
      startIdx = i;
      break;
    }
  }
  return logs.slice(startIdx);
}

/**
 * Detecta flags rechazadas en los logs del último arranque de Basalt:
 * `unknown argument: --xxx` y `--xxx is not an engine flag`.
 * Funciona con cualquier modelo presente o futuro sin depender de listas estáticas.
 */
export function extractUnknownArguments(logs: LogEntry[]): string[] {
  const recent = getLatestLaunchLogs(logs);
  const found: string[] = [];
  const seen = new Set<string>();
  const patterns = [
    /unknown argument:\s*--([a-z0-9][a-z0-9-]*)/gi,
    /--([a-z0-9][a-z0-9-]*)\s+is not an engine flag/gi,
  ];
  for (const entry of recent) {
    const msg = entry.message;
    for (const re of patterns) {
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
  return out.map(quoteCliArg).join(" ");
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

export interface UvSyncMismatchError {
  pythonPath: string;
  detail: string;
  expected: string;
  projectDir: string;
}

export interface StartupDiagnostics {
  noVisionProjector: boolean;
  unsupportedArch: string | null;
  uvSyncMismatch: UvSyncMismatchError | null;
  missingModelPath: string | null;
  portInUse: boolean;
  portNumber: number | null;
}

/**
 * Extrae errores accionables de carga del último arranque de Basalt
 * (sin vision projector, arquitectura no soportada, uv.lock incompatible, .basalt faltante, puerto ocupado).
 */
export function extractStartupDiagnostics(logs: LogEntry[]): StartupDiagnostics {
  const recent = getLatestLaunchLogs(logs);
  let noVisionProjector = false;
  let unsupportedArch: string | null = null;
  let uvSyncMismatch: UvSyncMismatchError | null = null;
  let missingModelPath: string | null = null;
  let portInUse = false;
  let portNumber: number | null = null;

  const archRe = /no dialect for architecture\s+['"]?([a-z0-9_.-]+)['"]?/i;
  const uvRe =
    /the Python environment of\s+(.+?)\s+has\s+(.+?)\s*\(uv\.lock:\s*([^)]+)\):\s*run\s+`?uv sync`?\s+in\s+([^\r\n(]+)/i;
  const missingRe =
    /archivo \.basalt no encontrado:\s*(.+?)(?:\s*\(|$)|no such file or directory.*?([A-Za-z]:\\[^\r\n]+\.basalt|\/[^\r\n]+\.basalt)/i;
  const portRe =
    /port\s+(\d+)\s+(?:on\s+\S+\s+)?is\s+(?:already\s+)?in\s+use|address already in use|only one usage of each socket address/i;

  for (let i = recent.length - 1; i >= 0; i--) {
    const msg = recent[i].message;
    if (!noVisionProjector && /no vision projector|drop --vision/i.test(msg)) {
      noVisionProjector = true;
    }
    if (!unsupportedArch) {
      const m = archRe.exec(msg);
      if (m) unsupportedArch = m[1];
    }
    if (!uvSyncMismatch) {
      const m = uvRe.exec(msg);
      if (m) {
        uvSyncMismatch = {
          pythonPath: m[1].trim(),
          detail: m[2].trim(),
          expected: m[3].trim(),
          projectDir: m[4].trim().replace(/[`'"]+$/g, ""),
        };
      }
    }
    if (!missingModelPath) {
      const m = missingRe.exec(msg);
      if (m) missingModelPath = (m[1] || m[2] || "").trim();
    }
    if (!portInUse) {
      const m = portRe.exec(msg);
      if (m) {
        portInUse = true;
        if (m[1]) portNumber = Number(m[1]);
      }
    }
  }

  return {
    noVisionProjector,
    unsupportedArch,
    uvSyncMismatch,
    missingModelPath,
    portInUse,
    portNumber,
  };
}

/**
 * Detecta el error real de Basalt cuando `--max-context` no cabe en VRAM:
 * `--max-context 131072 needs 2480 MiB, 0 MiB available; lower --max-context`.
 */
export function extractVramOomContextError(logs: LogEntry[]): VramOomError | null {
  const recent = getLatestLaunchLogs(logs);
  const re = /--max-context\s+(\d+)\s+needs\s+(\d+)\s*MiB,\s*(\d+)\s*MiB\s+available/i;
  for (let i = recent.length - 1; i >= 0; i--) {
    const match = re.exec(recent[i].message);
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

export interface DiskOffloadWarning {
  active: boolean;
  reasons: string[];
  hasDiskCacheConfig: boolean;
  hasRamPressure: boolean;
  hasHighDiskRead: boolean;
}

const RAM_SWAP_PRESSURE_RATIO = 0.9;
const HIGH_DISK_READ_MB_S = 50;

/**
 * Detecta señales de posible offloading, paginación o escritura en disco duro/SSD
 * combinando la configuración activa y la telemetría en tiempo real.
 */
export function detectDiskOffloadRisk(
  config: BasaltConfigV2,
  telemetry?: ServerTelemetry | null,
): DiskOffloadWarning {
  const reasons: string[] = [];
  let hasDiskCacheConfig = false;
  let hasRamPressure = false;
  let hasHighDiskRead = false;

  const model = config.models[0];
  const engine = config.engine;
  const server = config.server;

  const convDisk =
    (typeof model?.["conversation-cache-disk-mib"] === "number"
      ? model["conversation-cache-disk-mib"]
      : undefined) ??
    (typeof engine?.["conversation-cache-disk-mib"] === "number"
      ? engine["conversation-cache-disk-mib"]
      : undefined);
  if (typeof convDisk === "number" && convDisk > 0) {
    hasDiskCacheConfig = true;
    reasons.push(`conversation-cache-disk-mib=${convDisk}`);
  }

  const profSave =
    (typeof engine?.["expert-profile-save"] === "string"
      ? engine["expert-profile-save"].trim()
      : "") ||
    (typeof model?.["expert-profile-save"] === "string"
      ? model["expert-profile-save"].trim()
      : "");
  if (profSave) {
    hasDiskCacheConfig = true;
    reasons.push("expert-profile-save");
  }

  const totalsFile =
    typeof server?.["totals-file"] === "string" ? server["totals-file"].trim() : "";
  if (totalsFile) {
    hasDiskCacheConfig = true;
    reasons.push("totals-file");
  }

  const mmapExperts = Boolean(engine?.["mmap-experts"] || model?.["mmap-experts"]);
  if (mmapExperts) {
    reasons.push("mmap-experts");
  }

  const pleIoRaw =
    (typeof model?.["ple-io"] === "string" ? model["ple-io"] : undefined) ??
    (typeof engine?.["ple-io"] === "string" ? engine["ple-io"] : undefined);
  if (pleIoRaw?.trim().toLowerCase() === "direct") {
    reasons.push("ple-io=direct");
  }

  if (
    telemetry?.ram?.usedGib != null &&
    telemetry.ram.totalGib != null &&
    telemetry.ram.totalGib > 0
  ) {
    const ratio = telemetry.ram.usedGib / telemetry.ram.totalGib;
    if (ratio >= RAM_SWAP_PRESSURE_RATIO) {
      hasRamPressure = true;
      reasons.push(`RAM ${Math.round(ratio * 100)}%`);
    }
  }

  if (telemetry?.diskReadMb != null && telemetry.diskReadMb >= HIGH_DISK_READ_MB_S) {
    hasHighDiskRead = true;
    reasons.push(`disk ${telemetry.diskReadMb.toFixed(0)} MB/s`);
  }

  return {
    active: hasDiskCacheConfig || hasRamPressure || hasHighDiskRead,
    reasons,
    hasDiskCacheConfig,
    hasRamPressure,
    hasHighDiskRead,
  };
}

/**
 * Comprueba si el drafter especulativo está activo por CLI, configuración o
 * en los logs del último arranque (`verify-window=N`).
 */
export function hasActiveDrafterSpec(
  config: BasaltConfigV2,
  extraArgsRaw: string,
  logs: LogEntry[],
): boolean {
  const { args } = splitCliArgs(extraArgsRaw);
  for (let i = args.length - 1; i >= 0; i--) {
    const arg = args[i];
    if (arg.toLowerCase() === "--spec" && i + 1 < args.length) {
      const n = Number(args[i + 1]);
      if (Number.isFinite(n)) return n > 1;
    }
    if (arg.toLowerCase().startsWith("--spec=")) {
      const n = Number(arg.slice("--spec=".length));
      if (Number.isFinite(n)) return n > 1;
    }
  }
  const modelSpec = config.models[0]?.spec;
  if (typeof modelSpec === "number" && Number.isFinite(modelSpec)) {
    return modelSpec > 1;
  }
  const engineSpec = config.engine?.spec;
  if (typeof engineSpec === "number" && Number.isFinite(engineSpec)) {
    return engineSpec > 1;
  }
  const recent = getLatestLaunchLogs(logs);
  const re = /\bverify-window=(\d+)\b/i;
  for (let i = recent.length - 1; i >= 0; i--) {
    const m = re.exec(recent[i].message);
    if (m) return Number(m[1]) > 1;
  }
  return false;
}
