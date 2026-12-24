import { useI18n } from "@/i18n/useI18n";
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
  { scope: "engine", key: "temperature", label: "Temperature", placeholder: "auto", min: 0, step: 0.05, integer: false },
  { scope: "server", key: "thinking-temperature", label: "Thinking temp", placeholder: "auto", min: 0, step: 0.05, integer: false },
  { scope: "engine", key: "top-p", label: "Top-P", placeholder: "auto", min: 0, max: 1, step: 0.01, integer: false },
  { scope: "engine", key: "top-k", label: "Top-K", placeholder: "auto", min: 0 },
  { scope: "engine", key: "min-p", label: "Min-P", placeholder: "auto", min: 0, max: 1, step: 0.01, integer: false },
  { scope: "engine", key: "presence-penalty", label: "Presence", placeholder: "0", step: 0.05, integer: false },
  { scope: "engine", key: "frequency-penalty", label: "Frequency", placeholder: "0", step: 0.05, integer: false },
  { scope: "engine", key: "repetition-penalty", label: "Repetition", placeholder: "1", step: 0.05, integer: false },
  { scope: "engine", key: "penalty-last-n", label: "Penalty last N", placeholder: "64", min: 0 },
  { scope: "engine", key: "seed", label: "Seed", placeholder: "random" },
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
  const { t } = useI18n();
  const c = t.configTabs;
  const engine = useBasaltStore((s) => s.config.engine ?? {});
  const server = useBasaltStore((s) => s.config.server ?? {});
  const setEngineField = useBasaltStore((s) => s.setEngineField);
  const setServerField = useBasaltStore((s) => s.setServerField);

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <SectionTitle
          title={c.sampReasonTitle}
          description={c.sampReasonDesc}
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <SelectField
            id="eng-reasoning-effort"
            label={c.sampEffort}
            keyName="reasoning-effort"
            value={engine["reasoning-effort"]}
            options={["none", "low", "medium", "high", "xhigh", "max"].map((v) => ({ value: v, label: v }))}
            onChange={(v) => setEngineField("reasoning-effort", v)}
          />
          <NumberField
            id="eng-reasoning-budget"
            label={c.sampBudget}
            keyName="reasoning-budget-tokens"
            hint={c.sampBudgetHint}
            value={engine["reasoning-budget-tokens"]}
            min={0}
            placeholder="0"
            onChange={(v) => setEngineField("reasoning-budget-tokens", v)}
          />
          <SelectField
            id="eng-reasoning-wrap"
            label={c.sampWrapUp}
            keyName="reasoning-wrap-up"
            value={engine["reasoning-wrap-up"]}
            options={[
              { value: "model", label: "model" },
              { value: "bare", label: "bare" },
            ]}
            onChange={(v) => setEngineField("reasoning-wrap-up", v)}
          />
          <NumberField
            id="eng-thinking-loop"
            label={c.sampLoop}
            keyName="thinking-loop-tokens"
            hint={c.sampLoopHint}
            value={engine["thinking-loop-tokens"]}
            min={0}
            placeholder="256"
            onChange={(v) => setEngineField("thinking-loop-tokens", v)}
          />
          <NumberField
            id="eng-thinking-codeblocks"
            label={c.sampCodeblocks}
            keyName="thinking-max-codeblocks"
            hint={c.sampCodeblocksHint}
            value={engine["thinking-max-codeblocks"]}
            min={0}
            placeholder="0"
            onChange={(v) => setEngineField("thinking-max-codeblocks", v)}
          />
          <TextField
            id="eng-answer-room"
            label={c.sampAnswerRoom}
            keyName="answer-room"
            hint={c.sampAnswerRoomHint}
            value={engine["answer-room"]}
            placeholder="auto"
            mono
            onChange={(v) => {
              if (v === undefined) return setEngineField("answer-room", undefined);
              const trimmed = v.trim();
              setEngineField("answer-room", /^\d+$/.test(trimmed) ? parseInt(trimmed, 10) : trimmed);
            }}
          />
        </div>

        <div className="grid gap-x-5 gap-y-3 md:grid-cols-2 md:items-center">
          <SelectField
            id="eng-script-filter"
            label={c.sampScriptFilter}
            keyName="script-filter"
            hint={c.sampScriptFilterHint}
            value={engine["script-filter"]}
            options={[
              { value: "off", label: "off" },
              { value: "auto", label: "auto" },
              { value: "ban-cjk", label: "ban-cjk" },
              { value: "ban-latin", label: "ban-latin" },
            ]}
            onChange={(v) => setEngineField("script-filter", v)}
          />
          <SwitchField
            id="srv-force-call"
            label={c.sampForceCall}
            keyName="force-call-on-reopen"
            hint={c.sampForceCallHint}
            checked={server["force-call-on-reopen"] === true}
            onChange={(v) => setServerField("force-call-on-reopen", v)}
          />
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title={c.sampDefaultTitle}
          description={c.sampDefaultDesc}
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
          title={c.sampOptionalTitle}
          description={c.sampOptionalDesc}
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
