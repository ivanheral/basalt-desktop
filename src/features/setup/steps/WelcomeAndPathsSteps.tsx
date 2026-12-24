import { AlertTriangle, ExternalLink, FolderPlus, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { Select } from "@/components/ui/select";
import { LOCALE_OPTIONS, type Locale } from "@/i18n/translations";
import { useI18n } from "@/i18n/useI18n";
import { openExternalUrl } from "@/lib/tauri";
import { isWindowsPlatform, pathsEqual } from "@/lib/utils";
import { formatBytes } from "@/schemas/basaltConfig";
import type { SystemInspection } from "@/types/config";
import type { WizardFormState } from "./shared";

function osDisplayName(os: string): string {
  if (os === "windows") return "Windows";
  if (os === "macos") return "macOS";
  if (os === "linux") return "Linux";
  return os;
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
          placeholder={
            inspection?.defaultInstallRoot ||
            (isWindowsPlatform() ? "C:\\Users\\...\\basalt" : "~/basalt")
          }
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
                    const selected = pathsEqual(exe, form.basaltExecutable);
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

