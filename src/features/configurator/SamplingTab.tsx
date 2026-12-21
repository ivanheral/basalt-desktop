import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  NumberField,
  SectionTitle,
  SelectField,
  SwitchField,
  TextField,
} from "./FormHelpers";

export function SamplingTab() {
  const engine = useBasaltStore((s) => s.config.engine ?? {});
  const server = useBasaltStore((s) => s.config.server ?? {});
  const setEngineField = useBasaltStore((s) => s.setEngineField);
  const setServerField = useBasaltStore((s) => s.setServerField);

  return (
    <div className="space-y-5">
      <SectionTitle
        title="Razonamiento y control de thinking"
        description="Valores por defecto para peticiones que no especifiquen esfuerzo o presupuesto propio."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <SelectField
          id="eng-reasoning-effort"
          label="Esfuerzo (`reasoning-effort`)"
          value={engine["reasoning-effort"]}
          options={[
            { value: "none", label: "none" },
            { value: "low", label: "low" },
            { value: "medium", label: "medium" },
            { value: "high", label: "high" },
            { value: "xhigh", label: "xhigh" },
            { value: "max", label: "max" },
          ]}
          onChange={(v) => setEngineField("reasoning-effort", v)}
        />
        <NumberField
          id="eng-reasoning-budget"
          label="Presupuesto thinking (`reasoning-budget-tokens`)"
          hint="0 = sin límite explícito."
          value={engine["reasoning-budget-tokens"]}
          min={0}
          placeholder="0"
          onChange={(v) => setEngineField("reasoning-budget-tokens", v)}
        />
        <SelectField
          id="eng-reasoning-wrap"
          label="Cierre al agotar budget (`reasoning-wrap-up`)"
          value={engine["reasoning-wrap-up"]}
          options={[
            { value: "model", label: "model (frase del modelo)" },
            { value: "bare", label: "bare (solo marcador)" },
          ]}
          onChange={(v) => setEngineField("reasoning-wrap-up", v)}
        />
        <NumberField
          id="eng-thinking-loop"
          label="Corte por bucle (`thinking-loop-tokens`)"
          hint="Detiene thinking tras N repeticiones seguidas (0 = off)."
          value={engine["thinking-loop-tokens"]}
          min={0}
          placeholder="256"
          onChange={(v) => setEngineField("thinking-loop-tokens", v)}
        />
        <NumberField
          id="eng-thinking-codeblocks"
          label="Máx. bloques de código (`thinking-max-codeblocks`)"
          hint="0 = off (ej. 6 a 8)."
          value={engine["thinking-max-codeblocks"]}
          min={0}
          placeholder="0"
          onChange={(v) => setEngineField("thinking-max-codeblocks", v)}
        />
        <TextField
          id="eng-answer-room"
          label="Reserva respuesta (`answer-room`)"
          hint='"auto" o tokens reservados (0 = ninguno).'
          value={engine["answer-room"]}
          placeholder="auto"
          mono
          onChange={(v) => {
            if (v === undefined) return setEngineField("answer-room", undefined);
            setEngineField("answer-room", /^\d+$/.test(v) ? parseInt(v, 10) : v);
          }}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <SelectField
          id="eng-script-filter"
          label="Filtro de idioma/alfabeto (`script-filter`)"
          hint="Evita fugas CJK/Cirílico/etc. no presentes en el prompt."
          value={engine["script-filter"]}
          options={[
            { value: "off", label: "off" },
            { value: "auto", label: "auto (penalización adaptativa)" },
            { value: "ban-cjk", label: "ban-cjk (bloqueo estricto CJK/Hangul)" },
            { value: "ban-latin", label: "ban-latin" },
          ]}
          onChange={(v) => setEngineField("script-filter", v)}
        />
        <SwitchField
          id="srv-force-call"
          label="Forzar tool call al reabrir thinking"
          hint="`force-call-on-reopen` (cuando hay herramientas disponibles)."
          checked={server["force-call-on-reopen"] === true}
          onChange={(v) => setServerField("force-call-on-reopen", v)}
        />
      </div>

      <SectionTitle
        title="Muestreo por defecto"
        description="Se aplica cuando la petición API no incluye estos campos (vacío = valor del archivo .basalt)."
      />

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        <NumberField
          id="eng-temperature"
          label="Temperature"
          value={engine.temperature}
          min={0}
          step={0.05}
          integer={false}
          placeholder="modelo"
          onChange={(v) => setEngineField("temperature", v)}
        />
        <NumberField
          id="srv-thinking-temp"
          label="Thinking temp"
          hint="`thinking-temperature` (server)."
          value={server["thinking-temperature"]}
          min={0}
          step={0.05}
          integer={false}
          placeholder="modelo"
          onChange={(v) => setServerField("thinking-temperature", v)}
        />
        <NumberField
          id="eng-top-p"
          label="Top-P (`top-p`)"
          value={engine["top-p"]}
          min={0}
          max={1}
          step={0.01}
          integer={false}
          placeholder="modelo"
          onChange={(v) => setEngineField("top-p", v)}
        />
        <NumberField
          id="eng-top-k"
          label="Top-K (`top-k`)"
          value={engine["top-k"]}
          min={0}
          placeholder="modelo"
          onChange={(v) => setEngineField("top-k", v)}
        />
        <NumberField
          id="eng-min-p"
          label="Min-P (`min-p`)"
          value={engine["min-p"]}
          min={0}
          max={1}
          step={0.01}
          integer={false}
          placeholder="modelo"
          onChange={(v) => setEngineField("min-p", v)}
        />
        <NumberField
          id="eng-presence-penalty"
          label="Presence penalty"
          value={engine["presence-penalty"]}
          step={0.05}
          integer={false}
          placeholder="0"
          onChange={(v) => setEngineField("presence-penalty", v)}
        />
        <NumberField
          id="eng-frequency-penalty"
          label="Frequency penalty"
          value={engine["frequency-penalty"]}
          step={0.05}
          integer={false}
          placeholder="0"
          onChange={(v) => setEngineField("frequency-penalty", v)}
        />
        <NumberField
          id="eng-repetition-penalty"
          label="Repetition penalty"
          value={engine["repetition-penalty"]}
          step={0.05}
          integer={false}
          placeholder="1"
          onChange={(v) => setEngineField("repetition-penalty", v)}
        />
        <NumberField
          id="eng-penalty-last-n"
          label="Penalty last N"
          value={engine["penalty-last-n"]}
          min={0}
          placeholder="64"
          onChange={(v) => setEngineField("penalty-last-n", v)}
        />
        <NumberField
          id="eng-seed"
          label="Seed (`seed`)"
          value={engine.seed}
          placeholder="aleatoria"
          onChange={(v) => setEngineField("seed", v)}
        />
      </div>

      <SectionTitle
        title="Samplers opcionales (requieren more-samplers: on)"
        description="Se guardan en la sección `server` de basalt_config.json."
      />

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-5">
        {(
          [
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
          ] as const
        ).map(([key, label]) => (
          <NumberField
            key={key}
            id={`srv-${key}`}
            label={label}
            value={server[key]}
            step={0.05}
            integer={false}
            placeholder="off"
            onChange={(v) => setServerField(key, v)}
          />
        ))}
      </div>
    </div>
  );
}
