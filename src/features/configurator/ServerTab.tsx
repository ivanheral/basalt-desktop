import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  NumberField,
  SectionTitle,
  SelectField,
  SwitchField,
  TextField,
} from "./FormHelpers";

function toStringArray(value: unknown): string[] | undefined {
  if (!value) return undefined;
  const parts = String(value)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

export function ServerTab() {
  const server = useBasaltStore((s) => s.config.server ?? {});
  const engine = useBasaltStore((s) => s.config.engine ?? {});
  const setServerField = useBasaltStore((s) => s.setServerField);
  const setEngineField = useBasaltStore((s) => s.setEngineField);

  return (
    <div className="space-y-5">
      <SectionTitle
        title="Red y listener principal"
        description="Nunca expongas 0.0.0.0 sin pasar --api-key en los argumentos CLI adicionales."
      />

      <div className="grid gap-4 md:grid-cols-4">
        <TextField
          id="srv-host"
          label="Host (`host`)"
          value={server.host}
          placeholder="127.0.0.1"
          mono
          onChange={(v) => setServerField("host", v)}
        />
        <NumberField
          id="srv-port"
          label="Puerto (`port`)"
          value={server.port}
          min={1}
          max={65535}
          placeholder="8080"
          onChange={(v) => setServerField("port", v)}
        />
        <TextField
          id="srv-web-host"
          label="Web host (`web-host`)"
          hint="Opcional; requiere web-port."
          value={server["web-host"]}
          placeholder="127.0.0.1"
          mono
          onChange={(v) => setServerField("web-host", v)}
        />
        <NumberField
          id="srv-web-port"
          label="Web port (`web-port`)"
          hint="Separa la UI web de la API."
          value={server["web-port"]}
          min={1}
          max={65535}
          placeholder="off"
          onChange={(v) => setServerField("web-port", v)}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <SelectField
          id="srv-health-loading"
          label="HTTP /health al cargar (`health-loading`)"
          hint="503 es útil para proxies inversos."
          value={server["health-loading"]}
          options={[
            { value: "200", label: "200 (con loaded: false)" },
            { value: "503", label: "503 (Service Unavailable)" },
          ]}
          onChange={(v) => setServerField("health-loading", v)}
        />
        <NumberField
          id="srv-max-loaded"
          label="Modelos simultáneos (`max-loaded-models`)"
          value={server["max-loaded-models"]}
          min={1}
          placeholder="1"
          onChange={(v) => setServerField("max-loaded-models", v)}
        />
        <NumberField
          id="srv-max-payload"
          label="Tamaño máx. body MiB (`max-payload-mib`)"
          value={server["max-payload-mib"]}
          min={1}
          placeholder="256"
          onChange={(v) => setServerField("max-payload-mib", v)}
        />
        <NumberField
          id="srv-max-queue"
          label="Cola máxima (`max-queue`)"
          hint="Peticiones en espera antes de 429."
          value={server["max-queue"]}
          min={0}
          placeholder="off"
          onChange={(v) => setServerField("max-queue", v)}
        />
        <NumberField
          id="srv-queue-timeout"
          label="Timeout cola (s) (`queue-timeout`)"
          hint="Segundos antes de 503."
          value={server["queue-timeout"]}
          min={0}
          integer={false}
          placeholder="off"
          onChange={(v) => setServerField("queue-timeout", v)}
        />
        <NumberField
          id="eng-stall-seconds"
          label="Timeout stall (s) (`stall-seconds`)"
          hint="Sube este valor si lee expertos desde SSD (0 = nunca)."
          value={engine["stall-seconds"]}
          min={0}
          placeholder="60"
          onChange={(v) => setEngineField("stall-seconds", v)}
        />
      </div>

      <SectionTitle
        title="API compatible OpenAI / Anthropic y CORS"
        description="Separa múltiples valores con comas."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          id="srv-cors"
          label="CORS origins (`cors-origin`)"
          hint="Ej. http://localhost:3000, *"
          value={server["cors-origin"]}
          placeholder="ninguno"
          mono
          onChange={(v) => setServerField("cors-origin", toStringArray(v))}
        />
        <TextField
          id="srv-allowed-host"
          label="Allowed hosts (`allowed-host`)"
          hint='Ej. basalt.local o "*"'
          value={server["allowed-host"]}
          placeholder="solo localhost"
          mono
          onChange={(v) => setServerField("allowed-host", toStringArray(v))}
        />
        <TextField
          id="srv-session-headers"
          label="Cabeceras de sesión (`session-headers`)"
          hint="Se leen antes que x-opencode-session-id."
          value={server["session-headers"]}
          placeholder="x-my-session-id"
          mono
          onChange={(v) => setServerField("session-headers", v)}
        />
        <TextField
          id="srv-totals-file"
          label="Archivo de totales (`totals-file`)"
          hint='Ruta JSON o "none" / "off".'
          value={server["totals-file"]}
          placeholder="<config>.totals.json"
          mono
          onChange={(v) => setServerField("totals-file", v)}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <SelectField
          id="srv-more-samplers"
          label="Samplers extendidos (`more-samplers`)"
          value={server["more-samplers"]}
          options={[
            { value: "off", label: "off" },
            { value: "on", label: "on (tfs, typical, xtc, dynatemp…)" },
          ]}
          onChange={(v) => setServerField("more-samplers", v)}
        />
        <SelectField
          id="srv-gbnf"
          label="Gramáticas GBNF libres (`gbnf-grammar`)"
          value={server["gbnf-grammar"]}
          options={[
            { value: "off", label: "off" },
            { value: "on", label: "on" },
          ]}
          onChange={(v) => setServerField("gbnf-grammar", v)}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <SwitchField
          id="srv-open"
          label="Abrir navegador (`open`)"
          hint="Abre la web integrada al estar listo."
          checked={server.open === true}
          onChange={(v) => setServerField("open", v)}
        />
        <SwitchField
          id="srv-lazy"
          label="Carga diferida (`lazy`)"
          hint="Carga pesos en la primera petición."
          checked={server.lazy === true}
          onChange={(v) => setServerField("lazy", v)}
        />
        <SwitchField
          id="srv-debug"
          label="Modo debug (`debug`)"
          hint="Logs por petición y texto raw."
          checked={server.debug === true}
          onChange={(v) => setServerField("debug", v)}
        />
        <SwitchField
          id="srv-request-lines"
          label="Resumen por petición (`request-lines`)"
          hint="Echo en stdout por cada turno."
          checked={server["request-lines"] === true}
          onChange={(v) => setServerField("request-lines", v)}
        />
      </div>
    </div>
  );
}
