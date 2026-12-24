import type { BasaltConfigV2 } from "@/types/config";

export interface ConfigValidationIssue {
  path: string;
  message: string;
}

const DIGITS_RE = /^\d+$/;
const POOL_AFFINITY = new Set(["auto", "p-cores", "all"]);
const ON_OFF = new Set(["on", "off"]);
const REASONING_WRAP_UP = new Set(["model", "bare"]);
const SCRIPT_FILTER = new Set(["off", "auto", "ban-cjk", "ban-latin"]);
const CACHE_EVICTION = new Set(["lru", "value"]);
const HEALTH_LOADING = new Set<unknown>(["200", "503", 200, 503]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isOptionalString(
  obj: Record<string, unknown>,
  key: string,
  prefix: string,
  issues: ConfigValidationIssue[],
  minLen = 0,
): void {
  const val = obj[key];
  if (val === undefined) return;
  if (typeof val !== "string" || val.length < minLen) {
    issues.push({
      path: `${prefix}.${key}`,
      message: minLen > 0 ? `${key} debe ser una cadena no vacía.` : `${key} debe ser una cadena.`,
    });
  }
}

function isOptionalIntRange(
  obj: Record<string, unknown>,
  key: string,
  prefix: string,
  issues: ConfigValidationIssue[],
  min: number,
  max?: number,
  customMessage?: string,
): void {
  const val = obj[key];
  if (val === undefined) return;
  if (!isInt(val) || val < min || (max !== undefined && val > max)) {
    issues.push({
      path: `${prefix}.${key}`,
      message:
        customMessage ??
        (max !== undefined
          ? `${key} debe ser un entero entre ${min} y ${max}.`
          : `${key} debe ser un entero ≥ ${min}.`),
    });
  }
}

function isOptionalNumRange(
  obj: Record<string, unknown>,
  key: string,
  prefix: string,
  issues: ConfigValidationIssue[],
  min: number,
  max?: number,
): void {
  const val = obj[key];
  if (val === undefined) return;
  if (!isFiniteNum(val) || val < min || (max !== undefined && val > max)) {
    issues.push({
      path: `${prefix}.${key}`,
      message:
        max !== undefined
          ? `${key} debe ser un número entre ${min} y ${max}.`
          : `${key} debe ser un número ≥ ${min}.`,
    });
  }
}

function isOptionalEnum(
  obj: Record<string, unknown>,
  key: string,
  prefix: string,
  allowed: Set<string>,
  issues: ConfigValidationIssue[],
): void {
  const val = obj[key];
  if (val === undefined) return;
  if (typeof val !== "string" || !allowed.has(val)) {
    issues.push({
      path: `${prefix}.${key}`,
      message: `${key} debe ser uno de: ${Array.from(allowed).join(", ")}.`,
    });
  }
}

function isValidPort(val: unknown): boolean {
  if (isInt(val)) return val >= 1 && val <= 65535;
  return typeof val === "string" && DIGITS_RE.test(val);
}

function validateModelEntry(
  entry: unknown,
  idx: number,
  issues: ConfigValidationIssue[],
): void {
  const prefix = `models.${idx}`;
  if (!isRecord(entry)) {
    issues.push({ path: prefix, message: "Cada entrada de 'models' debe ser un objeto." });
    return;
  }

  if (typeof entry.model !== "string") {
    issues.push({ path: `${prefix}.model`, message: "La ruta del archivo .basalt es obligatoria." });
  } else if (entry.model.trim().length < 1) {
    issues.push({
      path: `${prefix}.model`,
      message: "La ruta del archivo .basalt no puede estar vacía.",
    });
  }

  isOptionalString(entry, "alias", prefix, issues);
  isOptionalString(entry, "gpu-mode", prefix, issues);
  isOptionalString(entry, "kv", prefix, issues);

  if (entry.gpu !== undefined) {
    const g = entry.gpu;
    const valid =
      typeof g === "string" ||
      (isInt(g) && g >= 0) ||
      (Array.isArray(g) && g.every((x) => isInt(x) && x >= 0));
    if (!valid) {
      issues.push({ path: `${prefix}.gpu`, message: "gpu debe ser texto, entero ≥ 0 o lista de enteros ≥ 0." });
    }
  }

  if (entry["gpu-share"] !== undefined) {
    const s = entry["gpu-share"];
    const valid =
      typeof s === "string" ||
      (isFiniteNum(s) && s > 0) ||
      (Array.isArray(s) && s.every((x) => isFiniteNum(x) && x > 0));
    if (!valid) {
      issues.push({
        path: `${prefix}.gpu-share`,
        message: "gpu-share debe ser texto, número positivo o lista de números positivos.",
      });
    }
  }

  if (entry["kv-pool"] !== undefined) {
    const p = entry["kv-pool"];
    const valid = typeof p === "boolean" || typeof p === "string" || (isInt(p) && p > 0);
    if (!valid) {
      issues.push({ path: `${prefix}.kv-pool`, message: "kv-pool debe ser booleano, texto o entero positivo." });
    }
  }

  if (entry["kv-resident"] !== undefined) {
    const r = entry["kv-resident"];
    if (typeof r !== "string" && !isFiniteNum(r)) {
      issues.push({ path: `${prefix}.kv-resident`, message: "kv-resident debe ser número o texto." });
    }
  }

  isOptionalIntRange(entry, "max-context", prefix, issues, 512, undefined, "max-context debe ser ≥ 512");
  isOptionalIntRange(
    entry,
    "max-running",
    prefix,
    issues,
    1,
    64,
    "max-running debe estar entre 1 y 64",
  );

  const gpuCount = countGpus(entry.gpu);
  const gpuMode = typeof entry["gpu-mode"] === "string" ? entry["gpu-mode"].trim() : "";
  if (gpuCount >= 2 && !gpuMode) {
    issues.push({
      path: `${prefix}.gpu-mode`,
      message: "gpu-mode es obligatorio cuando se seleccionan 2 o más GPUs (ej. peer o split).",
    });
  }
  if (gpuCount === 1 && gpuMode) {
    issues.push({
      path: `${prefix}.gpu-mode`,
      message: "gpu-mode no debe definirse cuando solo hay 1 GPU configurada.",
    });
  }
}

function validateServer(server: unknown, issues: ConfigValidationIssue[]): void {
  const prefix = "server";
  if (!isRecord(server)) {
    issues.push({ path: prefix, message: "server debe ser un objeto." });
    return;
  }

  isOptionalString(server, "host", prefix, issues, 1);
  isOptionalString(server, "web-host", prefix, issues);

  if (server.port !== undefined && !isValidPort(server.port)) {
    issues.push({ path: `${prefix}.port`, message: "port debe ser un puerto válido (1-65535)." });
  }
  if (server["web-port"] !== undefined && !isValidPort(server["web-port"])) {
    issues.push({
      path: `${prefix}.web-port`,
      message: "web-port debe ser un puerto válido (1-65535).",
    });
  }
  if (server["health-loading"] !== undefined && !HEALTH_LOADING.has(server["health-loading"])) {
    issues.push({
      path: `${prefix}.health-loading`,
      message: "health-loading debe ser 200 o 503.",
    });
  }

  isOptionalIntRange(server, "max-loaded-models", prefix, issues, 1);
  isOptionalIntRange(server, "max-queue", prefix, issues, 0);
  isOptionalNumRange(server, "queue-timeout", prefix, issues, 0);
  isOptionalIntRange(server, "max-payload-mib", prefix, issues, 1);
  isOptionalEnum(server, "more-samplers", prefix, ON_OFF, issues);
  isOptionalEnum(server, "gbnf-grammar", prefix, ON_OFF, issues);

  if ("api-key" in server) {
    issues.push({
      path: `${prefix}.api-key`,
      message: "api-key no puede ir en basalt_config.json; usa el flag CLI --api-key.",
    });
  }
  if ("api-key-file" in server) {
    issues.push({
      path: `${prefix}.api-key-file`,
      message: "api-key-file no puede ir en basalt_config.json; usa el flag CLI --api-key-file.",
    });
  }

  const p = server.port !== undefined ? Number(server.port) : undefined;
  const wp = server["web-port"] !== undefined ? Number(server["web-port"]) : undefined;
  if (p !== undefined && wp !== undefined && p === wp) {
    issues.push({ path: `${prefix}.web-port`, message: "web-port debe ser distinto de port." });
  }
  if (server["web-host"] && wp === undefined) {
    issues.push({ path: `${prefix}.web-port`, message: "web-host requiere definir web-port." });
  }
}

function validateEngine(engine: unknown, issues: ConfigValidationIssue[]): void {
  const prefix = "engine";
  if (!isRecord(engine)) {
    issues.push({ path: prefix, message: "engine debe ser un objeto." });
    return;
  }

  isOptionalIntRange(engine, "pool-workers", prefix, issues, 1);
  isOptionalEnum(engine, "pool-affinity", prefix, POOL_AFFINITY, issues);
  isOptionalIntRange(engine, "vram-reserve-mib", prefix, issues, 0);
  isOptionalIntRange(engine, "ram-reserve-mib", prefix, issues, 0);
  isOptionalNumRange(engine, "resident-budget-gib", prefix, issues, 0);
  isOptionalNumRange(engine, "prefill-cpu-share", prefix, issues, 0, 1);
  isOptionalNumRange(engine, "adapt-decay", prefix, issues, 0, 1);
  isOptionalIntRange(engine, "stall-seconds", prefix, issues, 0);
  isOptionalString(engine, "reasoning-effort", prefix, issues);
  isOptionalEnum(engine, "reasoning-wrap-up", prefix, REASONING_WRAP_UP, issues);
  isOptionalEnum(engine, "script-filter", prefix, SCRIPT_FILTER, issues);
  isOptionalEnum(engine, "conversation-cache-eviction", prefix, CACHE_EVICTION, issues);
}

/**
 * Valida `basalt_config.json` v2 sin dependencias externas, conservando
 * cualquier clave futura (passthrough).
 */
export function validateBasaltConfig(value: unknown):
  | { ok: true; data: BasaltConfigV2 }
  | { ok: false; issues: ConfigValidationIssue[] } {
  const issues: ConfigValidationIssue[] = [];
  if (!isRecord(value)) {
    return {
      ok: false,
      issues: [{ path: "(raíz)", message: "La configuración debe ser un objeto JSON." }],
    };
  }

  if (value.version !== 2) {
    issues.push({ path: "version", message: "La versión de basalt_config.json debe ser 2." });
  }

  if (!Array.isArray(value.models) || value.models.length < 1) {
    issues.push({ path: "models", message: "Debe configurarse al menos un modelo en 'models'." });
  } else {
    value.models.forEach((entry, idx) => validateModelEntry(entry, idx, issues));
  }

  if (value.engine !== undefined) validateEngine(value.engine, issues);
  if (value.server !== undefined) validateServer(value.server, issues);

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, data: value as BasaltConfigV2 };
}

