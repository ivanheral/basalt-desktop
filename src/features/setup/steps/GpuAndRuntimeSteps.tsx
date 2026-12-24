import { Cpu, ExternalLink, HardDrive, MemoryStick, RefreshCw, Stethoscope, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Detector de GPU y hardware
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Analiza tu tarjeta gráfica, VRAM, RAM del sistema y espacio disponible para packs{" "}
            <code className="font-mono">.basalt</code>.
          </p>
        </div>
        <Button variant="secondary" size="sm" disabled={inspecting} onClick={onRescan}>
          <RefreshCw className={`h-3.5 w-3.5 ${inspecting ? "animate-spin" : ""}`} />
          {inspecting ? "Detectando…" : "Volver a detectar"}
        </Button>
      </div>

      {!inspection ? (
        <div className="rounded-lg border border-border/60 bg-background/50 py-10 text-center text-xs text-muted-foreground">
          {inspecting ? "Escaneando GPU, memoria y disco…" : "Pulsa «Volver a detectar» para analizar el equipo."}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2.5">
            {inspection.gpus.length === 0 ? (
              <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4">
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div className="space-y-1">
                  <p className="text-xs font-medium text-foreground">
                    No se detectó ninguna GPU NVIDIA mediante{" "}
                    <code className="font-mono">nvidia-smi</code>
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Basalt requiere una GPU NVIDIA compatible con CUDA 13 (ideal arquitectura Blackwell).
                    Si tienes una tarjeta NVIDIA, instala o actualiza el driver oficial y vuelve a detectar.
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
                        {gpu.archLabel ?? "Arquitectura desconocida"}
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
                      ? "Blackwell lista"
                      : gpu.cudaSupported
                        ? "NVIDIA (no Blackwell)"
                        : "Sin CUDA"}
                  </Badge>
                </div>
              ))
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border/60 bg-background/60 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <MemoryStick className="h-3.5 w-3.5" />
                RAM del sistema
              </div>
              <p className="mt-1.5 font-mono text-sm font-medium text-foreground tabular-nums">
                {inspection.memory.totalMib
                  ? `${(inspection.memory.totalMib / 1024).toFixed(1)} GiB`
                  : "N/D"}
              </p>
              {inspection.memory.availableMib && (
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {(inspection.memory.availableMib / 1024).toFixed(1)} GiB disponibles
                </p>
              )}
            </div>

            <div className="rounded-lg border border-border/60 bg-background/60 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <HardDrive className="h-3.5 w-3.5" />
                Disco destino
              </div>
              <p className="mt-1.5 font-mono text-sm font-medium text-foreground tabular-nums">
                {inspection.disk.freeBytes ? `${formatBytes(inspection.disk.freeBytes)} libres` : "N/D"}
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground" title={inspection.disk.targetPath}>
                {inspection.disk.targetPath}
              </p>
            </div>

            <div className="rounded-lg border border-border/60 bg-background/60 p-3.5">
              <p className="text-[11px] text-muted-foreground">Perfil recomendado</p>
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
  doctorReport,
  doctorRunning,
  onRescan,
  onRunDoctor,
  onCommandCopied,
}: {
  inspection: SystemInspection | null;
  inspecting: boolean;
  hasBasaltExe: boolean;
  doctorReport: DoctorReport | null;
  doctorRunning: boolean;
  onRescan: () => void;
  onRunDoctor: () => void;
  onCommandCopied: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Python, CUDA 13 y dependencias
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Comprobación exacta de qué necesitas instalar o actualizar según tu sistema operativo.
          </p>
        </div>
        <div className="flex gap-1.5">
          {hasBasaltExe && (
            <Button variant="outline" size="sm" disabled={doctorRunning} onClick={onRunDoctor}>
              <Stethoscope className="h-3.5 w-3.5" />
              {doctorRunning ? "Ejecutando…" : "basalt doctor"}
            </Button>
          )}
          <Button variant="secondary" size="sm" disabled={inspecting} onClick={onRescan}>
            <RefreshCw className={`h-3.5 w-3.5 ${inspecting ? "animate-spin" : ""}`} />
            Recomprobar
          </Button>
        </div>
      </div>

      {!inspection ? (
        <div className="rounded-lg border border-border/60 bg-background/50 py-10 text-center text-xs text-muted-foreground">
          {inspecting ? "Analizando Python, driver NVIDIA, cuBLAS 13 y nvcc…" : "Sin datos de análisis todavía."}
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
                      ? "Actualizar"
                      : "Necesario"
                    : "Listo"}
                </Badge>
              </div>
              <p className="font-mono text-xs text-foreground/90">
                {inspection.python.version
                  ? `Python ${inspection.python.version}${inspection.python.isVenv ? " (.venv)" : ""}`
                  : "No detectado"}
              </p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {inspection.python.recommendation}
              </p>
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
                    ? "Sin NVIDIA"
                    : inspection.cuda.needsDriver
                      ? "Driver requerido"
                      : inspection.cuda.needsCuda13
                        ? "cuBLAS 13 faltante"
                        : "Listo"}
                </Badge>
              </div>
              <p className="font-mono text-xs text-foreground/90">
                {inspection.cuda.driverVersion && inspection.cuda.driverCudaVersion
                  ? `Driver ${inspection.cuda.driverVersion} (CUDA ${inspection.cuda.driverCudaVersion})`
                  : inspection.cuda.driverCudaVersion
                    ? `Driver CUDA ${inspection.cuda.driverCudaVersion}`
                    : inspection.cuda.driverVersion
                      ? `Driver ${inspection.cuda.driverVersion} (CUDA N/D)`
                      : "Driver no detectado"}
                {inspection.cuda.nvccVersion ? ` · nvcc ${inspection.cuda.nvccVersion}` : ""}
              </p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {inspection.cuda.recommendation}
              </p>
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
                      Descarga oficial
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
              <span>
                Resultado de <code className="font-mono">basalt doctor</code>:
              </span>
              <Badge variant={doctorReport.ok ? "success" : "destructive"}>
                {doctorReport.ok ? "Entorno validado" : "Con incidencias"}
              </Badge>
            </div>
          )}
        </>
      )}
    </div>
  );
}

