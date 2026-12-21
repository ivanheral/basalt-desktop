import { describe, expect, it } from "vitest";
import {
  buildCliCommandPreview,
  DEFAULT_BASALT_CONFIG,
  extractServerEndpoint,
  splitCliArgs,
  stripJsonLineComments,
  validateBasaltConfig,
} from "./basaltConfig";

describe("basaltConfig schema & helpers", () => {
  it("acepta DEFAULT_BASALT_CONFIG y conserva claves custom (passthrough)", () => {
    const custom = {
      ...DEFAULT_BASALT_CONFIG,
      engine: {
        ...DEFAULT_BASALT_CONFIG.engine,
        "futuro-parametro": 42,
      },
      "clave-raiz-custom": "ok",
    };
    const res = validateBasaltConfig(custom);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.engine?.["futuro-parametro"]).toBe(42);
      expect(res.data["clave-raiz-custom"]).toBe("ok");
    }
  });

  it("rechaza api-key y api-key-file dentro de server", () => {
    const res = validateBasaltConfig({
      ...DEFAULT_BASALT_CONFIG,
      server: { host: "0.0.0.0", port: 8080, "api-key": "secret" },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.some((i) => i.path === "server.api-key")).toBe(true);
    }
  });

  it("exige gpu-mode con múltiples GPUs y lo rechaza con una sola", () => {
    const multiMissing = validateBasaltConfig({
      version: 2,
      models: [{ model: "models/a.basalt", gpu: "0,1" }],
    });
    expect(multiMissing.ok).toBe(false);

    const singleWithMode = validateBasaltConfig({
      version: 2,
      models: [{ model: "models/a.basalt", gpu: "0", "gpu-mode": "peer" }],
    });
    expect(singleWithMode.ok).toBe(false);

    const multiValid = validateBasaltConfig({
      version: 2,
      models: [{ model: "models/a.basalt", gpu: "0,1", "gpu-mode": "peer" }],
    });
    expect(multiValid.ok).toBe(true);
  });

  it("elimina comentarios // sin romper URLs entre comillas", () => {
    const raw = `{\n  // comentario\n  "url": "http://127.0.0.1:8080",\n  "version": 2\n}`;
    const parsed = JSON.parse(stripJsonLineComments(raw));
    expect(parsed.url).toBe("http://127.0.0.1:8080");
    expect(parsed.version).toBe(2);
  });

  it("tokeniza flags CLI y construye vista previa exacta", () => {
    const split = splitCliArgs('--api-key "clave con espacio" --debug');
    expect(split.error).toBeNull();
    expect(split.args).toEqual(["--api-key", "clave con espacio", "--debug"]);

    expect(splitCliArgs('--api-key "sin cerrar').error).toBeTruthy();

    const preview = buildCliCommandPreview({
      executable: "C:\\basalt\\basalt.exe",
      configPath: "C:\\cfg\\basalt_config.json",
      pythonPath: "C:\\basalt\\.venv\\Scripts\\python.exe",
      extraArgsRaw: "--debug --stats",
    });
    expect(preview.error).toBeNull();
    expect(preview.commandLine).toContain("serve --config");
    expect(preview.commandLine).toContain("--python");
    expect(preview.commandLine).toContain("--debug --stats");
  });

  it("calcula endpoints efectivos para 0.0.0.0 y web-port separado", () => {
    const ep = extractServerEndpoint({
      version: 2,
      models: [{ model: "a.basalt" }],
      server: { host: "0.0.0.0", port: 8080, "web-port": 8081 },
    });
    expect(ep.apiBaseUrl).toBe("http://127.0.0.1:8080/v1");
    expect(ep.dashboardUrl).toBe("http://127.0.0.1:8081/");
    expect(ep.docsUrl).toBe("http://127.0.0.1:8080/docs");
  });
});