/** Elimina comentarios de línea `//` fuera de cadenas JSON (compatibilidad Basalt). */
export function stripJsonLineComments(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (inString) {
      out += c;
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      out += c;
      continue;
    }
    if (c === "/" && input[i + 1] === "/") {
      while (i < input.length && input[i] !== "\n") i++;
      if (i < input.length) out += "\n";
      continue;
    }
    out += c;
  }
  return out;
}

/** Tokeniza flags CLI respetando comillas simples/dobles (idéntico al backend Rust). */
export function splitCliArgs(input: string): { args: string[]; error: string | null } {
  const args: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let tokenStarted = false;

  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (inSingle) {
      if (c === "'") inSingle = false;
      else current += c;
      continue;
    }
    if (inDouble) {
      if (c === '"') inDouble = false;
      else if (c === "\\" && (input[i + 1] === '"' || input[i + 1] === "\\")) {
        current += input[i + 1];
        i++;
      } else current += c;
      continue;
    }
    if (c === "'") {
      inSingle = true;
      tokenStarted = true;
    } else if (c === '"') {
      inDouble = true;
      tokenStarted = true;
    } else if (/\s/.test(c)) {
      if (tokenStarted) {
        args.push(current);
        current = "";
        tokenStarted = false;
      }
    } else {
      current += c;
      tokenStarted = true;
    }
  }

  if (inSingle || inDouble) {
    return { args: [], error: "Hay comillas sin cerrar en los argumentos CLI adicionales." };
  }
  if (tokenStarted) args.push(current);
  return { args, error: null };
}

