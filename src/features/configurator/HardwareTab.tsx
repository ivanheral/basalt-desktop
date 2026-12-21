import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  NumberField,
  SectionTitle,
  SelectField,
  SwitchField,
  TextField,
} from "./FormHelpers";

export function HardwareTab() {
  const engine = useBasaltStore((s) => s.config.engine ?? {});
  const setEngineField = useBasaltStore((s) => s.setEngineField);
  const runProbe = useBasaltStore((s) => s.runProbe);
  const probeRunning = useBasaltStore((s) => s.probeRunning);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionTitle
          title="CPU pool y afinidad"
          description="Controla los workers de CPU encargados de enrutamiento y offload de expertos MoE."
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={probeRunning}
          onClick={() => void runProbe(true)}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {probeRunning ? "Midiendo…" : "Auto-tune (basalt-probe)"}
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <NumberField
          id="eng-pool-workers"
          label="Workers CPU (`pool-workers`)"
          hint="Vacío = auto (núcleos físicos − hilo host)."
          value={engine["pool-workers"]}
          min={1}
          placeholder="auto"
          onChange={(v) => setEngineField("pool-workers", v)}
        />
        <SelectField
          id="eng-pool-affinity"
          label="Afinidad (`pool-affinity`)"
          hint="En CPUs híbridas: P-cores vs todos los núcleos."
          value={engine["pool-affinity"]}
          options={[
            { value: "auto", label: "auto (P-cores + E-cores)" },
            { value: "p-cores", label: "p-cores (solo P-cores − 1)" },
            { value: "all", label: "all (todos los núcleos físicos)" },
          ]}
          onChange={(v) => setEngineField("pool-affinity", v)}
        />
        <TextField
          id="eng-expert-cache"
          label="Expertos en VRAM (`expert-cache`)"
          hint='"auto" o un recuento exacto.'
          value={engine["expert-cache"]}
          placeholder="auto"
          mono
          onChange={(v) => {
            if (v === undefined) return setEngineField("expert-cache", undefined);
            setEngineField("expert-cache", /^\d+$/.test(v) ? parseInt(v, 10) : v);
          }}
        />
      </div>

      <SectionTitle
        title="Offload MoE a RAM, reservas y tabla n-gram"
        description="Ajusta cómo se reparten los expertos entre GPU(s), RAM del sistema y SSD."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <NumberField
          id="eng-vram-reserve"
          label="Reserva VRAM MiB (`vram-reserve-mib`)"
          hint="700 en Windows/WSL2 para Flash-Next y Qwen4-35B."
          value={engine["vram-reserve-mib"]}
          min={0}
          placeholder="auto"
          onChange={(v) => setEngineField("vram-reserve-mib", v)}
        />
        <NumberField
          id="eng-ram-reserve"
          label="Reserva RAM MiB (`ram-reserve-mib`)"
          hint="RAM libre mínima para el SO (0 desactiva guardia)."
          value={engine["ram-reserve-mib"]}
          min={0}
          placeholder="2048"
          onChange={(v) => setEngineField("ram-reserve-mib", v)}
        />
        <NumberField
          id="eng-resident-budget"
          label="Tope expertos RAM GiB (`resident-budget-gib`)"
          hint="Límite máximo de expertos en RAM (más calientes primero)."
          value={engine["resident-budget-gib"]}
          min={0}
          integer={false}
          placeholder="auto"
          onChange={(v) => setEngineField("resident-budget-gib", v)}
        />
        <NumberField
          id="eng-peer-reserve"
          label="Reserva peer MiB (`peer-reserve-mib`)"
          hint="VRAM libre reservada en tarjetas secundarias."
          value={engine["peer-reserve-mib"]}
          min={0}
          placeholder="600"
          onChange={(v) => setEngineField("peer-reserve-mib", v)}
        />
        <SelectField
          id="eng-ple-io"
          label="Modo n-gram (`ple-io`)"
          hint="direct lee del SSD; ram bloquea la tabla en memoria."
          value={engine["ple-io"]}
          options={[
            { value: "direct", label: "direct (SSD 4 KiB)" },
            { value: "ram", label: "ram (bloqueada en RAM)" },
          ]}
          onChange={(v) => setEngineField("ple-io", v)}
        />
        <NumberField
          id="eng-ple-row-cache"
          label="Caché filas n-gram (`ple-row-cache`)"
          hint="90 bytes por fila (0 = desactivado)."
          value={engine["ple-row-cache"]}
          min={0}
          placeholder="1048576"
          onChange={(v) => setEngineField("ple-row-cache", v)}
        />
        <NumberField
          id="eng-prefill-cpu"
          label="Cuota CPU prefill (`prefill-cpu-share`)"
          hint="Proporción (0.0 – 1.0)."
          value={engine["prefill-cpu-share"]}
          min={0}
          max={1}
          step={0.05}
          integer={false}
          placeholder="0.6"
          onChange={(v) => setEngineField("prefill-cpu-share", v)}
        />
        <TextField
          id="eng-prefill"
          label="Chunk prefill (`prefill`)"
          hint='"auto", "auto:16384" o número de tokens.'
          value={engine.prefill}
          placeholder="auto"
          mono
          onChange={(v) => setEngineField("prefill", v)}
        />
        <NumberField
          id="eng-adapt-swaps"
          label="Swaps adaptativos (`adapt-swaps`)"
          hint="Expertos intercambiados por ronda (0 = off)."
          value={engine["adapt-swaps"]}
          min={0}
          placeholder="96"
          onChange={(v) => setEngineField("adapt-swaps", v)}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <SwitchField
          id="eng-resident-experts"
          label="Expertos residentes en RAM"
          hint="`resident-experts` (page-locked)."
          checked={engine["resident-experts"] === true}
          onChange={(v) => setEngineField("resident-experts", v)}
        />
        <SwitchField
          id="eng-mmap-experts"
          label="Mapear expertos (`mmap-experts`)"
          hint="Usa file mapping en vez de copia RAM."
          checked={engine["mmap-experts"] === true}
          onChange={(v) => setEngineField("mmap-experts", v)}
        />
        <SwitchField
          id="eng-resident-cpu"
          label="RAM ordinaria (`resident-cpu-experts`)"
          hint="Junto a mmap-experts."
          checked={engine["resident-cpu-experts"] === true}
          onChange={(v) => setEngineField("resident-cpu-experts", v)}
        />
        <SwitchField
          id="eng-peer-exclusive"
          label="Peer exclusivo (`peer-exclusive`)"
          hint="No duplica expertos peer en RAM."
          checked={engine["peer-exclusive"] === true}
          onChange={(v) => setEngineField("peer-exclusive", v)}
        />
      </div>

      <SectionTitle
        title="Drafting y speculative decoding"
        description="Opciones de verificación especulativa y perfil de expertos persistente."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <NumberField
          id="eng-spec"
          label="Ventana especulativa (`spec`)"
          hint="0 o 1 desactiva el drafting."
          value={engine.spec}
          min={0}
          max={32}
          placeholder="8"
          onChange={(v) => setEngineField("spec", v)}
        />
        <SelectField
          id="eng-drafter"
          label="Drafter (`drafter`)"
          hint="Para packs con MTP + DFlash 2."
          value={engine.drafter}
          options={[
            { value: "dmtp", label: "dmtp (MTP + DFlash 2)" },
            { value: "dflash2", label: "dflash2" },
            { value: "mtp", label: "mtp" },
          ]}
          onChange={(v) => setEngineField("drafter", v)}
        />
        <NumberField
          id="eng-suffix-draft"
          label="Prompt lookup (`suffix-draft`)"
          hint="0 = solo drafter."
          value={engine["suffix-draft"]}
          min={0}
          placeholder="3"
          onChange={(v) => setEngineField("suffix-draft", v)}
        />
        <NumberField
          id="eng-mtp-window"
          label="Ventana MTP (`mtp-window`)"
          hint="Celdas de atención (0 = todas)."
          value={engine["mtp-window"]}
          min={0}
          placeholder="32768"
          onChange={(v) => setEngineField("mtp-window", v)}
        />
        <TextField
          id="eng-expert-profile-save"
          label="Guardar perfil expertos (`expert-profile-save`)"
          hint="Ruta `.prof` para recordar colocación."
          value={engine["expert-profile-save"]}
          placeholder="data/profiles/local.prof"
          mono
          onChange={(v) => setEngineField("expert-profile-save", v)}
        />
        <NumberField
          id="eng-conv-disk"
          label="Caché disco MiB (`conversation-cache-disk-mib`)"
          hint="0 desactiva el tier en disco."
          value={engine["conversation-cache-disk-mib"]}
          min={0}
          placeholder="0"
          onChange={(v) => setEngineField("conversation-cache-disk-mib", v)}
        />
      </div>

      <SwitchField
        id="eng-relaxed-drafting"
        label="Relaxed drafting (`relaxed-drafting`)"
        hint="Flash-Next only. Puede alterar ligeramente la salida bajo muestreo (greedy/JSON permanecen exactos)."
        checked={engine["relaxed-drafting"] === true}
        onChange={(v) => setEngineField("relaxed-drafting", v)}
      />
    </div>
  );
}
