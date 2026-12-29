import { describe, expect, it } from "vitest";
import { resolveActiveServer, resolveModelMaxContext } from "./status";
import type { BasaltConfigV2, HealthStatus, ServerSnapshot } from "@/types/config";

const baseSnapshot: ServerSnapshot = {
  status: "stopped",
  pid: null,
  host: "127.0.0.1",
  port: 8080,
  configPath: null,
  commandLine: null,
  loadPercent: null,
  message: null,
  exitCode: null,
  lastError: null,
  startedAtMs: null,
  model: null,
  maxContext: null,
  lazyReady: false,
};

const multiModelConfig: BasaltConfigV2 = {
  version: 2,
  models: [
    {
      model: "models/first.basalt",
      alias: "modelo-a",
      "max-context": 32768,
    },
    {
      model: "models/second.basalt",
      alias: "modelo-b",
      "max-context": 131072,
    },
  ],
};

describe("resolveActiveServer y resolveModelMaxContext", () => {
  it("resuelve max-context del modelo seleccionado y no solo models[0]", () => {
    expect(resolveModelMaxContext(multiModelConfig.models, "modelo-a")).toBe(32768);
    expect(resolveModelMaxContext(multiModelConfig.models, "modelo-b")).toBe(131072);
    expect(resolveModelMaxContext(multiModelConfig.models, "second.basalt")).toBe(131072);
    expect(resolveModelMaxContext(multiModelConfig.models, "inexistente")).toBe(32768);
  });

  it("prioriza health.maxContext cuando coincide el modelo activo", () => {
    const health: HealthStatus = {
      reachable: true,
      httpStatus: 200,
      status: "ready",
      service: "basalt",
      loaded: true,
      loading: false,
      percent: 100,
      progress: 1,
      message: null,
      model: "modelo-a",
      maxContext: 65536,
      images: false,
      apiKeyRequired: false,
      error: null,
    };

    const active = resolveActiveServer(multiModelConfig, baseSnapshot, health);
    expect(active.activeModel).toBe("modelo-a");
    expect(active.activeContext).toBe(65536);
    expect(active.activeContextSource).toBe("server");
  });

  it("usa el contexto del perfil cuando el usuario selecciona un modelo distinto al del servidor", () => {
    const health: HealthStatus = {
      reachable: true,
      httpStatus: 200,
      status: "ready",
      service: "basalt",
      loaded: true,
      loading: false,
      percent: 100,
      progress: 1,
      message: null,
      model: "modelo-a",
      maxContext: 32768,
      images: false,
      apiKeyRequired: false,
      error: null,
    };

    const active = resolveActiveServer(multiModelConfig, baseSnapshot, health, "modelo-b");
    expect(active.activeModel).toBe("modelo-b");
    expect(active.activeContext).toBe(131072);
    expect(active.activeContextSource).toBe("profile");
  });

  it("devuelve source 'none' cuando ni servidor ni perfil definen max-context", () => {
    const emptyCtxConfig: BasaltConfigV2 = {
      version: 2,
      models: [{ model: "models/no-ctx.basalt", alias: "sin-ctx" }],
    };

    const active = resolveActiveServer(emptyCtxConfig, baseSnapshot, null);
    expect(active.activeContext).toBeUndefined();
    expect(active.activeContextSource).toBe("none");
  });
});