/** Cita de forma segura un argumento CLI preservando comillas y barras invertidas finales de Windows. */
export function quoteCliArg(arg: string): string {
  if (!arg || /[\s"]/.test(arg)) {
    const escaped = arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1");
    return `"${escaped}"`;
  }
  return arg;
}

/** Extrae el valor de `--api-key` desde los argumentos CLI adicionales, si existe. */
export function extractCliApiKey(extraArgsRaw: string): string | undefined {
  const { args } = splitCliArgs(extraArgsRaw);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--api-key" && args[i + 1]) return args[i + 1];
    if (args[i].startsWith("--api-key=")) return args[i].slice("--api-key=".length);
  }
  return undefined;
}

/** Genera la vista previa exacta del comando `basalt serve` sin esperar IPC. */
export function buildCliCommandPreview(params: {
  executable: string;
  configPath: string;
  pythonPath?: string;
  extraArgsRaw?: string;
}): { commandLine: string; error: string | null } {
  const exe = params.executable.trim() || "basalt";
  const cfg = params.configPath.trim() || "basalt_config.json";
  const { args: extra, error } = splitCliArgs(params.extraArgsRaw ?? "");
  const args = ["serve", "--config", cfg];
  const py = params.pythonPath?.trim() ?? "";
  if (py && !extra.some((a) => a === "--python" || a.startsWith("--python="))) {
    args.push("--python", py);
  }
  args.push(...extra);
  return {
    commandLine: [exe, ...args].map(quoteCliArg).join(" "),
    error,
  };
}

