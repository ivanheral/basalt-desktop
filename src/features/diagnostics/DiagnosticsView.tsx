import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FolderOpen,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { pickDirectory, pickFile } from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";

export function DiagnosticsView() {
  const settings = useBasaltStore((s) => s.settings);
  const updateSettingsLocal = useBasaltStore((s) => s.updateSettingsLocal);
  const persistSettings = useBasaltStore((s) => s.persistSettings);
  const setMinimizeToTray = useBasaltStore((s) => s.setMinimizeToTray);
  const detectEnvironment = useBasaltStore((s) => s.detectEnvironment);
  const refreshModels = useBasaltStore((s) => s.refreshModels);
  const models = useBasaltStore((s) => s.models);
  const detectedExecutables = useBasaltStore((s) => s.detectedExecutables);
  const doctorReport = useBasaltStore((s) => s.doctorReport);
  const doctorRunning = useBasaltStore((s) => s.doctorRunning);
  const runDoctor = useBasaltStore((s) => s.runDoctor);
  const probeResult = useBasaltStore((s) => s.probeResult);
  const probeRunning = useBasaltStore((s) => s.probeRunning);
  const runProbe = useBasaltStore((s) => s.runProbe);
  const supportedFlags = useBasaltStore((s) => s.supportedFlags);
  const fetchSupportedFlags = useBasaltStore((s) => s.fetchSupportedFlags);
  const runConfigCheck = useBasaltStore((s) => s.runConfigCheck);

  const handleBrowseExecutable = async (field: "basaltExecutable" | "probeExecutable") => {
    const picked = await pickFile({
      title:
        field === "basaltExecutable"
          ? "Seleccionar ejecutable basalt"
          : "Seleccionar ejecutable basalt-probe",
    });
    if (picked) {
      updateSettingsLocal({ [field]: picked });
      await persistSettings({ [field]: picked });
    }
  };

  const handleBrowseModelsDir = async () => {
    const picked = await pickDirectory("Seleccionar carpeta de modelos .basalt");
    if (picked) {
      updateSettingsLocal({ modelsDir: picked });
      await persistSettings({ modelsDir: picked });
      await refreshModels(picked);
    }
  };

  const handleBrowsePython = async () => {
    const picked = await pickFile({ title: "Seleccionar intérprete Python (.venv / uv)" });
    if (picked) {
      updateSettingsLocal({ pythonPath: picked });
      await persistSettings({ pythonPath: picked });
    }
  };

  const renderCheckIcon = (status: string) => {
    if (status === "ok") return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />;
    if (status === "warn") return <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />;
    return <XCircle className="h-4 w-4 shrink-0 text-destructive" />;
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle className="text-base">Rutas del entorno local</CardTitle>
            <CardDescription>
              Basalt GUI detecta tu instalación automáticamente o te permite elegir cada ruta manualmente.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void detectEnvironment()}>
              <Search className="h-3.5 w-3.5" />
              Autodetectar
            </Button>
            <Button size="sm" onClick={() => void persistSettings()}>
              Guardar rutas
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="env-basalt">Ejecutable Basalt (`basalt` / `basalt.exe`)</Label>
            <div className="flex gap-2">
              <Input
                id="env-basalt"
                className="font-mono text-xs"
                placeholder=".../basalt/bin/basalt(.exe)"
                value={settings.basaltExecutable}
                onChange={(e) => updateSettingsLocal({ basaltExecutable: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Examinar ejecutable"
                onClick={() => void handleBrowseExecutable("basaltExecutable")}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="env-models">
              Carpeta de modelos `.basalt`
              {models.length > 0 && (
                <span className="ml-2 font-mono text-muted-foreground">
                  ({models.length} detectados)
                </span>
              )}
            </Label>
            <div className="flex gap-2">
              <Input
                id="env-models"
                className="font-mono text-xs"
                placeholder=".../basalt/models"
                value={settings.modelsDir}
                onChange={(e) => updateSettingsLocal({ modelsDir: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Examinar carpeta"
                onClick={() => void handleBrowseModelsDir()}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Reescanear modelos"
                onClick={() => void refreshModels()}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="env-python">Intérprete Python (`.venv` / `uv`)</Label>
            <div className="flex gap-2">
              <Input
                id="env-python"
                className="font-mono text-xs"
                placeholder=".../basalt/.venv/..."
                value={settings.pythonPath}
                onChange={(e) => updateSettingsLocal({ pythonPath: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Examinar Python"
                onClick={() => void handleBrowsePython()}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="env-probe">Ejecutable opcional `basalt-probe`</Label>
            <div className="flex gap-2">
              <Input
                id="env-probe"
                className="font-mono text-xs"
                placeholder="Opcional (se busca junto a basalt y en PATH)"
                value={settings.probeExecutable}
                onChange={(e) => updateSettingsLocal({ probeExecutable: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Examinar basalt-probe"
                onClick={() => void handleBrowseExecutable("probeExecutable")}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-4 py-3 md:col-span-2">
            <div>
              <p className="text-xs font-medium">Minimizar a la bandeja del sistema</p>
              <p className="text-xs text-muted-foreground">
                Al cerrar la ventana, Basalt sigue ejecutándose en segundo plano y puedes controlarlo desde el icono del tray.
              </p>
            </div>
            <Switch
              checked={settings.minimizeToTray}
              onCheckedChange={(checked) => void setMinimizeToTray(checked)}
              aria-label="Minimizar a la bandeja del sistema"
            />
          </div>

          {detectedExecutables.length > 1 && (
            <div className="space-y-2 md:col-span-2">
              <Label>Binarios de Basalt detectados ({detectedExecutables.length})</Label>
              <div className="flex flex-wrap gap-1.5">
                {detectedExecutables.map((exe) => {
                  const selected = exe.toLowerCase() === settings.basaltExecutable.toLowerCase();
                  return (
                    <Button
                      key={exe}
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      className="font-mono text-[11px]"
                      onClick={() => {
                        updateSettingsLocal({ basaltExecutable: exe });
                        void persistSettings({ basaltExecutable: exe });
                      }}
                    >
                      {exe}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Stethoscope className="h-4 w-4 text-primary" />
                Diagnóstico (`basalt doctor`)
              </CardTitle>
              <CardDescription>
                Comprueba GPU Blackwell, driver NVIDIA, runtime CUDA 13 / cuBLAS, Python, RAM y espacio en disco.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void runConfigCheck()}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                config check
              </Button>
              <Button
                size="sm"
                disabled={doctorRunning}
                onClick={() => void runDoctor()}
              >
                <Stethoscope className="h-3.5 w-3.5" />
                {doctorRunning ? "Ejecutando…" : "Ejecutar doctor"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!doctorReport ? (
              <div className="rounded-md border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                Pulsa <strong>Ejecutar doctor</strong> para analizar tu entorno con el binario de Basalt.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={doctorReport.ok ? "success" : "destructive"}>
                    {doctorReport.ok ? "Entorno listo" : "Se encontraron incidencias"}
                  </Badge>
                  <Badge variant="outline" className="font-mono">
                    {doctorReport.usedJson ? "JSON schema v" + (doctorReport.schema ?? 1) : "Salida de texto"}
                  </Badge>
                  {doctorReport.exitCode !== null && (
                    <Badge variant="outline" className="font-mono">
                      exit {doctorReport.exitCode}
                    </Badge>
                  )}
                </div>

                {(doctorReport.gpus.length > 0 || doctorReport.driver || doctorReport.cuda || doctorReport.ram || doctorReport.disk) && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {doctorReport.gpus.map((gpu) => (
                      <div key={gpu.index} className="rounded-md border border-border bg-muted/30 p-3">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span>GPU {gpu.index}: {gpu.name}</span>
                          {gpu.arch && <Badge variant="secondary" className="font-mono">sm_{gpu.arch.replace(".", "")}</Badge>}
                        </div>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">
                          VRAM: {gpu.vramMib ? `${(gpu.vramMib / 1024).toFixed(1)} GiB` : "N/D"}
                        </p>
                      </div>
                    ))}
                    {doctorReport.driver && (
                      <div className="rounded-md border border-border bg-muted/30 p-3">
                        <p className="text-xs font-medium">Driver NVIDIA / CUDA</p>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">
                          {doctorReport.driver.name ?? "N/D"} · CUDA {doctorReport.driver.cuda ?? "N/D"}
                        </p>
                        {doctorReport.cuda?.cublas && (
                          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground" title={doctorReport.cuda.cublas.path ?? ""}>
                            cuBLAS {doctorReport.cuda.cublas.found ? "OK" : "NO"} · {doctorReport.cuda.cublas.version ?? "N/D"}
                          </p>
                        )}
                      </div>
                    )}
                    {doctorReport.ram && (
                      <div className="flex items-start gap-2 rounded-md border border-border bg-muted/30 p-3">
                        <MemoryStick className="mt-0.5 h-4 w-4 text-primary" />
                        <div>
                          <p className="text-xs font-medium">Memoria RAM</p>
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                            {doctorReport.ram.availableMib ? `${(doctorReport.ram.availableMib / 1024).toFixed(1)} GiB libres` : "N/D"}
                            {doctorReport.ram.totalMib ? ` / ${(doctorReport.ram.totalMib / 1024).toFixed(1)} GiB` : ""}
                          </p>
                        </div>
                      </div>
                    )}
                    {doctorReport.disk && (
                      <div className="flex items-start gap-2 rounded-md border border-border bg-muted/30 p-3">
                        <HardDrive className="mt-0.5 h-4 w-4 text-primary" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium">Disco de modelos</p>
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                            {doctorReport.disk.freeBytes ? `${formatBytes(doctorReport.disk.freeBytes)} libres` : "N/D"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  {doctorReport.checks.map((check) => (
                    <div
                      key={`${check.id}-${check.message.slice(0, 12)}`}
                      className="flex items-start gap-2.5 rounded-md border border-border bg-background/50 px-3 py-2 text-xs"
                    >
                      {renderCheckIcon(check.status)}
                      <div className="min-w-0 flex-1">
                        <span className="mr-2 font-mono text-[11px] uppercase text-muted-foreground">
                          {check.id}
                        </span>
                        <span className="break-words text-foreground/90">{check.message}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {doctorReport.rawOutput && (
                  <details className="rounded-md border border-border bg-background/40 p-3">
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                      Ver salida sin procesar
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto font-mono text-[11px] text-muted-foreground whitespace-pre-wrap">
                      {doctorReport.rawOutput}
                    </pre>
                  </details>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4 text-primary" />
                Auto-tuning CPU
              </CardTitle>
              <CardDescription>
                Ejecuta `basalt-probe` (si está instalado) para sugerir y aplicar `--pool-workers`.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                variant="secondary"
                disabled={probeRunning}
                onClick={() => void runProbe(true)}
              >
                <Sparkles className="h-4 w-4" />
                {probeRunning ? "Analizando CPU…" : "Ejecutar basalt-probe"}
              </Button>
              {probeResult && (
                <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <Badge variant={probeResult.suggestedPoolWorkers ? "success" : "warning"}>
                      {probeResult.found ? "Ejecutado" : "No encontrado"}
                    </Badge>
                    {probeResult.suggestedPoolWorkers && (
                      <span className="font-mono text-primary">
                        --pool-workers {probeResult.suggestedPoolWorkers}
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">{probeResult.message}</p>
                  {probeResult.rawOutput && (
                    <pre className="max-h-32 overflow-auto font-mono text-[10px] text-muted-foreground whitespace-pre-wrap">
                      {probeResult.rawOutput}
                    </pre>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Flags de tu binario</CardTitle>
              <CardDescription>
                Consulta `basalt --list-flags` para inspeccionar qué opciones soporta exactamente tu build.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                variant="outline"
                size="sm"
                onClick={() => void fetchSupportedFlags()}
              >
                Consultar --list-flags
              </Button>
              {supportedFlags.length > 0 && (
                <div className="max-h-44 overflow-auto rounded-md border border-border bg-background/50 p-2 font-mono text-[11px] text-muted-foreground">
                  {supportedFlags.map((flag) => (
                    <div key={flag}>{flag}</div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
