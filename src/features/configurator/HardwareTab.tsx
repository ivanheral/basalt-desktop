import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/useI18n";
import { useBasaltStore } from "@/stores/useBasaltStore";
import {
  NumberField,
  SectionTitle,
  SelectField,
  SwitchField,
  TextField,
} from "./FormHelpers";

export function HardwareTab() {
  const { t } = useI18n();
  const c = t.configTabs;
  const engine = useBasaltStore((s) => s.config.engine ?? {});
  const models = useBasaltStore((s) => s.config.models);
  const selectedModelIndex = useBasaltStore((s) => s.selectedModelIndex);
  const safeIdx = Math.min(selectedModelIndex, Math.max(0, models.length - 1));
  const activeModel = models[safeIdx];
  const setEngineField = useBasaltStore((s) => s.setEngineField);
  const setModelField = useBasaltStore((s) => s.setModelField);
  const runProbe = useBasaltStore((s) => s.runProbe);
  const probeRunning = useBasaltStore((s) => s.probeRunning);
  const effectiveSpec = activeModel?.spec ?? engine.spec;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2">
          <div>
            <h3 className="text-xs font-medium text-foreground">{c.hwCpuTitle}</h3>
            <p className="mt-0.5 text-[11px] text-muted-foreground/80">
              {c.hwCpuDesc}
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={probeRunning}
            onClick={() => void runProbe(true)}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {probeRunning ? c.hwMeasuring : c.hwAutoTune}
          </Button>
        </div>

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <NumberField
            id="eng-pool-workers"
            label={c.hwWorkers}
            keyName="pool-workers"
            hint={c.hwWorkersHint}
            value={engine["pool-workers"]}
            min={1}
            placeholder="auto"
            onChange={(v) => setEngineField("pool-workers", v)}
          />
          <SelectField
            id="eng-pool-affinity"
            label={c.hwAffinity}
            keyName="pool-affinity"
            hint={c.hwAffinityHint}
            value={engine["pool-affinity"]}
            options={[
              { value: "auto", label: "auto (P-cores + E-cores)" },
              { value: "p-cores", label: "p-cores (P-cores − 1)" },
              { value: "all", label: "all" },
            ]}
            onChange={(v) => setEngineField("pool-affinity", v)}
          />
          <TextField
            id="eng-expert-cache"
            label={c.hwExpertCache}
            keyName="expert-cache"
            hint={c.hwExpertCacheHint}
            value={engine["expert-cache"]}
            placeholder="auto"
            mono
            onChange={(v) => {
              if (v === undefined) return setEngineField("expert-cache", undefined);
              const trimmed = v.trim();
              setEngineField("expert-cache", /^\d+$/.test(trimmed) ? parseInt(trimmed, 10) : trimmed);
            }}
          />
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title={c.hwOffloadTitle}
          description={c.hwOffloadDesc}
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <NumberField
            id="eng-vram-reserve"
            label={c.hwVramRes}
            keyName="vram-reserve-mib"
            hint={c.hwVramResHint}
            value={engine["vram-reserve-mib"]}
            min={0}
            placeholder="auto"
            onChange={(v) => setEngineField("vram-reserve-mib", v)}
          />
          <NumberField
            id="eng-ram-reserve"
            label={c.hwRamRes}
            keyName="ram-reserve-mib"
            hint={c.hwRamResHint}
            value={engine["ram-reserve-mib"]}
            min={0}
            placeholder="2048"
            onChange={(v) => setEngineField("ram-reserve-mib", v)}
          />
          <NumberField
            id="eng-resident-budget"
            label={c.hwResBudget}
            keyName="resident-budget-gib"
            hint={c.hwResBudgetHint}
            value={engine["resident-budget-gib"]}
            min={0}
            integer={false}
            placeholder="auto"
            onChange={(v) => setEngineField("resident-budget-gib", v)}
          />
          <NumberField
            id="eng-peer-reserve"
            label={c.hwPeerRes}
            keyName="peer-reserve-mib"
            hint={c.hwPeerResHint}
            value={engine["peer-reserve-mib"]}
            min={0}
            placeholder="600"
            onChange={(v) => setEngineField("peer-reserve-mib", v)}
          />
          <SelectField
            id="eng-ple-io"
            label={c.hwPleIo}
            keyName="ple-io"
            hint={c.hwPleIoHint}
            value={engine["ple-io"]}
            options={[
              { value: "direct", label: "direct (SSD 4 KiB)" },
              { value: "ram", label: "ram" },
            ]}
            onChange={(v) => setEngineField("ple-io", v)}
          />
          <NumberField
            id="eng-ple-row-cache"
            label={c.hwPleCache}
            keyName="ple-row-cache"
            hint={c.hwPleCacheHint}
            value={engine["ple-row-cache"]}
            min={0}
            placeholder="1048576"
            onChange={(v) => setEngineField("ple-row-cache", v)}
          />
          <NumberField
            id="eng-prefill-cpu"
            label={c.hwPrefillCpu}
            keyName="prefill-cpu-share"
            hint={c.hwPrefillCpuHint}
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
            label={c.hwPrefill}
            keyName="prefill"
            hint={c.hwPrefillHint}
            value={engine.prefill}
            placeholder="auto"
            mono
            onChange={(v) => setEngineField("prefill", v)}
          />
          <NumberField
            id="eng-adapt-swaps"
            label={c.hwAdaptSwaps}
            keyName="adapt-swaps"
            hint={c.hwAdaptSwapsHint}
            value={engine["adapt-swaps"]}
            min={0}
            placeholder="96"
            onChange={(v) => setEngineField("adapt-swaps", v)}
          />
        </div>

        <div className="grid gap-x-4 gap-y-0.5 border-t border-border/50 pt-2 md:grid-cols-2">
          <SwitchField
            id="eng-resident-experts"
            label={c.hwResExperts}
            keyName="resident-experts"
            hint={c.hwResExpertsHint}
            checked={engine["resident-experts"] === true}
            onChange={(v) => setEngineField("resident-experts", v)}
          />
          <SwitchField
            id="eng-mmap-experts"
            label={c.hwMmap}
            keyName="mmap-experts"
            hint={c.hwMmapHint}
            checked={engine["mmap-experts"] === true}
            onChange={(v) => setEngineField("mmap-experts", v)}
          />
          <SwitchField
            id="eng-resident-cpu"
            label={c.hwResCpu}
            keyName="resident-cpu-experts"
            hint={c.hwResCpuHint}
            checked={engine["resident-cpu-experts"] === true}
            onChange={(v) => setEngineField("resident-cpu-experts", v)}
          />
          <SwitchField
            id="eng-peer-exclusive"
            label={c.hwPeerExcl}
            keyName="peer-exclusive"
            hint={c.hwPeerExclHint}
            checked={engine["peer-exclusive"] === true}
            onChange={(v) => setEngineField("peer-exclusive", v)}
          />
        </div>
      </div>

      <div className="space-y-4">
        <SectionTitle
          title={c.hwDraftTitle}
          description={c.hwDraftDesc}
        />

        <div className="grid gap-x-5 gap-y-4 md:grid-cols-3">
          <NumberField
            id="eng-spec"
            label={c.hwSpec}
            keyName="spec"
            hint={c.hwSpecHint}
            value={effectiveSpec}
            min={0}
            max={32}
            placeholder="8"
            onChange={(v) => {
              if (activeModel && activeModel.spec !== undefined) {
                setModelField(safeIdx, "spec", undefined);
              }
              setEngineField("spec", v);
            }}
          />
          <SelectField
            id="eng-drafter"
            label={c.hwDrafter}
            keyName="drafter"
            hint={c.hwDrafterHint}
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
            label={c.hwSuffix}
            keyName="suffix-draft"
            hint={c.hwSuffixHint}
            value={engine["suffix-draft"]}
            min={0}
            placeholder="3"
            onChange={(v) => setEngineField("suffix-draft", v)}
          />
          <NumberField
            id="eng-mtp-window"
            label={c.hwMtpWin}
            keyName="mtp-window"
            hint={c.hwMtpWinHint}
            value={engine["mtp-window"]}
            min={0}
            placeholder="32768"
            onChange={(v) => setEngineField("mtp-window", v)}
          />
          <TextField
            id="eng-expert-profile-save"
            label={c.hwProfSave}
            keyName="expert-profile-save"
            hint={c.hwProfSaveHint}
            value={engine["expert-profile-save"]}
            placeholder="data/profiles/local.prof"
            mono
            onChange={(v) => setEngineField("expert-profile-save", v)}
          />
          <NumberField
            id="eng-conv-disk"
            label={c.hwConvDisk}
            keyName="conversation-cache-disk-mib"
            hint={c.hwConvDiskHint}
            value={engine["conversation-cache-disk-mib"]}
            min={0}
            placeholder="0"
            onChange={(v) => setEngineField("conversation-cache-disk-mib", v)}
          />
        </div>

        <SwitchField
          id="eng-relaxed-drafting"
          label={c.hwRelaxed}
          keyName="relaxed-drafting"
          hint={c.hwRelaxedHint}
          checked={engine["relaxed-drafting"] === true}
          onChange={(v) => setEngineField("relaxed-drafting", v)}
        />
      </div>
    </div>
  );
}
