import { Copy, FolderOpen, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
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
  const modelsConfig = useBasaltStore((s) => s.config.models);
  const detectedModels = useBasaltStore((s) => s.models);
  const selectedIdx = useBasaltStore((s) => s.selectedModelIndex);
  const setSelectedIdx = useBasaltStore((s) => s.setSelectedModelIndex);
  const addModel = useBasaltStore((s) => s.addModel);
  const duplicateModel = useBasaltStore((s) => s.duplicateModel);
  const removeModel = useBasaltStore((s) => s.removeModel);
  const setModelField = useBasaltStore((s) => s.setModelField);

  const safeIdx = Math.min(selectedIdx, Math.max(0, modelsConfig.length - 1));
  const current = modelsConfig[safeIdx];
  if (!current) return null;

  const gpuCount = countGpus(current.gpu);

  const handleBrowseModel = async () => {
    const picked = await pickFile({
      title: "Seleccionar modelo .basalt",
      filters: [{ name: "Modelo Basalt", extensions: ["basalt"] }],
    });
    if (picked) {
      setModelField(safeIdx, "model", picked);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {modelsConfig.map((entry, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                idx === safeIdx
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
              }`}
            >
              {entry.alias || entry.model.split(/[\\/]/).pop() || `Modelo ${idx + 1}`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => addModel()}>
            <Plus className="h-3.5 w-3.5" />
            Añadir modelo
          </Button>
          <Button
            size="sm"
            variant="outline"
            title="Duplicar modelo actual"
            onClick={() => duplicateModel(safeIdx)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={modelsConfig.length <= 1}
            className="text-destructive hover:bg-destructive/15"
            title="Eliminar modelo actual"
            onClick={() => removeModel(safeIdx)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <SectionTitle
        title="Identificación y archivo del modelo"
        description="Selecciona un archivo .basalt detectado en tu carpeta de modelos o examina el disco."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="model-path">Archivo `.basalt` *</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            {detectedModels.length > 0 && (
              <Select
                aria-label="Modelos .basalt detectados"
                className="font-mono text-xs sm:w-64"
                value={detectedModels.some((m) => m.path === current.model) ? current.model : ""}
                onChange={(e) => {
                  if (e.target.value) setModelField(safeIdx, "model", e.target.value);
                }}
              >
                <option value="">Elegir detectado…</option>
                {detectedModels.map((m) => (
                  <option key={m.path} value={m.path}>
                    {m.fileName} ({formatBytes(m.sizeBytes)})
                  </option>
                ))}
              </Select>
            )}
            <div className="flex flex-1 gap-2">
              <Input
                id="model-path"
                className="font-mono text-xs"
                placeholder="models/Qwen4-35B-A3B-NVFP4.basalt"
                value={current.model}
                onChange={(e) => setModelField(safeIdx, "model", e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Examinar archivo .basalt"
                onClick={() => void handleBrowseModel()}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        <TextField
          id="model-alias"
          label="Alias (`alias`)"
          hint="Nombre del modelo expuesto en /v1/models."
          value={current.alias}
          placeholder="ej. qwen4-35b-coding"
          mono
          onChange={(v) => setModelField(safeIdx, "alias", v)}
        />

        <div className="space-y-1.5">
          <Label htmlFor="model-max-context">Longitud máxima de contexto (`max-context`)</Label>
          <div className="flex gap-2">
            <Input
              id="model-max-context"
              type="number"
              min={512}
              step={1024}
              className="font-mono text-xs"
              value={current["max-context"] ?? ""}
              placeholder="8192"
              onChange={(e) => {
                const raw = e.target.value.trim();
                setModelField(safeIdx, "max-context", raw === "" ? undefined : parseInt(raw, 10));
              }}
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {CONTEXT_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setModelField(safeIdx, "max-context", p.value)}
                className="cursor-pointer rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:border-primary/50 hover:text-foreground"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <SectionTitle
        title="GPU y memoria KV cache"
        description="Con 2 o más tarjetas debes definir `gpu-mode` (peer, split o pool)."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <TextField
          id="model-gpu"
          label="GPU (`gpu`)"
          hint='Índice nvidia-smi: "0", "0,1" o "all".'
          value={current.gpu}
          placeholder="0"
          mono
          onChange={(v) => setModelField(safeIdx, "gpu", v)}
        />

        <SelectField
          id="model-gpu-mode"
          label="Modo multi-GPU (`gpu-mode`)"
          hint={
            gpuCount >= 2
              ? "Obligatorio para varias GPUs."
              : "Solo se usa con 2 o más tarjetas."
          }
          value={current["gpu-mode"]}
          options={[
            { value: "peer", label: "peer (expertos distribuidos)" },
            { value: "split", label: "split (capas divididas)" },
            { value: "pool", label: "pool (réplicas de servicio)" },
          ]}
          onChange={(v) => setModelField(safeIdx, "gpu-mode", v)}
        />

        <TextField
          id="model-gpu-share"
          label="Reparto (`gpu-share`)"
          hint='Proporción relativa, ej. "3,1".'
          value={current["gpu-share"]}
          placeholder="auto"
          mono
          onChange={(v) => setModelField(safeIdx, "gpu-share", v)}
        />

        <SelectField
          id="model-kv"
          label="Cuantización KV (`kv`)"
          hint="El modelo rechaza valores que no soporte."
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
          label="Slots concurrentes (`max-running`)"
          hint="Peticiones simultáneas (1–64)."
          value={current["max-running"]}
          min={1}
          max={64}
          placeholder="1"
          onChange={(v) => setModelField(safeIdx, "max-running", v)}
        />

        <TextField
          id="model-kv-pool"
          label="Pool KV (`kv-pool`)"
          hint='"full", número de tokens o true.'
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
          label="KV residente en VRAM (`kv-resident`)"
          hint="Celdas en VRAM; el resto en RAM fijada (0 = desactivado)."
          value={current["kv-resident"]}
          min={0}
          placeholder="0"
          onChange={(v) => setModelField(safeIdx, "kv-resident", v)}
        />

        <TextField
          id="model-vision"
          label="Visión (`vision`)"
          hint='"dynamic", "cpu", índice GPU o vacío (off).'
          value={current.vision}
          placeholder="off"
          mono
          onChange={(v) => setModelField(safeIdx, "vision", v)}
        />

        <NumberField
          id="model-idle-unload"
          label="Descarga por inactividad (`idle-unload`)"
          hint="Segundos antes de liberar VRAM."
          value={current["idle-unload"]}
          min={0}
          placeholder="off"
          onChange={(v) => setModelField(safeIdx, "idle-unload", v)}
        />

        <NumberField
          id="model-idle-sleep"
          label="Reposo (`idle-sleep`)"
          hint="Segundos (solo Linux): libera VRAM manteniendo RAM."
          value={current["idle-sleep"]}
          min={0}
          placeholder="off"
          onChange={(v) => setModelField(safeIdx, "idle-sleep", v)}
        />

        <NumberField
          id="model-min-vram"
          label="VRAM libre mínima (`min-free-vram-mib`)"
          hint="Solo carga el modelo si hay estos MiB libres."
          value={current["min-free-vram-mib"]}
          min={0}
          placeholder="off"
          onChange={(v) => setModelField(safeIdx, "min-free-vram-mib", v)}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <SwitchField
          id="model-media-cache"
          label="Caché de medios (`media-cache`)"
          hint="Reutiliza embeddings de imágenes vistas con vision=dynamic."
          checked={current["media-cache"] === true}
          onChange={(v) => setModelField(safeIdx, "media-cache", v)}
        />
        <SwitchField
          id="model-fit-max-tokens"
          label="Ajustar `max_tokens` (`fit-max-tokens`)"
          hint="Recorta al contexto restante en vez de devolver 400."
          checked={current["fit-max-tokens"] === true}
          onChange={(v) => setModelField(safeIdx, "fit-max-tokens", v)}
        />
        <SwitchField
          id="model-grammar"
          label="Gramática integrada (`grammar`)"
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
