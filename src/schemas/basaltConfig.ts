import { z } from "zod";
import type { BasaltConfigV2 } from "@/types/config";

const numberOrNumericString = z.union([z.number(), z.string()]);

const modelEntrySchema = z
  .object({
    model: z
      .string({ required_error: "La ruta del archivo .basalt es obligatoria." })
      .min(1, "La ruta del archivo .basalt no puede estar vacía."),
    alias: z.string().optional(),
    gpu: z
      .union([z.string(), z.number(), z.array(z.number().int().min(0))])
      .optional(),
    "gpu-mode": z.string().optional(),
    "gpu-share": z.union([z.string(), z.number(), z.array(z.number().positive())]).optional(),
    kv: z.string().optional(),
    "kv-pool": z.union([z.boolean(), z.string(), z.number().int().positive()]).optional(),
    "kv-resident": numberOrNumericString.optional(),
    "max-context": z.number().int().min(512, "max-context debe ser ≥ 512").optional(),
    "max-running": z
      .number()
      .int()
      .min(1, "max-running debe estar entre 1 y 64")
      .max(64, "max-running debe estar entre 1 y 64")
      .optional(),
  })
  .passthrough()
  .superRefine((entry, ctx) => {
    const gpuCount = countGpus(entry.gpu);
    const gpuMode = typeof entry["gpu-mode"] === "string" ? entry["gpu-mode"].trim() : "";
    if (gpuCount >= 2 && !gpuMode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["gpu-mode"],
        message: "gpu-mode es obligatorio cuando se seleccionan 2 o más GPUs (ej. peer o split).",
      });
    }
    if (gpuCount === 1 && gpuMode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["gpu-mode"],
        message: "gpu-mode no debe definirse cuando solo hay 1 GPU configurada.",
      });
    }
  });

const serverSchema = z
  .object({
    host: z.string().min(1).optional(),
    port: z
      .union([z.number().int().min(1).max(65535), z.string().regex(/^\d+$/)])
      .optional(),
    "web-host": z.string().optional(),
    "web-port": z
      .union([z.number().int().min(1).max(65535), z.string().regex(/^\d+$/)])
      .optional(),
    "health-loading": z.union([z.literal("200"), z.literal("503"), z.literal(200), z.literal(503)]).optional(),
    "max-loaded-models": z.number().int().min(1).optional(),
    "max-queue": z.number().int().min(0).optional(),
    "queue-timeout": z.number().min(0).optional(),
    "max-payload-mib": z.number().int().min(1).optional(),
    "more-samplers": z.enum(["on", "off"]).optional(),
    "gbnf-grammar": z.enum(["on", "off"]).optional(),
  })
  .passthrough()
  .superRefine((srv, ctx) => {
    if ("api-key" in srv) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["api-key"],
        message: "api-key no puede ir en basalt_config.json; usa el flag CLI --api-key.",
      });
    }
    if ("api-key-file" in srv) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["api-key-file"],
        message: "api-key-file no puede ir en basalt_config.json; usa el flag CLI --api-key-file.",
      });
    }
    const p = srv.port !== undefined ? Number(srv.port) : undefined;
    const wp = srv["web-port"] !== undefined ? Number(srv["web-port"]) : undefined;
    if (p !== undefined && wp !== undefined && p === wp) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["web-port"],
        message: "web-port debe ser distinto de port.",
      });
    }
    if (srv["web-host"] && wp === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["web-port"],
        message: "web-host requiere definir web-port.",
      });
    }
  });

const engineSchema = z
  .object({
    "pool-workers": z.number().int().min(1).optional(),
    "pool-affinity": z.enum(["auto", "p-cores", "all"]).optional(),
    "vram-reserve-mib": z.number().int().min(0).optional(),
    "ram-reserve-mib": z.number().int().min(0).optional(),
    "resident-budget-gib": z.number().min(0).optional(),
    "prefill-cpu-share": z.number().min(0).max(1).optional(),
    "adapt-decay": z.number().min(0).max(1).optional(),
    "stall-seconds": z.number().int().min(0).optional(),
    "reasoning-effort": z.string().optional(),
    "reasoning-wrap-up": z.enum(["model", "bare"]).optional(),
    "script-filter": z.enum(["off", "auto", "ban-cjk", "ban-latin"]).optional(),
    "conversation-cache-eviction": z.enum(["lru", "value"]).optional(),
  })
  .passthrough();

/**
 * Esquema Zod de `basalt_config.json` v2 con `.passthrough()` para soportar
 * cualquier clave futura sin bloquear la extensibilidad total.
 */
export const basaltConfigV2Schema = z
  .object({
    version: z.literal(2, {
      errorMap: () => ({ message: "La versión de basalt_config.json debe ser 2." }),
    }),
    models: z
      .array(modelEntrySchema)
      .min(1, "Debe configurarse al menos un modelo en 'models'."),
    engine: engineSchema.optional(),
    server: serverSchema.optional(),
  })
  .passthrough();

export interface ConfigValidationIssue {
  path: string;
  message: string;
}

export function validateBasaltConfig(value: unknown): {
  ok: true;
  data: BasaltConfigV2;
} | {
  ok: false;
  issues: ConfigValidationIssue[];
} {
  const result = basaltConfigV2Schema.safeParse(value);
  if (result.success) {
    return { ok: true, data: result.data as BasaltConfigV2 };
  }
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.length > 0 ? issue.path.join(".") : "(raíz)",
      message: issue.message,
    })),
  };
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

/** Extrae el valor de `--api-key` desde los argumentos CLI adicionales, si existe. */
export function extractCliApiKey(extraArgsRaw: string): string | undefined {
  const { args } = splitCliArgs(extraArgsRaw);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--api-key" && args[i + 1]) return args[i + 1];
    if (args[i].startsWith("--api-key=")) return args[i].slice("--api-key=".length);
  }
  return undefined;
}

function quoteCliArg(arg: string): string {
  if (!arg || /[\s"]/.test(arg)) {
    return `"${arg.replace(/"/g, '\\"')}"`;
  }
  return arg;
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
