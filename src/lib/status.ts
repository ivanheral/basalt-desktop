import { extractServerEndpoint } from "@/schemas/basaltConfig";
import type {
  BasaltConfigV2,
  HealthStatus,
  ServerSnapshot,
  ServerStatus,
} from "@/types/config";

export const SERVER_STATUS_META: Record<
  ServerStatus,
  { variant: "outline" | "warning" | "success" | "destructive" }
> = {
  stopped: { variant: "outline" },
  starting: { variant: "warning" },
  loading: { variant: "warning" },
  ready: { variant: "success" },
  error: { variant: "destructive" },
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

export type ContextSource = "server" | "profile" | "none";

function normalizeModelKey(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Busca el `max-context` configurado para un modelo concreto (o el primero del perfil). */
export function resolveModelMaxContext(
  models: BasaltConfigV2["models"],
  targetModel?: string,
): number | undefined {
  const key = targetModel ? normalizeModelKey(targetModel) : "";
  if (key) {
    const match = models.find((m) => {
      const alias = m.alias ? normalizeModelKey(m.alias) : "";
      const fileName = m.model ? normalizeModelKey(m.model.split(/[\\/]/).pop() ?? "") : "";
      const derived = m.model ? normalizeModelKey(modelAliasFromPath(m.model)) : "";
      return key === alias || key === fileName || key === derived;
    });
    const matchedCtx = match?.["max-context"];
    if (typeof matchedCtx === "number" && Number.isFinite(matchedCtx) && matchedCtx > 0) {
      return matchedCtx;
    }
  }
  const firstCtx = models[0]?.["max-context"];
  return typeof firstCtx === "number" && Number.isFinite(firstCtx) && firstCtx > 0
    ? firstCtx
    : undefined;
}

/** Resuelve endpoint, modelo activo, contexto efectivo y estado Online compartidos entre Chat y Agentes. */
export function resolveActiveServer(
  config: BasaltConfigV2,
  snapshot: ServerSnapshot,
  health: HealthStatus | null,
  preferredModel?: string,
) {
  const endpoint = extractServerEndpoint(config);
  const targetHost = snapshot.pid !== null ? snapshot.host : endpoint.host;
  const targetPort = snapshot.pid !== null ? snapshot.port : endpoint.port;
  const displayHost = targetHost === "0.0.0.0" ? "127.0.0.1" : targetHost === "::" ? "[::1]" : targetHost;
  const first = config.models[0];
  const defaultModel =
    health?.model ??
    snapshot.model ??
    first?.alias ??
    (first?.model ? modelAliasFromPath(first.model) : "basalt-local");
  const modelOptions = collectModelOptions(defaultModel, config.models);
  const activeModel =
    preferredModel && modelOptions.includes(preferredModel) ? preferredModel : defaultModel;

  const runningModel = health?.model ?? snapshot.model ?? null;
  const matchesRunningModel =
    !runningModel || normalizeModelKey(runningModel) === normalizeModelKey(activeModel);
  const liveCtx =
    matchesRunningModel
      ? (health?.maxContext ?? snapshot.maxContext ?? undefined)
      : undefined;
  const profileCtx = resolveModelMaxContext(config.models, activeModel);

  let activeContext: number | undefined;
  let activeContextSource: ContextSource;
  if (typeof liveCtx === "number" && Number.isFinite(liveCtx) && liveCtx > 0) {
    activeContext = liveCtx;
    activeContextSource = "server";
  } else if (profileCtx !== undefined) {
    activeContext = profileCtx;
    activeContextSource = "profile";
  } else {
    activeContext = undefined;
    activeContextSource = "none";
  }

  const serverOnline =
    snapshot.status === "ready" || Boolean(health?.reachable && health.status === "ready");
  return {
    targetHost,
    targetPort,
    displayHost,
    activeModel,
    activeContext,
    activeContextSource,
    serverOnline,
  };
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
