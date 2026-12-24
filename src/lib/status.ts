import { extractServerEndpoint } from "@/schemas/basaltConfig";
import type {
  BasaltConfigV2,
  HealthStatus,
  ServerSnapshot,
  ServerStatus,
} from "@/types/config";

export const SERVER_STATUS_META: Record<
  ServerStatus,
  { label: string; variant: "outline" | "warning" | "success" | "destructive" }
> = {
  stopped: { label: "Detenido", variant: "outline" },
  starting: { label: "Iniciando…", variant: "warning" },
  loading: { label: "Cargando pesos", variant: "warning" },
  ready: { label: "Listo", variant: "success" },
  error: { label: "Error", variant: "destructive" },
};

/** Deriva un alias válido de modelo a partir de la ruta del archivo `.basalt`. */
export function modelAliasFromPath(path: string): string {
  const stem = path
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.basalt$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-");
  return stem || "basalt-local";
}

/** Resuelve endpoint, modelo activo y estado Online compartidos entre Chat y Agentes. */
export function resolveActiveServer(
  config: BasaltConfigV2,
  snapshot: ServerSnapshot,
  health: HealthStatus | null,
) {
  const endpoint = extractServerEndpoint(config);
  const targetHost = snapshot.pid !== null ? snapshot.host : endpoint.host;
  const targetPort = snapshot.pid !== null ? snapshot.port : endpoint.port;
  const displayHost = targetHost === "0.0.0.0" ? "127.0.0.1" : targetHost === "::" ? "[::1]" : targetHost;
  const first = config.models[0];
  const activeModel =
    health?.model ??
    snapshot.model ??
    first?.alias ??
    (first?.model ? modelAliasFromPath(first.model) : "basalt-local");
  const activeContext = health?.maxContext ?? snapshot.maxContext ?? first?.["max-context"];
  const serverOnline =
    snapshot.status === "ready" || Boolean(health?.reachable && health.status === "ready");
  return { targetHost, targetPort, displayHost, activeModel, activeContext, serverOnline };
}

/** Devuelve la lista única de modelos seleccionables (modelo activo + modelos en config). */
export function collectModelOptions(
  defaultModel: string,
  models: BasaltConfigV2["models"],
): string[] {
  return Array.from(
    new Set([
      defaultModel,
      ...models
        .map((m) => (m.alias || m.model.split(/[\\/]/).pop() || "").trim())
        .filter(Boolean),
    ]),
  );
}
