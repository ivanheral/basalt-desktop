import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  NumberField,
  SectionTitle,
  SelectField,
  SwitchField,
  TextField,
} from "./FormHelpers";

function formatListValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  return Array.isArray(value) ? value.join(", ") : String(value);
}

function toStringArray(value: string): string[] | undefined {
  const parts = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

export function ServerTab() {
  const { t } = useI18n();
  const c = t.configTabs;
  const server = useBasaltStore((s) => s.config.server ?? {});
  const engine = useBasaltStore((s) => s.config.engine ?? {});
  const setServerField = useBasaltStore((s) => s.setServerField);
  const setEngineField = useBasaltStore((s) => s.setEngineField);
  const [corsRaw, setCorsRaw] = useState(() => formatListValue(server["cors-origin"]));
  const [allowedHostRaw, setAllowedHostRaw] = useState(() =>
    formatListValue(server["allowed-host"]),
  );

  const corsJoined = formatListValue(server["cors-origin"]);
  const allowedHostJoined = formatListValue(server["allowed-host"]);
  useEffect(() => {
    setCorsRaw((prev) =>
      (toStringArray(prev)?.join(", ") ?? "") === corsJoined ? prev : corsJoined,
    );
  }, [corsJoined]);
  useEffect(() => {
    setAllowedHostRaw((prev) =>
      (toStringArray(prev)?.join(", ") ?? "") === allowedHostJoined ? prev : allowedHostJoined,
    );
  }, [allowedHostJoined]);

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <SectionTitle
          title={c.srvNetTitle}
          description={c.srvNetDesc}
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-4">
          <TextField
            id="srv-host"
            label={c.srvHost}
            keyName="host"
            value={server.host}
            placeholder="127.0.0.1"
            mono
            onChange={(v) => setServerField("host", v)}
          />
          <NumberField
            id="srv-port"
            label={c.srvPort}
            keyName="port"
            value={server.port}
            min={1}
            max={65535}
            placeholder="8080"
            onChange={(v) => setServerField("port", v)}
          />
          <TextField
            id="srv-web-host"
            label={c.srvWebHost}
            keyName="web-host"
            hint={c.srvWebHostHint}
            value={server["web-host"]}
            placeholder="127.0.0.1"
            mono
            onChange={(v) => setServerField("web-host", v)}
          />
          <NumberField
            id="srv-web-port"
            label={c.srvWebPort}
            keyName="web-port"
            hint={c.srvWebPortHint}
            value={server["web-port"]}
            min={1}
            max={65535}
            placeholder="off"
            onChange={(v) => setServerField("web-port", v)}
          />
        </div>

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <SelectField
            id="srv-health-loading"
            label={c.srvHealth}
            keyName="health-loading"
            hint={c.srvHealthHint}
            value={server["health-loading"]}
            options={[
              { value: "200", label: "200 (loaded: false)" },
              { value: "503", label: "503 (Service Unavailable)" },
            ]}
            onChange={(v) => setServerField("health-loading", v)}
          />
          <NumberField
            id="srv-max-loaded"
            label={c.srvMaxLoaded}
            keyName="max-loaded-models"
            value={server["max-loaded-models"]}
            min={1}
            placeholder="1"
            onChange={(v) => setServerField("max-loaded-models", v)}
          />
          <NumberField
            id="srv-max-payload"
            label={c.srvMaxPayload}
            keyName="max-payload-mib"
            value={server["max-payload-mib"]}
            min={1}
            placeholder="256"
            onChange={(v) => setServerField("max-payload-mib", v)}
          />
          <NumberField
            id="srv-max-queue"
            label={c.srvMaxQueue}
            keyName="max-queue"
            hint={c.srvMaxQueueHint}
            value={server["max-queue"]}
            min={0}
            placeholder="off"
            onChange={(v) => setServerField("max-queue", v)}
          />
          <NumberField
            id="srv-queue-timeout"
            label={c.srvQueueTimeout}
            keyName="queue-timeout"
            hint={c.srvQueueTimeoutHint}
            value={server["queue-timeout"]}
            min={0}
            integer={false}
            placeholder="off"
            onChange={(v) => setServerField("queue-timeout", v)}
          />
          <NumberField
            id="eng-stall-seconds"
            label={c.srvStall}
            keyName="stall-seconds"
            hint={c.srvStallHint}
            value={engine["stall-seconds"]}
            min={0}
            placeholder="60"
            onChange={(v) => setEngineField("stall-seconds", v)}
          />
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title={c.srvApiTitle}
          description={c.srvApiDesc}
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
          <TextField
            id="srv-cors"
            label={c.srvCors}
            keyName="cors-origin"
            hint="http://localhost:3000, *"
            value={corsRaw}
            placeholder="none"
            mono
            onChange={(v) => {
              const raw = v ?? "";
              setCorsRaw(raw);
              setServerField("cors-origin", toStringArray(raw));
            }}
          />
          <TextField
            id="srv-allowed-host"
            label={c.srvAllowedHost}
            keyName="allowed-host"
            hint='basalt.local, "*"'
            value={allowedHostRaw}
            placeholder="localhost"
            mono
            onChange={(v) => {
              const raw = v ?? "";
              setAllowedHostRaw(raw);
              setServerField("allowed-host", toStringArray(raw));
            }}
          />
          <TextField
            id="srv-session-headers"
            label={c.srvSessionHeaders}
            keyName="session-headers"
            hint="x-opencode-session-id"
            value={server["session-headers"]}
            placeholder="x-my-session-id"
            mono
            onChange={(v) => setServerField("session-headers", v)}
          />
          <TextField
            id="srv-totals-file"
            label={c.srvTotalsFile}
            keyName="totals-file"
            hint='JSON / "none" / "off"'
            value={server["totals-file"]}
            placeholder="<config>.totals.json"
            mono
            onChange={(v) => setServerField("totals-file", v)}
          />
          <SelectField
            id="srv-more-samplers"
            label={c.srvMoreSamplers}
            keyName="more-samplers"
            value={server["more-samplers"]}
            options={[
              { value: "off", label: "off" },
              { value: "on", label: "on (tfs, typical, xtc, dynatemp…)" },
            ]}
            onChange={(v) => setServerField("more-samplers", v)}
          />
          <SelectField
            id="srv-gbnf"
            label={c.srvGbnf}
            keyName="gbnf-grammar"
            value={server["gbnf-grammar"]}
            options={[
              { value: "off", label: "off" },
              { value: "on", label: "on" },
            ]}
            onChange={(v) => setServerField("gbnf-grammar", v)}
          />
        </div>

        <div className="grid gap-x-4 gap-y-0.5 border-t border-border/50 pt-2 md:grid-cols-2">
          <SwitchField
            id="srv-open"
            label={c.srvOpen}
            keyName="open"
            hint={c.srvOpenHint}
            checked={server.open === true}
            onChange={(v) => setServerField("open", v)}
          />
          <SwitchField
            id="srv-lazy"
            label={c.srvLazy}
            keyName="lazy"
            hint={c.srvLazyHint}
            checked={server.lazy === true}
            onChange={(v) => setServerField("lazy", v)}
          />
          <SwitchField
            id="srv-debug"
            label={c.srvDebug}
            keyName="debug"
            hint={c.srvDebugHint}
            checked={server.debug === true}
            onChange={(v) => setServerField("debug", v)}
          />
          <SwitchField
            id="srv-request-lines"
            label={c.srvReqLines}
            keyName="request-lines"
            hint={c.srvReqLinesHint}
            checked={server["request-lines"] === true}
            onChange={(v) => setServerField("request-lines", v)}
          />
        </div>
      </div>
    </div>
  );
}
