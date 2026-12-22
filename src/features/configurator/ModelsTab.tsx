import { useState } from "react";
import { AlertTriangle, Copy, FolderOpen, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/useI18n";
import {
  clearModelSpecificFlags,
  findMatchingProfileForModel,
  getActiveModelSpecificFlags,
} from "@/lib/modelSwitch";
import { modelAliasFromPath } from "@/lib/status";
import { pickFile } from "@/lib/tauri";
import { countGpus, formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  NumberField,
  SectionTitle,
  SelectField,
  SwitchField,
  TextField,
} from "./FormHelpers";

const CONTEXT_PRESETS = [
  { label: "8K", value: 8192 },
  { label: "32K", value: 32768 },
  { label: "64K", value: 65536 },
  { label: "128K", value: 131072 },
  { label: "256K", value: 262144 },
  { label: "512K", value: 524288 },
  { label: "1M", value: 1048576 },
];

export function ModelsTab() {
  const { t } = useI18n();
  const config = useBasaltStore((s) => s.config);
  const modelsConfig = config.models;
  const detectedModels = useBasaltStore((s) => s.models);
  const profiles = useBasaltStore((s) => s.profiles);
  const applyProfile = useBasaltStore((s) => s.applyProfile);
  const updateConfig = useBasaltStore((s) => s.updateConfig);
  const selectedIdx = useBasaltStore((s) => s.selectedModelIndex);
  const setSelectedIdx = useBasaltStore((s) => s.setSelectedModelIndex);
  const addModel = useBasaltStore((s) => s.addModel);
  const duplicateModel = useBasaltStore((s) => s.duplicateModel);
  const removeModel = useBasaltStore((s) => s.removeModel);
  const setModelField = useBasaltStore((s) => s.setModelField);
  const [switchedFrom, setSwitchedFrom] = useState<string | null>(null);

  const safeIdx = Math.min(selectedIdx, Math.max(0, modelsConfig.length - 1));
  const current = modelsConfig[safeIdx];
  if (!current) return null;

  const gpuCount = countGpus(current.gpu);
  const staleFlags = switchedFrom ? getActiveModelSpecificFlags(config, safeIdx) : [];
  const matchingProfile = switchedFrom
    ? findMatchingProfileForModel(profiles, current.model)
    : null;
  const showSwitchBanner = Boolean(
    switchedFrom && (staleFlags.length > 0 || matchingProfile),
  );

  const applyModelSelection = (nextPath: string) => {
    if (nextPath && nextPath !== current.model) {
      setSwitchedFrom(current.model);
    }
    setModelField(safeIdx, "model", nextPath);
  };

  const handleBrowseModel = async () => {
    const picked = await pickFile({
      title: "Seleccionar modelo .basalt",
      filters: [{ name: "Modelo Basalt", extensions: ["basalt"] }],
    });
    if (picked) {
      applyModelSelection(picked);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {modelsConfig.map((entry, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                idx === safeIdx
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:bg-secondary/40 hover:text-foreground"
              }`}
            >
              {entry.alias || entry.model.split(/[\\/]/).pop() || `Modelo ${idx + 1}`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => addModel()}>
            <Plus className="h-3.5 w-3.5" />
            {t.extra.modelsAdd}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7.5 w-7.5 p-0"
            title="Duplicar modelo actual"
            onClick={() => duplicateModel(safeIdx)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={modelsConfig.length <= 1}
            className="h-7.5 w-7.5 p-0 text-muted-foreground hover:text-destructive"
            title="Eliminar modelo actual"
            onClick={() => removeModel(safeIdx)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title={t.extra.modelsIdTitle}
          description={t.extra.modelsIdDesc}
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
          <div className="space-y-1.5 md:col-span-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="model-path">{t.extra.modelsFile}</Label>
              <span className="font-mono text-[10px] text-muted-foreground/55">model *</span>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              {detectedModels.length > 0 && (
                <Select
                  aria-label={t.extra.modelsChooseDetected}
                  className="font-mono text-xs sm:w-64"
                  value={detectedModels.some((m) => m.path === current.model) ? current.model : ""}
                  onChange={(e) => {
                    if (e.target.value) applyModelSelection(e.target.value);
                  }}
                >
                  <option value="">{t.extra.modelsChooseDetected}</option>
                  {detectedModels.map((m) => (
                    <option key={m.path} value={m.path}>
                      {m.fileName} ({formatBytes(m.sizeBytes)})
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex flex-1 gap-1.5">
                <Input
                  id="model-path"
                  className="font-mono text-xs"
                  placeholder="models/Qwen4-35B-A3B-NVFP4.basalt"
                  value={current.model}
                  onChange={(e) => setModelField(safeIdx, "model", e.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="Examinar archivo .basalt"
                  onClick={() => void handleBrowseModel()}
                >
                  <FolderOpen className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {showSwitchBanner && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t.extra.modelSwitchFlagsWarn}
                    {staleFlags.length > 0 && (
                      <span className="ml-1 font-mono text-foreground/90">
                        ({staleFlags.join(", ")})
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {matchingProfile && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        applyProfile(matchingProfile);
                        setSwitchedFrom(null);
                      }}
                    >
                      {t.extra.modelSwitchLoadProfile}: {matchingProfile.name}
                    </Button>
                  )}
                  {staleFlags.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        updateConfig(
                          clearModelSpecificFlags(
                            config,
                            safeIdx,
                            modelAliasFromPath(current.model),
                          ),
                        );
                        setSwitchedFrom(null);
                      }}
                    >
                      {t.extra.modelSwitchClearBtn}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          <TextField
            id="model-alias"
            label={t.extra.modelsAlias}
            keyName="alias"
            hint={t.extra.modelsAliasHint}
            value={current.alias}
            placeholder="qwen4-35b-coding"
            mono
            onChange={(v) => setModelField(safeIdx, "alias", v)}
          />

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="model-max-context">{t.extra.modelsCtx}</Label>
              <span className="font-mono text-[10px] text-muted-foreground/55">max-context</span>
            </div>
            <Input
              id="model-max-context"
              type="number"
              min={512}
              step={1024}
              className="font-mono text-xs tabular-nums"
              value={current["max-context"] ?? ""}
              placeholder="8192"
              onChange={(e) => {
                const raw = e.target.value.trim();
                setModelField(safeIdx, "max-context", raw === "" ? undefined : parseInt(raw, 10));
              }}
            />
            <div className="flex flex-wrap gap-1 pt-0.5">
              {CONTEXT_PRESETS.map((p) => {
                const active = current["max-context"] === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setModelField(safeIdx, "max-context", p.value)}
                    className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                      active
                        ? "bg-foreground text-background"
                        : "bg-secondary/60 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title={t.extra.modelsGpuTitle}
          description={t.extra.modelsGpuDesc}
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <TextField
            id="model-gpu"
            label="GPU"
            keyName="gpu"
            hint={t.extra.modelsGpuHint}
            value={current.gpu}
            placeholder="0"
            mono
            onChange={(v) => setModelField(safeIdx, "gpu", v)}
          />

          <SelectField
            id="model-gpu-mode"
            label={t.extra.modelsGpuMode}
            keyName="gpu-mode"
            placeholder={t.extra.selectDefault}
            hint={t.extra.modelsGpuModeHint}
            value={current["gpu-mode"]}
            options={[
              { value: "peer", label: t.extra.modePeer },
              { value: "split", label: t.extra.modeSplit },
              { value: "pool", label: t.extra.modePool },
            ]}
            onChange={(v) => setModelField(safeIdx, "gpu-mode", v)}
          />

          <TextField
            id="model-gpu-share"
            label={t.extra.modelsShare}
            keyName="gpu-share"
            hint={t.extra.modelsShareHint}
            value={current["gpu-share"]}
            placeholder="auto"
            mono
            onChange={(v) => setModelField(safeIdx, "gpu-share", v)}
          />

          <SelectField
            id="model-kv"
            label={t.extra.modelsKv}
            keyName="kv"
            placeholder={t.extra.selectDefault}
            hint={t.extra.modelsKvHint}
            value={current.kv}
            options={[
              { value: "fp16", label: "fp16" },
              { value: "fp8", label: "fp8" },
              { value: "int8", label: "int8" },
              { value: "nvfp4", label: "nvfp4" },
              { value: "k8v4", label: "k8v4 (experimental)" },
              { value: "k8v5", label: "k8v5 (experimental)" },
              { value: "f32", label: "f32 (Hy4-flash)" },
            ]}
            onChange={(v) => setModelField(safeIdx, "kv", v)}
          />

          <NumberField
            id="model-max-running"
            label={t.extra.modelsSlots}
            keyName="max-running"
            hint={t.extra.modelsSlotsHint}
            value={current["max-running"]}
            min={1}
            max={64}
            placeholder="1"
            onChange={(v) => setModelField(safeIdx, "max-running", v)}
          />

          <TextField
            id="model-kv-pool"
            label={t.extra.modelsKvPool}
            keyName="kv-pool"
            hint={t.extra.modelsKvPoolHint}
            value={current["kv-pool"]}
            placeholder="true"
            mono
            onChange={(v) => {
              if (v === undefined) return setModelField(safeIdx, "kv-pool", undefined);
              if (v === "true") return setModelField(safeIdx, "kv-pool", true);
              if (/^\d+$/.test(v)) return setModelField(safeIdx, "kv-pool", parseInt(v, 10));
              setModelField(safeIdx, "kv-pool", v);
            }}
          />

          <NumberField
            id="model-kv-resident"
            label={t.extra.modelsKvResident}
            keyName="kv-resident"
            hint={t.extra.modelsKvResidentHint}
            value={current["kv-resident"]}
            min={0}
            placeholder="0"
            onChange={(v) => setModelField(safeIdx, "kv-resident", v)}
          />

          <TextField
            id="model-vision"
            label={t.extra.modelsVision}
            keyName="vision"
            hint={t.extra.modelsVisionHint}
            value={current.vision}
            placeholder="off"
            mono
            onChange={(v) => setModelField(safeIdx, "vision", v)}
          />

          <NumberField
            id="model-idle-unload"
            label={t.extra.modelsIdleUnload}
            keyName="idle-unload"
            hint={t.extra.modelsIdleUnloadHint}
            value={current["idle-unload"]}
            min={0}
            placeholder="off"
            onChange={(v) => setModelField(safeIdx, "idle-unload", v)}
          />

          <NumberField
            id="model-idle-sleep"
            label={t.extra.modelsIdleSleep}
            keyName="idle-sleep"
            hint={t.extra.modelsIdleSleepHint}
            value={current["idle-sleep"]}
            min={0}
            placeholder="off"
            onChange={(v) => setModelField(safeIdx, "idle-sleep", v)}
          />

          <NumberField
            id="model-min-vram"
            label={t.extra.modelsMinVram}
            keyName="min-free-vram-mib"
            hint={t.extra.modelsMinVramHint}
            value={current["min-free-vram-mib"]}
            min={0}
            placeholder="off"
            onChange={(v) => setModelField(safeIdx, "min-free-vram-mib", v)}
          />
        </div>
      </div>

      <div className="space-y-1 border-t border-border/50 pt-3">
        <SwitchField
          id="model-media-cache"
          label="Caché de medios"
          keyName="media-cache"
          hint="Reutiliza embeddings de imágenes con vision=dynamic."
          checked={current["media-cache"] === true}
          onChange={(v) => setModelField(safeIdx, "media-cache", v)}
        />
        <SwitchField
          id="model-fit-max-tokens"
          label="Ajustar max_tokens"
          keyName="fit-max-tokens"
          hint="Recorta al contexto restante en vez de devolver 400."
          checked={current["fit-max-tokens"] === true}
          onChange={(v) => setModelField(safeIdx, "fit-max-tokens", v)}
        />
        <SwitchField
          id="model-grammar"
          label="Gramática integrada"
          keyName="grammar"
          hint="Restringe tool calls y JSON schema dentro del motor."
          checked={current.grammar === true}
          onChange={(v) => setModelField(safeIdx, "grammar", v)}
        />
      </div>

      {gpuCount >= 2 && !current["gpu-mode"] && (
        <Badge variant="destructive">
          Configuración incompleta: con varias GPUs debes elegir un valor en gpu-mode.
        </Badge>
      )}
    </div>
  );
}
