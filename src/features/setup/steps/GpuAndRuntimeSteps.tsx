import { Cpu, Download, ExternalLink, HardDrive, Loader2, MemoryStick, RefreshCw, Stethoscope, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useI18n } from "@/i18n/useI18n";
import { openExternalUrl } from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import type { DoctorReport, SystemInspection } from "@/types/config";
import { CommandChip, StatusIcon } from "./shared";

export function GpuStep({
  inspection,
  inspecting,
  onRescan,
}: {
  inspection: SystemInspection | null;
  inspecting: boolean;
  onRescan: () => void;
}) {
  const { t } = useI18n();
  const w = t.wizardUi;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {w.gpuTitle}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {w.gpuDesc}
          </p>
        </div>
        <Button variant="secondary" size="sm" disabled={inspecting} onClick={onRescan}>
          <RefreshCw className={`h-3.5 w-3.5 ${inspecting ? "animate-spin" : ""}`} />
          {inspecting ? w.scanning : w.rescan}
        </Button>
      </div>

      {!inspection ? (
        <div className="rounded-lg border border-border/60 bg-background/50 py-10 text-center text-xs text-muted-foreground">
          {inspecting ? w.scanning : w.noData}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2.5">
            {inspection.gpus.length === 0 ? (
              <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div className="space-y-1">
                  <p className="text-xs font-medium text-foreground">
                    {w.noNvidiaTitle}
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {w.noNvidiaDesc}
                  </p>
                </div>
              </div>
            ) : (
              inspection.gpus.map((gpu) => (
                <div
                  key={`${gpu.vendor}-${gpu.index}-${gpu.name}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/60 p-4"
                >
                  <div className="flex items-start gap-3">
                    <Cpu className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        GPU {gpu.index}: {gpu.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {gpu.archLabel ?? "—"}
                        {gpu.driverVersion ? ` · Driver ${gpu.driverVersion}` : ""}
                        {gpu.vramMib ? ` · ${(gpu.vramMib / 1024).toFixed(1)} GiB VRAM` : ""}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={
                      gpu.blackwellCompatible
                        ? "success"
                        : gpu.cudaSupported
                          ? "warning"
                          : "destructive"
                    }
                  >
                    {gpu.blackwellCompatible
                      ? w.blackwellReady
                      : gpu.cudaSupported
                        ? w.nvidiaNonBlackwell
                        : w.noCuda}
                  </Badge>
                </div>
              ))
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border/60 bg-background/60 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <MemoryStick className="h-3.5 w-3.5" />
                {w.systemRam}
              </div>
              <p className="mt-1.5 font-mono text-sm font-medium text-foreground tabular-nums">
                {inspection.memory.totalMib
                  ? `${(inspection.memory.totalMib / 1024).toFixed(1)} GiB`
                  : "—"}
              </p>
              {inspection.memory.availableMib && (
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {(inspection.memory.availableMib / 1024).toFixed(1)} GiB {w.available}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-border/60 bg-background/60 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <HardDrive className="h-3.5 w-3.5" />
                {w.targetDisk}
              </div>
              <p className="mt-1.5 font-mono text-sm font-medium text-foreground tabular-nums">
                {inspection.disk.freeBytes
                  ? `${formatBytes(inspection.disk.freeBytes)} ${t.extra.diagFree}`
                  : "—"}
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground" title={inspection.disk.targetPath}>
                {inspection.disk.targetPath}
              </p>
            </div>

            <div className="rounded-lg border border-border/60 bg-background/60 p-3.5">
              <p className="text-[11px] text-muted-foreground">{w.recommendedProfile}</p>
              <p className="mt-1.5 text-sm font-medium text-foreground">
                {inspection.recommendedProfileId}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                {inspection.recommendedProfileReason}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function RuntimeStep({
  inspection,
  inspecting,
  hasBasaltExe,
  tauriAvailable,
  installingId,
  installLog,
  doctorReport,
  doctorRunning,
  onRescan,
  onRunDoctor,
  onInstallPrereq,
  onCancelInstall,
  onCommandCopied,
}: {
  inspection: SystemInspection | null;
  inspecting: boolean;
  hasBasaltExe: boolean;
  tauriAvailable: boolean;
  installingId: string | null;
  installLog: Record<string, string[]>;
  doctorReport: DoctorReport | null;
  doctorRunning: boolean;
  onRescan: () => void;
  onRunDoctor: () => void;
  onInstallPrereq: (id: string) => void;
  onCancelInstall: () => void;
  onCommandCopied: () => void;
}) {
  const { t } = useI18n();
  const w = t.wizardUi;
  const pythonSuggestion = inspection?.suggestions.find((s) => s.id === "python");
  const cudaSuggestion = inspection?.suggestions.find((s) => s.id === "cuda");
  const showPythonInstall = Boolean(inspection?.python.needsInstall && pythonSuggestion?.canAutoInstall);
  const showCudaInstall = Boolean(
    inspection &&
      (!inspection.cuda.cublas13Ready || inspection.cuda.needsCuda13) &&
      cudaSuggestion?.canAutoInstall,
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {w.runtimeTitle}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {w.runtimeDesc}
          </p>
        </div>
        <div className="flex gap-1.5">
          {hasBasaltExe && (
            <Button variant="outline" size="sm" disabled={doctorRunning} onClick={onRunDoctor}>
              <Stethoscope className="h-3.5 w-3.5" />
              {doctorRunning ? t.extra.diagProbeRunning : "basalt doctor"}
            </Button>
          )}
          <Button variant="secondary" size="sm" disabled={inspecting} onClick={onRescan}>
            <RefreshCw className={`h-3.5 w-3.5 ${inspecting ? "animate-spin" : ""}`} />
            {w.recheck}
          </Button>
        </div>
      </div>

      {!inspection ? (
        <div className="rounded-lg border border-border/60 bg-background/50 py-10 text-center text-xs text-muted-foreground">
          {inspecting ? w.analyzing : w.noRuntimeData}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-lg border border-border/70 bg-background/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">Python</span>
                <Badge
                  variant={
                    inspection.python.needsInstall
                      ? inspection.python.found
                        ? "warning"
                        : "destructive"
                      : "success"
                  }
                >
                  {inspection.python.needsInstall
                    ? inspection.python.found
                      ? w.statusUpdate
                      : w.statusRequired
                    : w.statusReady}
                </Badge>
              </div>
              <p className="font-mono text-xs text-foreground/90">
                {inspection.python.version
                  ? `Python ${inspection.python.version}${inspection.python.isVenv ? " (.venv)" : ""}`
                  : w.notDetected}
              </p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {inspection.python.recommendation}
              </p>
              {showPythonInstall && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ConfirmButton
                    size="sm"
                    variant="secondary"
                    disabled={!tauriAvailable || installingId !== null}
                    confirmLabel={t.extra.wizardInstallConfirm}
                    cancelLabel={t.extra.profileCancel}
                    onConfirm={() => onInstallPrereq("python")}
                  >
                    {installingId === "python" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {installingId === "python"
                      ? t.header.installing
                      : `${t.extra.wizardInstallBtn} Python`}
                  </ConfirmButton>
                  {installingId === "python" && (
                    <Button size="sm" variant="ghost" onClick={onCancelInstall}>
                      <XCircle className="h-3.5 w-3.5" />
                      {t.extra.cancelInstallBtn}
                    </Button>
                  )}
                </div>
              )}
              {installLog.python && installLog.python.length > 0 && (
                <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-md bg-background p-2 font-mono text-[10px] leading-relaxed text-muted-foreground ring-1 ring-border/50">
                  {installLog.python.join("\n")}
                </pre>
              )}
            </div>

            <div className="space-y-2 rounded-lg border border-border/70 bg-background/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">CUDA 13 / cuBLAS</span>
                <Badge
                  variant={
                    !inspection.hasNvidiaGpu
                      ? "outline"
                      : inspection.cuda.needsDriver || inspection.cuda.needsCuda13
                        ? "destructive"
                        : "success"
                  }
                >
                  {!inspection.hasNvidiaGpu
                    ? w.statusNoNvidia
                    : inspection.cuda.needsDriver
                      ? w.statusDriverReq
                      : inspection.cuda.needsCuda13
                        ? w.statusCublasMissing
                        : w.statusReady}
                </Badge>
              </div>
              <p className="font-mono text-xs text-foreground/90">
                {inspection.cuda.driverVersion && inspection.cuda.driverCudaVersion
                  ? `Driver ${inspection.cuda.driverVersion} (CUDA ${inspection.cuda.driverCudaVersion})`
                  : inspection.cuda.driverCudaVersion
                    ? `Driver CUDA ${inspection.cuda.driverCudaVersion}`
                    : inspection.cuda.driverVersion
                      ? `Driver ${inspection.cuda.driverVersion} (CUDA —)`
                      : w.driverNotDetected}
                {inspection.cuda.nvccVersion ? ` · nvcc ${inspection.cuda.nvccVersion}` : ""}
              </p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {inspection.cuda.recommendation}
              </p>
              {showCudaInstall && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ConfirmButton
                    size="sm"
                    variant="secondary"
                    disabled={!tauriAvailable || installingId !== null}
                    confirmLabel={t.extra.wizardInstallConfirm}
                    cancelLabel={t.extra.profileCancel}
                    onConfirm={() => onInstallPrereq("cuda")}
                  >
                    {installingId === "cuda" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {installingId === "cuda"
                      ? t.header.installing
                      : `${t.extra.wizardInstallBtn} CUDA`}
                  </ConfirmButton>
                  {installingId === "cuda" && (
                    <Button size="sm" variant="ghost" onClick={onCancelInstall}>
                      <XCircle className="h-3.5 w-3.5" />
                      {t.extra.cancelInstallBtn}
                    </Button>
                  )}
                </div>
              )}
              {installLog.cuda && installLog.cuda.length > 0 && (
                <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-md bg-background p-2 font-mono text-[10px] leading-relaxed text-muted-foreground ring-1 ring-border/50">
                  {installLog.cuda.join("\n")}
                </pre>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            {inspection.suggestions.map((item) => (
              <div
                key={item.id}
                className="space-y-2 rounded-lg border border-border/60 bg-background/50 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusIcon status={item.status} />
                    <span className="text-xs font-medium text-foreground">{item.title}</span>
                  </div>
                  {item.url && (
                    <button
                      type="button"
                      onClick={() => void openExternalUrl(item.url!)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      {w.officialDownload}
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <p className="text-[11px] leading-snug text-muted-foreground">{item.summary}</p>
                {item.command && (
                  <CommandChip command={item.command} onCopied={onCommandCopied} />
                )}
              </div>
            ))}
          </div>

          {doctorReport && (
            <div className="flex items-center justify-between rounded-lg border border-border/70 bg-secondary/20 px-3.5 py-2.5 text-xs">
              <span>{w.doctorResult}</span>
              <Badge variant={doctorReport.ok ? "success" : "destructive"}>
                {doctorReport.ok ? w.envValid : w.envIssues}
              </Badge>
            </div>
          )}
        </>
      )}
    </div>
  );
}

