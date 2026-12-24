import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  NumberField,
  SectionTitle,
  SelectField,
  SwitchField,
  TextField,
} from "./FormHelpers";

interface SamplingFieldDef {
  scope: "engine" | "server";
  key: string;
  label: string;
  placeholder: string;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
}

const DEFAULT_SAMPLING_FIELDS: SamplingFieldDef[] = [
  { scope: "engine", key: "temperature", label: "Temperature", placeholder: "modelo", min: 0, step: 0.05, integer: false },
  { scope: "server", key: "thinking-temperature", label: "Thinking temp", placeholder: "modelo", min: 0, step: 0.05, integer: false },
  { scope: "engine", key: "top-p", label: "Top-P", placeholder: "modelo", min: 0, max: 1, step: 0.01, integer: false },
  { scope: "engine", key: "top-k", label: "Top-K", placeholder: "modelo", min: 0 },
  { scope: "engine", key: "min-p", label: "Min-P", placeholder: "modelo", min: 0, max: 1, step: 0.01, integer: false },
  { scope: "engine", key: "presence-penalty", label: "Presence", placeholder: "0", step: 0.05, integer: false },
  { scope: "engine", key: "frequency-penalty", label: "Frequency", placeholder: "0", step: 0.05, integer: false },
  { scope: "engine", key: "repetition-penalty", label: "Repetition", placeholder: "1", step: 0.05, integer: false },
  { scope: "engine", key: "penalty-last-n", label: "Penalty last N", placeholder: "64", min: 0 },
  { scope: "engine", key: "seed", label: "Seed", placeholder: "aleatoria" },
];

const OPTIONAL_SAMPLERS: Array<readonly [string, string]> = [
  ["tfs", "TFS"],
  ["typical", "Typical"],
  ["top-a", "Top-A"],
  ["xtc-threshold", "XTC threshold"],
  ["xtc-probability", "XTC prob."],
  ["dynatemp-min", "Dynatemp min"],
  ["dynatemp-max", "Dynatemp max"],
  ["dynatemp-exponent", "Dynatemp exp."],
  ["smoothing-factor", "Smoothing factor"],
  ["smoothing-curve", "Smoothing curve"],
];

export function SamplingTab() {
  const engine = useBasaltStore((s) => s.config.engine ?? {});
  const server = useBasaltStore((s) => s.config.server ?? {});
  const setEngineField = useBasaltStore((s) => s.setEngineField);
  const setServerField = useBasaltStore((s) => s.setServerField);

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <SectionTitle
          title="Razonamiento y thinking"
          description="Valores por defecto cuando la petición no especifica esfuerzo ni presupuesto."
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <SelectField
            id="eng-reasoning-effort"
            label="Esfuerzo"
            keyName="reasoning-effort"
            value={engine["reasoning-effort"]}
            options={["none", "low", "medium", "high", "xhigh", "max"].map((v) => ({ value: v, label: v }))}
            onChange={(v) => setEngineField("reasoning-effort", v)}
          />
          <NumberField
            id="eng-reasoning-budget"
            label="Presupuesto"
            keyName="reasoning-budget-tokens"
            hint="0 = sin límite explícito."
            value={engine["reasoning-budget-tokens"]}
            min={0}
            placeholder="0"
            onChange={(v) => setEngineField("reasoning-budget-tokens", v)}
          />
          <SelectField
            id="eng-reasoning-wrap"
            label="Cierre al agotar"
            keyName="reasoning-wrap-up"
            value={engine["reasoning-wrap-up"]}
            options={[
              { value: "model", label: "model (frase del modelo)" },
              { value: "bare", label: "bare (solo marcador)" },
            ]}
            onChange={(v) => setEngineField("reasoning-wrap-up", v)}
          />
          <NumberField
            id="eng-thinking-loop"
            label="Corte por bucle"
            keyName="thinking-loop-tokens"
            hint="Detiene tras N repeticiones (0 = off)."
            value={engine["thinking-loop-tokens"]}
            min={0}
            placeholder="256"
            onChange={(v) => setEngineField("thinking-loop-tokens", v)}
          />
          <NumberField
            id="eng-thinking-codeblocks"
            label="Máx. bloques código"
            keyName="thinking-max-codeblocks"
            hint="0 = off (ej. 6 a 8)."
            value={engine["thinking-max-codeblocks"]}
            min={0}
            placeholder="0"
            onChange={(v) => setEngineField("thinking-max-codeblocks", v)}
          />
          <TextField
            id="eng-answer-room"
            label="Reserva respuesta"
            keyName="answer-room"
            hint='"auto" o tokens reservados.'
            value={engine["answer-room"]}
            placeholder="auto"
            mono
            onChange={(v) => {
              if (v === undefined) return setEngineField("answer-room", undefined);
              setEngineField("answer-room", /^\d+$/.test(v) ? parseInt(v, 10) : v);
            }}
          />
        </div>

        <div className="grid gap-x-5 gap-y-3 md:grid-cols-2 md:items-center">
          <SelectField
            id="eng-script-filter"
            label="Filtro de alfabeto"
            keyName="script-filter"
            hint="Evita fugas CJK/Cirílico no presentes en el prompt."
            value={engine["script-filter"]}
            options={[
              { value: "off", label: "off" },
              { value: "auto", label: "auto (penalización adaptativa)" },
              { value: "ban-cjk", label: "ban-cjk (bloqueo estricto)" },
              { value: "ban-latin", label: "ban-latin" },
            ]}
            onChange={(v) => setEngineField("script-filter", v)}
          />
          <SwitchField
            id="srv-force-call"
            label="Forzar tool call al reabrir"
            keyName="force-call-on-reopen"
            hint="Cuando hay herramientas disponibles."
            checked={server["force-call-on-reopen"] === true}
            onChange={(v) => setServerField("force-call-on-reopen", v)}
          />
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title="Muestreo por defecto"
          description="Se aplica si la petición no incluye estos campos (vacío = valor del .basalt)."
        />

        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 md:grid-cols-4">
          {DEFAULT_SAMPLING_FIELDS.map((f) => (
            <NumberField
              key={`${f.scope}-${f.key}`}
              id={`${f.scope === "engine" ? "eng" : "srv"}-${f.key}`}
              label={f.label}
              keyName={f.key}
              value={f.scope === "engine" ? engine[f.key] : server[f.key]}
              min={f.min}
              max={f.max}
              step={f.step}
              integer={f.integer}
              placeholder={f.placeholder}
              onChange={(v) =>
                f.scope === "engine" ? setEngineField(f.key, v) : setServerField(f.key, v)
              }
            />
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title="Samplers opcionales"
          description="Requieren more-samplers: on. Se guardan en server."
        />

        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2 md:grid-cols-5">
          {OPTIONAL_SAMPLERS.map(([key, label]) => (
            <NumberField
              key={key}
              id={`srv-${key}`}
              label={label}
              keyName={key}
              value={server[key]}
              step={0.05}
              integer={false}
              placeholder="off"
              onChange={(v) => setServerField(key, v)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