function normalizeDisplayHost(rawHost: string): string {
  if (rawHost === "0.0.0.0") return "127.0.0.1";
  if (rawHost === "::") return "[::1]";
  return rawHost.includes(":") && !rawHost.startsWith("[") ? `[${rawHost}]` : rawHost;
}

/** Calcula host y puerto efectivos de `server` para `/health` y enlaces rápidos. */
export function extractServerEndpoint(config: BasaltConfigV2): {
  host: string;
  port: number;
  webHost: string;
  webPort: number;
  apiBaseUrl: string;
  dashboardUrl: string;
  docsUrl: string;
} {
  const srv = config.server ?? {};
  const rawHost = typeof srv.host === "string" && srv.host.trim() ? srv.host.trim() : "127.0.0.1";
  const rawPort = Number(srv.port ?? 8080);
  const port = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 8080;

  const rawWebPort = srv["web-port"] !== undefined ? Number(srv["web-port"]) : port;
  const webPort =
    Number.isFinite(rawWebPort) && rawWebPort > 0 && rawWebPort <= 65535 ? rawWebPort : port;
  const rawWebHost =
    srv["web-port"] !== undefined && typeof srv["web-host"] === "string" && srv["web-host"].trim()
      ? srv["web-host"].trim()
      : rawHost;

  const displayHost = normalizeDisplayHost(rawHost);
  const displayWebHost = normalizeDisplayHost(rawWebHost);

  return {
    host: rawHost,
    port,
    webHost: rawWebHost,
    webPort,
    apiBaseUrl: `http://${displayHost}:${port}/v1`,
    dashboardUrl: `http://${displayWebHost}:${webPort}/`,
    docsUrl: `http://${displayHost}:${port}/docs`,
  };
}

export function countGpus(gpu: unknown): number {
  if (gpu === undefined || gpu === null || gpu === "") return 0;
  if (Array.isArray(gpu)) return gpu.length;
  if (typeof gpu === "number") return 1;
  if (typeof gpu === "string") {
    const trimmed = gpu.trim();
    if (!trimmed) return 0;
    if (trimmed.toLowerCase() === "all") return 2;
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean).length;
  }
  return 0;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let val = bytes;
  let idx = -1;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(val >= 100 ? 0 : 1)} ${units[idx]}`;
}

export const DEFAULT_BASALT_CONFIG: BasaltConfigV2 = {
  version: 2,
  models: [
    {
      model: "models/model.basalt",
      alias: "basalt-local",
      gpu: "0",
      kv: "int8",
      "max-context": 32768,
      "max-running": 1,
    },
  ],
  engine: {
    "resident-experts": true,
    "expert-cache": "auto",
    "vram-reserve-mib": 700,
    "ram-reserve-mib": 2048,
    "pool-affinity": "auto",
  },
  server: {
    host: "127.0.0.1",
    port: 8080,
    open: false,
  },
};
