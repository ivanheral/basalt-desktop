import type { BasaltConfigV2, ProfileRecord } from "@/types/config";

export const MODEL_SPECIFIC_MODEL_KEYS = [
  "drafter",
  "ple-io",
  "conversation-cache-dir",
  "conversation-cache-disk-mib",
  "media-cache",
  "vision-exe",
] as const;

export const MODEL_SPECIFIC_ENGINE_KEYS = [
  "expert-profile",
  "expert-profile-save",
] as const;

function normalizePathKey(raw: string): string {
  return raw.trim().replace(/\\/g, "/").toLowerCase();
}

function fileNameKey(raw: string): string {
  const norm = normalizePathKey(raw);
  const parts = norm.split("/");
  return parts[parts.length - 1] ?? norm;
}

/** Devuelve las flags específicas del modelo anterior presentes en la config actual. */
export function getActiveModelSpecificFlags(
  config: BasaltConfigV2,
  modelIndex = 0,
): string[] {
  const found: string[] = [];
  const model = config.models[modelIndex];
  if (model) {
    for (const key of MODEL_SPECIFIC_MODEL_KEYS) {
      if (model[key] !== undefined && model[key] !== "") found.push(key);
    }
  }
  const engine = config.engine;
  if (engine) {
    for (const key of MODEL_SPECIFIC_ENGINE_KEYS) {
      if (engine[key] !== undefined && engine[key] !== "") found.push(`engine.${key}`);
    }
  }
  return found;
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

/** Devuelve una copia limpia de la config sin flags heredadas del modelo anterior. */
export function clearModelSpecificFlags(
  config: BasaltConfigV2,
  modelIndex = 0,
  newAlias?: string,
): BasaltConfigV2 {
  const models = config.models.map((entry, idx) => {
    if (idx !== modelIndex) return entry;
    const next = { ...entry };
    for (const key of MODEL_SPECIFIC_MODEL_KEYS) {
      delete next[key];
    }
    if (newAlias) next.alias = newAlias;
    return next;
  });

  let engine = config.engine;
  if (engine) {
    const nextEngine = { ...engine };
    for (const key of MODEL_SPECIFIC_ENGINE_KEYS) {
      delete nextEngine[key];
    }
    engine = Object.keys(nextEngine).length > 0 ? nextEngine : undefined;
  }

  const out: BasaltConfigV2 = { ...config, models };
  if (engine) out.engine = engine;
  else delete out.engine;
  return out;
}
