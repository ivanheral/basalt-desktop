import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/useI18n";
import { splitCliArgs } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { InfoTooltip, SectionTitle } from "./FormHelpers";
import { PARAM_TOOLTIPS } from "./paramTooltips";

type JsonScope = "engine" | "server" | "model" | "root";
type ValueType = "string" | "number" | "boolean" | "json";

const QUICK_CLI_FLAGS = [
  '--api-key "CAMBIA_ESTA_CLAVE"',
  "--api-key-file api.key",
  "--debug",
  "--stats",
  "--reproducible",
  "--decode-timing",
  "--trace-ring",
];

function parseTypedValue(
  raw: string,
  type: ValueType,
  errors: { num: string; bool: string; json: string },
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (type === "string") return { ok: true, value: raw };
  if (type === "number") {
    const num = Number(raw);
    if (!Number.isFinite(num)) return { ok: false, error: errors.num };
    return { ok: true, value: num };
  }
  if (type === "boolean") {
    const lower = raw.trim().toLowerCase();
    if (lower === "true" || lower === "1") return { ok: true, value: true };
    if (lower === "false" || lower === "0") return { ok: true, value: false };
    return { ok: false, error: errors.bool };
  }
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, error: errors.json };
  }
}

export function AdvancedTab() {
  const { t } = useI18n();
  const c = t.configTabs;
  const config = useBasaltStore((s) => s.config);
  const selectedModelIndex = useBasaltStore((s) => s.selectedModelIndex);
  const setCustomField = useBasaltStore((s) => s.setCustomField);
  const removeCustomField = useBasaltStore((s) => s.removeCustomField);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const extraArgsError = useBasaltStore((s) => s.extraArgsError);
  const setExtraArgsRaw = useBasaltStore((s) => s.setExtraArgsRaw);
  const notify = useBasaltStore((s) => s.notify);

  const [scope, setScope] = useState<JsonScope>("engine");
  const [newKey, setNewKey] = useState("");
  const [newType, setNewType] = useState<ValueType>("string");
  const [newValue, setNewValue] = useState("");

  const safeIdx = Math.min(selectedModelIndex, Math.max(0, config.models.length - 1));

  const currentEntries = (() => {
    const obj: Record<string, unknown> =
      scope === "engine"
        ? (config.engine ?? {})
        : scope === "server"
          ? (config.server ?? {})
          : scope === "model"
            ? (config.models[safeIdx] ?? {})
            : Object.fromEntries(
                Object.entries(config).filter(
                  ([k]) => k !== "version" && k !== "models" && k !== "engine" && k !== "server",
                ),
              );
    return Object.entries(obj);
  })();

  const handleAddField = (e: React.FormEvent) => {
    e.preventDefault();
    const key = newKey.trim();
    if (!key) {
      notify("warn", c.advKeyRequired);
      return;
    }
    if (
      scope === "root" &&
      (key === "version" || key === "models" || key === "engine" || key === "server")
    ) {
      notify("error", `Reserved key: ${key}`);
      return;
    }
    const parsed = parseTypedValue(newValue, newType, {
      num: c.advInvalidNum,
      bool: c.advInvalidBool,
      json: c.advInvalidJson,
    });
    if (!parsed.ok) {
      notify("error", parsed.error);
      return;
    }
    if (scope === "model" && key === "model" && typeof parsed.value !== "string") {
      notify("error", c.advInvalidJson);
      return;
    }
    setCustomField(scope, key, parsed.value, safeIdx);
    setNewKey("");
    setNewValue("");
    notify("success", `${c.advAddedPrefix} '${key}' → ${scope === "model" ? `models[${safeIdx}]` : scope}`);
  };

  const appendCliFlag = (flag: string) => {
    const base = extraArgsRaw.trim();
    const head = flag.split(/\s+/)[0];
    const existing = splitCliArgs(base).args;
    if (existing.some((tok) => tok === head || tok.startsWith(`${head}=`))) {
      return;
    }
    setExtraArgsRaw(base ? `${base} ${flag}` : flag);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SectionTitle
          title={c.advCliTitle}
          description={c.advCliDesc}
        />

        <div className="space-y-2">
          <div className="flex items-center gap-1">
            <Label htmlFor="extra-cli-args">{c.advExtraFlags}</Label>
            <InfoTooltip text={PARAM_TOOLTIPS["extra-cli-args"]} label={c.advExtraFlags} />
          </div>
          <Textarea
            id="extra-cli-args"
            aria-label={c.advExtraFlags}
            rows={3}
            className="font-mono text-xs"
            placeholder='--api-key "mi-clave" --nuevo-flag valor --debug'
            value={extraArgsRaw}
            onChange={(e) => setExtraArgsRaw(e.target.value)}
          />
          {extraArgsError && (
            <p className="text-xs text-destructive">{extraArgsError}</p>
          )}
          <div className="flex flex-wrap gap-1">
            {QUICK_CLI_FLAGS.map((flag) => (
              <button
                key={flag}
                type="button"
                onClick={() => appendCliFlag(flag)}
                className="cursor-pointer rounded bg-secondary/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                + {flag}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title={c.advCustomTitle}
          description={c.advCustomDesc}
        />

        <form onSubmit={handleAddField} className="grid gap-3 md:grid-cols-12">
          <div className="space-y-1.5 md:col-span-2">
            <div className="flex items-center gap-1">
              <Label htmlFor="custom-scope">{c.advScope}</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-scope"]} label={c.advScope} />
            </div>
            <Select
              id="custom-scope"
              className="text-xs"
              value={scope}
              onChange={(e) => setScope(e.target.value as JsonScope)}
            >
              <option value="engine">engine</option>
              <option value="server">server</option>
              <option value="model">models[{safeIdx}]</option>
              <option value="root">{c.advRoot}</option>
            </Select>
          </div>

          <div className="space-y-1.5 md:col-span-3">
            <div className="flex items-center gap-1">
              <Label htmlFor="custom-key">{c.advKey}</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-key"]} label={c.advKey} />
            </div>
            <Input
              id="custom-key"
              className="font-mono text-xs"
              placeholder="route-tail-skip"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <div className="flex items-center gap-1">
              <Label htmlFor="custom-type">{c.advType}</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-type"]} label={c.advType} />
            </div>
            <Select
              id="custom-type"
              className="text-xs"
              value={newType}
              onChange={(e) => setNewType(e.target.value as ValueType)}
            >
              <option value="string">string</option>
              <option value="number">number</option>
              <option value="boolean">boolean</option>
              <option value="json">json</option>
            </Select>
          </div>

          <div className="space-y-1.5 md:col-span-3">
            <div className="flex items-center gap-1">
              <Label htmlFor="custom-value">{c.advValue}</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-value"]} label={c.advValue} />
            </div>
            <Input
              id="custom-value"
              className="font-mono text-xs"
              placeholder={newType === "boolean" ? "true" : newType === "json" ? '["a","b"]' : "value"}
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
            />
          </div>

          <div className="flex items-end md:col-span-2">
            <Button type="submit" variant="secondary" className="w-full" size="sm">
              <Plus className="h-3.5 w-3.5" />
              {c.advAdd}
            </Button>
          </div>
        </form>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-mono">
              {scope === "model" ? `models[${safeIdx}]` : scope}
            </span>
            <span className="font-mono tabular-nums">{currentEntries.length}</span>
          </div>
          {currentEntries.length === 0 ? (
            <p className="border-t border-border/50 py-5 text-center text-xs text-muted-foreground">
              {c.advEmpty}
            </p>
          ) : (
            <div className="max-h-56 divide-y divide-border/40 overflow-auto border-t border-border/50">
              {currentEntries.map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-3 py-1.5 font-mono text-xs transition-colors hover:bg-secondary/25 px-1"
                >
                  <div className="min-w-0 flex-1 truncate">
                    <span className="text-foreground">{k}</span>
                    <span className="text-muted-foreground/50"> : </span>
                    <span className="text-brand-light">{JSON.stringify(v)}</span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
                    title={`${c.advDeletePrefix} ${k}`}
                    aria-label={`${c.advDeletePrefix} ${k}`}
                    disabled={scope === "model" && k === "model"}
                    onClick={() => removeCustomField(scope, k, safeIdx)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
