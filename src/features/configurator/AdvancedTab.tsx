import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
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

function parseTypedValue(raw: string, type: ValueType): { ok: true; value: unknown } | { ok: false; error: string } {
  if (type === "string") return { ok: true, value: raw };
  if (type === "number") {
    const num = Number(raw);
    if (!Number.isFinite(num)) return { ok: false, error: "Número inválido." };
    return { ok: true, value: num };
  }
  if (type === "boolean") {
    const lower = raw.trim().toLowerCase();
    if (lower === "true" || lower === "1") return { ok: true, value: true };
    if (lower === "false" || lower === "0") return { ok: true, value: false };
    return { ok: false, error: 'Usa "true" o "false".' };
  }
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false, error: "Valor JSON inválido." };
  }
}

export function AdvancedTab() {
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
      notify("warn", "Introduce un nombre de clave JSON.");
      return;
    }
    const parsed = parseTypedValue(newValue, newType);
    if (!parsed.ok) {
      notify("error", parsed.error);
      return;
    }
    setCustomField(scope, key, parsed.value, safeIdx);
    setNewKey("");
    setNewValue("");
    notify("success", `Añadido '${key}' en ${scope === "model" ? `models[${safeIdx}]` : scope}.`);
  };

  const appendCliFlag = (flag: string) => {
    const base = extraArgsRaw.trim();
    setExtraArgsRaw(base ? `${base} ${flag}` : flag);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SectionTitle
          title="Argumentos CLI adicionales"
          description="Cualquier flag nuevo de basalt serve o exclusivos de CLI como --api-key."
        />

        <div className="space-y-2">
          <div className="flex items-center gap-1">
            <Label htmlFor="extra-cli-args">Flags extra</Label>
            <InfoTooltip text={PARAM_TOOLTIPS["extra-cli-args"]} label="Flags extra" />
          </div>
          <Textarea
            id="extra-cli-args"
            aria-label="Flags extra"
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
          title="Campos JSON arbitrarios"
          description="Añade o elimina claves en engine, server, el modelo activo o la raíz."
        />

        <form onSubmit={handleAddField} className="grid gap-3 md:grid-cols-12">
          <div className="space-y-1.5 md:col-span-2">
            <div className="flex items-center gap-1">
              <Label htmlFor="custom-scope">Sección</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-scope"]} label="Sección" />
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
              <option value="root">raíz</option>
            </Select>
          </div>

          <div className="space-y-1.5 md:col-span-3">
            <div className="flex items-center gap-1">
              <Label htmlFor="custom-key">Clave</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-key"]} label="Clave" />
            </div>
            <Input
              id="custom-key"
              className="font-mono text-xs"
              placeholder="ej. route-tail-skip"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <div className="flex items-center gap-1">
              <Label htmlFor="custom-type">Tipo</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-type"]} label="Tipo" />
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
              <Label htmlFor="custom-value">Valor</Label>
              <InfoTooltip text={PARAM_TOOLTIPS["custom-value"]} label="Valor" />
            </div>
            <Input
              id="custom-value"
              className="font-mono text-xs"
              placeholder={newType === "boolean" ? "true" : newType === "json" ? '["a","b"]' : "valor"}
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
            />
          </div>

          <div className="flex items-end md:col-span-2">
            <Button type="submit" variant="secondary" className="w-full" size="sm">
              <Plus className="h-3.5 w-3.5" />
              Añadir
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
              Sin claves en esta sección.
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
                    title={`Eliminar ${k}`}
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
