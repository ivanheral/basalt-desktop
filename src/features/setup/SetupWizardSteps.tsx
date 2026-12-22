import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  FolderPlus,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Search,
  Star,
  Stethoscope,
  Terminal,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { LOCALE_OPTIONS, type Locale } from "@/i18n/translations";
import { useI18n } from "@/i18n/useI18n";
import { openExternalUrl } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { formatBytes } from "@/schemas/basaltConfig";
import type {
  DetectedAgent,
  DoctorReport,
  ProfileRecord,
  SystemInspection,
} from "@/types/config";

export interface WizardFormState {
  installRoot: string;
  basaltExecutable: string;
  modelsDir: string;
  pythonPath: string;
  probeExecutable: string;
  profileId: string;
  host: string;
  port: number;
  minimizeToTray: boolean;
  markFavorite: boolean;
}

function osDisplayName(os: string): string {
  if (os === "windows") return "Windows";
  if (os === "macos") return "macOS";
  if (os === "linux") return "Linux";
  return os;
}

function StatusIcon({ status }: { status: string }) {
  if (status === "ok") return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />;
  if (status === "warn") return <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />;
  return <XCircle className="h-4 w-4 shrink-0 text-destructive" />;
}

function CommandChip({ command, onCopied }: { command: string; onCopied: () => void }) {
  const { copied, copy } = useCopyFeedback();
  return (
    <div className="flex items-center gap-2 rounded-md bg-[#08090c] px-2.5 py-1.5 ring-1 ring-border/70">
      <Terminal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-foreground/90">
        {command}
      </code>
      <button
        type="button"
        onClick={() => {
          void copy(command).then((ok) => {
            if (ok) onCopied();
          });
        }}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        aria-label="Copiar comando"
      >
        {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

export function WelcomeStep({
  inspection,
  tauriAvailable,
  appVersion,
}: {
  inspection: SystemInspection | null;
  tauriAvailable: boolean;
  appVersion: string;
}) {
  const { locale, t, setLocale } = useI18n();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Badge variant="outline" className="font-mono text-[10px]">
            {t.wizard.welcomeBadge} · v{appVersion}
          </Badge>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.wizard.welcomeTitle}
          </h2>
          <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
            {t.wizard.welcomeDesc}
          </p>
        </div>

        <div className="w-44 space-y-1.5">
          <Label htmlFor="wiz-language">{t.wizard.languageLabel}</Label>
          <Select
            id="wiz-language"
            value={locale}
            onChange={(e) => void setLocale(e.target.value as Locale)}
          >
            {LOCALE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border/70 bg-background/60 p-3.5">
          <p className="text-[11px] text-muted-foreground">{t.wizard.platform}</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {inspection ? `${osDisplayName(inspection.os)} · ${inspection.arch}` : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-border/70 bg-background/60 p-3.5">
          <p className="text-[11px] text-muted-foreground">{t.wizard.cpuThreads}</p>
          <p className="mt-1 font-mono text-sm font-medium text-foreground tabular-nums">
            {inspection ? `${inspection.cpuThreads}` : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-border/70 bg-background/60 p-3.5">
          <p className="text-[11px] text-muted-foreground">{t.wizard.runtime}</p>
          <p className="mt-1 text-sm font-medium text-foreground">
            {tauriAvailable ? t.wizard.desktopRuntime : t.wizard.browserPreview}
          </p>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {[
          [t.extra.wizardCard1Title, t.extra.wizardCard1Desc],
          [t.extra.wizardCard2Title, t.extra.wizardCard2Desc],
          [t.extra.wizardCard3Title, t.extra.wizardCard3Desc],
          [t.extra.wizardCard4Title, t.extra.wizardCard4Desc],
        ].map(([title, desc]) => (
          <div
            key={title}
            className="rounded-lg border border-border/50 bg-secondary/20 px-3.5 py-3"
          >
            <p className="text-xs font-medium text-foreground">{title}</p>
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{desc}</p>
          </div>
        ))}
      </div>

      {!tauriAvailable && (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{t.extra.wizardPreviewNote}</p>
        </div>
      )}
    </div>
  );
}

export function PathsStep({
  form,
  inspection,
  detectedExecutables,
  modelsCount,
  onChange,
  onBrowseDir,
  onBrowseFile,
  onAutoDetect,
  onCreateWorkspace,
}: {
  form: WizardFormState;
  inspection: SystemInspection | null;
  detectedExecutables: string[];
  modelsCount: number;
  onChange: (patch: Partial<WizardFormState>) => void;
  onBrowseDir: (field: "installRoot" | "modelsDir", title: string) => void;
  onBrowseFile: (
    field: "basaltExecutable" | "pythonPath" | "probeExecutable",
    title: string,
  ) => void;
  onAutoDetect: () => void;
  onCreateWorkspace: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            Ruta de instalación y workspace
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Define dónde se guardarán tus modelos <code className="font-mono">.basalt</code>,
            configuraciones y el binario de Basalt.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onAutoDetect}>
          <Search className="h-3.5 w-3.5" />
          Autodetectar rutas
        </Button>
      </div>

      <div className="grid gap-4">
        <PathField
          id="wiz-install-root"
          label="Carpeta base de instalación / workspace"
          value={form.installRoot}
          placeholder={inspection?.defaultInstallRoot || "C:\\Users\\...\\basalt"}
          browseTitle="Seleccionar carpeta base"
          onChange={(v) => onChange({ installRoot: v })}
          onBrowse={() =>
            onBrowseDir("installRoot", "Seleccionar carpeta base del workspace Basalt")
          }
          extraAction={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              disabled={!form.installRoot.trim()}
              onClick={onCreateWorkspace}
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Crear carpetas
            </Button>
          }
          hint={
            <p className="text-[11px] text-muted-foreground">
              Crea las subcarpetas <code className="font-mono">models/</code> y{" "}
              <code className="font-mono">configs/</code> sin sobrescribir archivos existentes.
              {inspection?.disk.freeBytes ? (
                <span className="ml-1.5 font-mono text-foreground/85 tabular-nums">
                  Espacio libre: {formatBytes(inspection.disk.freeBytes)}
                </span>
              ) : null}
            </p>
          }
        />

        <PathField
          id="wiz-models-dir"
          label={
            <>
              Carpeta de modelos <code className="font-mono">.basalt</code>
              {modelsCount > 0 && (
                <span className="ml-2 font-mono text-[11px] font-normal text-success">
                  {modelsCount} detectado(s)
                </span>
              )}
            </>
          }
          value={form.modelsDir}
          placeholder="Vacío = <workspace>/models"
          browseTitle="Seleccionar carpeta de modelos"
          onChange={(v) => onChange({ modelsDir: v })}
          onBrowse={() => onBrowseDir("modelsDir", "Seleccionar carpeta de modelos .basalt")}
        />

        <PathField
          id="wiz-basalt-exe"
          label={
            <>
              Ejecutable del motor Basalt (<code className="font-mono">basalt</code> /{" "}
              <code className="font-mono">basalt.exe</code>)
            </>
          }
          value={form.basaltExecutable}
          placeholder=".../basalt/bin/basalt(.exe)"
          browseTitle="Seleccionar ejecutable Basalt"
          onChange={(v) => onChange({ basaltExecutable: v })}
          onBrowse={() => onBrowseFile("basaltExecutable", "Seleccionar ejecutable basalt")}
          hint={
            <>
              {detectedExecutables.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {detectedExecutables.map((exe) => {
                    const selected = exe.toLowerCase() === form.basaltExecutable.toLowerCase();
                    return (
                      <button
                        key={exe}
                        type="button"
                        onClick={() => onChange({ basaltExecutable: exe })}
                        className={`cursor-pointer rounded px-2 py-0.5 font-mono text-[10px] transition-colors ${
                          selected
                            ? "bg-foreground text-background"
                            : "bg-secondary/70 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {exe}
                      </button>
                    );
                  })}
                </div>
              )}
              {!form.basaltExecutable.trim() && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-secondary/20 px-3 py-2 text-[11px] text-muted-foreground">
                  <span>
                    Puedes continuar sin él y descargarlo o añadirlo después en Entorno y Doctor.
                  </span>
                  <button
                    type="button"
                    onClick={() => void openExternalUrl("https://github.com/jesdga95/basalt")}
                    className="inline-flex cursor-pointer items-center gap-1 font-medium text-foreground hover:underline"
                  >
                    Abrir Basalt en GitHub
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              )}
            </>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <PathField
            id="wiz-python-path"
            label="Python (.venv / uv, opcional)"
            value={form.pythonPath}
            placeholder="Autodetectado en el siguiente paso"
            browseTitle="Seleccionar intérprete Python"
            onChange={(v) => onChange({ pythonPath: v })}
            onBrowse={() =>
              onBrowseFile("pythonPath", "Seleccionar intérprete Python (.venv / uv)")
            }
          />
          <PathField
            id="wiz-probe-exe"
            label={
              <>
                <code className="font-mono">basalt-probe</code> (opcional)
              </>
            }
            value={form.probeExecutable}
            placeholder="Se busca junto a basalt y PATH"
            browseTitle="Seleccionar basalt-probe"
            onChange={(v) => onChange({ probeExecutable: v })}
            onBrowse={() => onBrowseFile("probeExecutable", "Seleccionar basalt-probe")}
          />
        </div>
      </div>
    </div>
  );
}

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
                {inspection.cuda.driverCudaVersion
                  ? `Driver CUDA ${inspection.cuda.driverCudaVersion}`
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

export function PreferencesStep({
  form,
  profiles,
  recommendedProfileId,
  agents,
  onChange,
}: {
  form: WizardFormState;
  profiles: ProfileRecord[];
  recommendedProfileId?: string;
  agents: DetectedAgent[];
  onChange: (patch: Partial<WizardFormState>) => void;
}) {
  const installedAgents = agents.filter((a) => a.installed);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Perfil inicial y preferencias
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Elige la configuración de partida, dirección de red y comportamiento en segundo plano.
        </p>
      </div>

      {profiles.length > 0 && (
        <div className="space-y-2">
          <Label>Perfil inicial</Label>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {profiles.map((profile) => {
              const selected = form.profileId === profile.id;
              const isRecommended = profile.id === recommendedProfileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => onChange({ profileId: profile.id })}
                  className={`cursor-pointer rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? "border-brand/80 bg-brand/10"
                      : "border-border/70 bg-background/50 hover:border-border"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-medium text-foreground">
                      {profile.name}
                    </span>
                    {isRecommended && (
                      <Badge variant="success" className="text-[10px]">
                        Sugerido
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                    {profile.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wiz-host">Host del servidor local</Label>
          <Input
            id="wiz-host"
            className="font-mono text-xs"
            value={form.host}
            onChange={(e) => onChange({ host: e.target.value })}
          />
          {form.host.trim() === "0.0.0.0" && (
            <p className="text-[11px] text-warning">
              Si expones 0.0.0.0 añade <code className="font-mono">--api-key</code> en Avanzado
              antes de lanzar.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wiz-port">Puerto HTTP</Label>
          <Input
            id="wiz-port"
            type="number"
            min={1}
            max={65535}
            className="font-mono text-xs tabular-nums"
            value={form.port}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              if (Number.isFinite(n) && n >= 1 && n <= 65535) onChange({ port: n });
            }}
          />
        </div>
      </div>

      <div className="divide-y divide-border/50 rounded-lg border border-border/70 bg-background/50">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs font-medium text-foreground">Minimizar a la bandeja del sistema</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Al cerrar la ventana, Basalt sigue ejecutándose en segundo plano.
            </p>
          </div>
          <Switch
            checked={form.minimizeToTray}
            onCheckedChange={(checked) => onChange({ minimizeToTray: checked })}
            aria-label="Minimizar a la bandeja del sistema"
          />
        </div>

        {form.profileId && (
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="flex items-center gap-2">
              <Star className="h-3.5 w-3.5 text-brand" />
              <div>
                <p className="text-xs font-medium text-foreground">Fijar perfil en ★ Favoritos</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Aparecerá en la barra superior para cambiar en 1 clic.
                </p>
              </div>
            </div>
            <Switch
              checked={form.markFavorite}
              onCheckedChange={(checked) => onChange({ markFavorite: checked })}
              aria-label="Fijar perfil en favoritos"
            />
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border/60 bg-background/50 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
          <Bot className="h-3.5 w-3.5 text-muted-foreground" />
          Agentes de programación detectados ({installedAgents.length})
        </div>
        {installedAgents.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {installedAgents.map((agent) => (
              <Badge key={agent.id} variant="secondary" className="text-[10px]">
                {agent.name}
              </Badge>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-muted-foreground">
            Podrás conectar Claude Code, OpenCode, Hermes, Codex, Aider y más desde la pestaña Agentes.
          </p>
        )}
      </div>
    </div>
  );
}

export function SummaryStep({
  form,
  inspection,
  profiles,
}: {
  form: WizardFormState;
  inspection: SystemInspection | null;
  profiles: ProfileRecord[];
}) {
  const activeProfile = profiles.find((p) => p.id === form.profileId);

  const sep =
    inspection?.os === "windows" || form.installRoot.includes("\\") ? "\\" : "/";

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    {
      label: "Workspace base",
      value: form.installRoot || "(sin definir)",
      mono: true,
    },
    {
      label: "Carpeta de modelos",
      value:
        form.modelsDir ||
        (form.installRoot ? `${form.installRoot.replace(/[\\/]+$/, "")}${sep}models` : "(sin definir)"),
      mono: true,
    },
    {
      label: "Ejecutable Basalt",
      value: form.basaltExecutable || "Pendiente de seleccionar",
      mono: Boolean(form.basaltExecutable),
    },
    {
      label: "GPU detectada",
      value: inspection?.gpus[0]?.name ?? "No detectada",
    },
    {
      label: "Python / CUDA 13",
      value: inspection
        ? `${inspection.python.found ? `Python ${inspection.python.version}` : "Python pendiente"} · ${
            inspection.cuda.cublas13Ready
              ? "cuBLAS 13 OK"
              : inspection.hasNvidiaGpu
                ? "CUDA 13 pendiente"
                : "Sin GPU NVIDIA"
          }`
        : "Sin comprobar",
    },
    {
      label: "Perfil y endpoint",
      value: `${activeProfile?.name ?? "Por defecto"} · http://${form.host}:${form.port}`,
      mono: true,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Todo listo para empezar
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Revisa tu configuración inicial. Siempre podrás volver a abrir este asistente desde{" "}
          <span className="text-foreground">Entorno y Doctor → Asistente inicial</span>.
        </p>
      </div>

      <div className="divide-y divide-border/50 rounded-lg border border-border/70 bg-background/60">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
            <span className="text-muted-foreground">{row.label}</span>
            <span
              className={`max-w-[65%] truncate text-right font-medium text-foreground ${
                row.mono ? "font-mono text-[11px]" : ""
              }`}
              title={row.value}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-brand/25 bg-brand/10 px-4 py-3 text-[11px] leading-relaxed text-foreground/90">
        Si todavía no tienes un modelo <code className="font-mono">.basalt</code>, pulsa{" "}
        <strong>Guardar e ir a Modelos HF</strong> para descargarlo directamente desde Hugging Face
        con reanudación automática.
      </div>
    </div>
  );
}
