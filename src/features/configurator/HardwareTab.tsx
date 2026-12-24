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
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2">
          <div>
            <h3 className="text-xs font-medium text-foreground">CPU pool y afinidad</h3>
            <p className="mt-0.5 text-[11px] text-muted-foreground/80">
              Workers de CPU encargados de enrutamiento y offload de expertos MoE.
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={probeRunning}
            onClick={() => void runProbe(true)}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {probeRunning ? "Midiendo…" : "Auto-tune"}
          </Button>
        </div>

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <NumberField
            id="eng-pool-workers"
            label="Workers CPU"
            keyName="pool-workers"
            hint="Vacío = auto (núcleos físicos − hilo host)."
            value={engine["pool-workers"]}
            min={1}
            placeholder="auto"
            onChange={(v) => setEngineField("pool-workers", v)}
          />
          <SelectField
            id="eng-pool-affinity"
            label="Afinidad"
            keyName="pool-affinity"
            hint="P-cores vs todos en CPUs híbridas."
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
            label="Expertos en VRAM"
            keyName="expert-cache"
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
      </div>

      <div className="space-y-4">
        <SectionTitle
          title="Offload MoE, reservas y tabla n-gram"
          description="Reparto de expertos entre GPU(s), RAM del sistema y SSD."
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <NumberField
            id="eng-vram-reserve"
            label="Reserva VRAM (MiB)"
            keyName="vram-reserve-mib"
            hint="700 en Windows/WSL2 y Linux para Flash-Next y Qwen4-35B."
            value={engine["vram-reserve-mib"]}
            min={0}
            placeholder="auto"
            onChange={(v) => setEngineField("vram-reserve-mib", v)}
          />
          <NumberField
            id="eng-ram-reserve"
            label="Reserva RAM (MiB)"
            keyName="ram-reserve-mib"
            hint="Mínimo libre para el SO (0 desactiva)."
            value={engine["ram-reserve-mib"]}
            min={0}
            placeholder="2048"
            onChange={(v) => setEngineField("ram-reserve-mib", v)}
          />
          <NumberField
            id="eng-resident-budget"
            label="Tope expertos (GiB)"
            keyName="resident-budget-gib"
            hint="Límite en RAM (más calientes primero)."
            value={engine["resident-budget-gib"]}
            min={0}
            integer={false}
            placeholder="auto"
            onChange={(v) => setEngineField("resident-budget-gib", v)}
          />
          <NumberField
            id="eng-peer-reserve"
            label="Reserva peer (MiB)"
            keyName="peer-reserve-mib"
            hint="VRAM libre en tarjetas secundarias."
            value={engine["peer-reserve-mib"]}
            min={0}
            placeholder="600"
            onChange={(v) => setEngineField("peer-reserve-mib", v)}
          />
          <SelectField
            id="eng-ple-io"
            label="Modo n-gram"
            keyName="ple-io"
            hint="direct lee del SSD; ram bloquea en memoria."
            value={engine["ple-io"]}
            options={[
              { value: "direct", label: "direct (SSD 4 KiB)" },
              { value: "ram", label: "ram (bloqueada en RAM)" },
            ]}
            onChange={(v) => setEngineField("ple-io", v)}
          />
          <NumberField
            id="eng-ple-row-cache"
            label="Caché filas n-gram"
            keyName="ple-row-cache"
            hint="90 bytes por fila (0 = off)."
            value={engine["ple-row-cache"]}
            min={0}
            placeholder="1048576"
            onChange={(v) => setEngineField("ple-row-cache", v)}
          />
          <NumberField
            id="eng-prefill-cpu"
            label="Cuota CPU prefill"
            keyName="prefill-cpu-share"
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
            label="Chunk prefill"
            keyName="prefill"
            hint='"auto", "auto:16384" o tokens.'
            value={engine.prefill}
            placeholder="auto"
            mono
            onChange={(v) => setEngineField("prefill", v)}
          />
          <NumberField
            id="eng-adapt-swaps"
            label="Swaps adaptativos"
            keyName="adapt-swaps"
            hint="Expertos por ronda (0 = off)."
            value={engine["adapt-swaps"]}
            min={0}
            placeholder="96"
            onChange={(v) => setEngineField("adapt-swaps", v)}
          />
        </div>

        <div className="grid gap-x-4 gap-y-0.5 border-t border-border/50 pt-2 md:grid-cols-2">
          <SwitchField
            id="eng-resident-experts"
            label="Expertos residentes en RAM"
            keyName="resident-experts"
            hint="Memoria page-locked."
            checked={engine["resident-experts"] === true}
            onChange={(v) => setEngineField("resident-experts", v)}
          />
          <SwitchField
            id="eng-mmap-experts"
            label="Mapear expertos"
            keyName="mmap-experts"
            hint="File mapping en vez de copia RAM."
            checked={engine["mmap-experts"] === true}
            onChange={(v) => setEngineField("mmap-experts", v)}
          />
          <SwitchField
            id="eng-resident-cpu"
            label="RAM ordinaria"
            keyName="resident-cpu-experts"
            hint="Junto a mmap-experts."
            checked={engine["resident-cpu-experts"] === true}
            onChange={(v) => setEngineField("resident-cpu-experts", v)}
          />
          <SwitchField
            id="eng-peer-exclusive"
            label="Peer exclusivo"
            keyName="peer-exclusive"
            hint="No duplica expertos peer en RAM."
            checked={engine["peer-exclusive"] === true}
            onChange={(v) => setEngineField("peer-exclusive", v)}
          />
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title="Drafting y speculative decoding"
          description="Verificación especulativa y perfil de expertos persistente."
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <NumberField
            id="eng-spec"
            label="Ventana especulativa"
            keyName="spec"
            hint="0 o 1 desactiva el drafting."
            value={engine.spec}
            min={0}
            max={32}
            placeholder="8"
            onChange={(v) => setEngineField("spec", v)}
          />
          <SelectField
            id="eng-drafter"
            label="Drafter"
            keyName="drafter"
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
            label="Prompt lookup"
            keyName="suffix-draft"
            hint="0 = solo drafter."
            value={engine["suffix-draft"]}
            min={0}
            placeholder="3"
            onChange={(v) => setEngineField("suffix-draft", v)}
          />
          <NumberField
            id="eng-mtp-window"
            label="Ventana MTP"
            keyName="mtp-window"
            hint="Celdas de atención (0 = todas)."
            value={engine["mtp-window"]}
            min={0}
            placeholder="32768"
            onChange={(v) => setEngineField("mtp-window", v)}
          />
          <TextField
            id="eng-expert-profile-save"
            label="Perfil de expertos"
            keyName="expert-profile-save"
            hint="Ruta .prof persistente."
            value={engine["expert-profile-save"]}
            placeholder="data/profiles/local.prof"
            mono
            onChange={(v) => setEngineField("expert-profile-save", v)}
          />
          <NumberField
            id="eng-conv-disk"
            label="Caché disco (MiB)"
            keyName="conversation-cache-disk-mib"
            hint="0 desactiva el tier en disco."
            value={engine["conversation-cache-disk-mib"]}
            min={0}
            placeholder="0"
            onChange={(v) => setEngineField("conversation-cache-disk-mib", v)}
          />
        </div>

        <SwitchField
          id="eng-relaxed-drafting"
          label="Relaxed drafting"
          keyName="relaxed-drafting"
          hint="Solo Flash-Next. Puede variar ligeramente el muestreo; greedy/JSON permanecen exactos."
          checked={engine["relaxed-drafting"] === true}
          onChange={(v) => setEngineField("relaxed-drafting", v)}
        />
      </div>
    </div>
  );
}
