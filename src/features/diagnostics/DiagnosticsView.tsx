import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Cpu,
  ExternalLink,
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
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { LOCALE_OPTIONS, type Locale } from "@/i18n/translations";
import { useI18n } from "@/i18n/useI18n";
import { openExternalUrl, pickDirectory, pickFile } from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";

export function DiagnosticsView() {
  const { locale, t, setLocale } = useI18n();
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
  const openWizard = useBasaltStore((s) => s.openWizard);
  const updateInfo = useBasaltStore((s) => s.updateInfo);
  const updateChecking = useBasaltStore((s) => s.updateChecking);
  const updateProgress = useBasaltStore((s) => s.updateProgress);
  const updatingBasalt = useBasaltStore((s) => s.updatingBasalt);
  const checkForBasaltUpdate = useBasaltStore((s) => s.checkForBasaltUpdate);
  const desktopUpdateInfo = useBasaltStore((s) => s.desktopUpdateInfo);
  const desktopUpdateChecking = useBasaltStore((s) => s.desktopUpdateChecking);
  const checkForDesktopUpdate = useBasaltStore((s) => s.checkForDesktopUpdate);
  const installBasaltUpdate = useBasaltStore((s) => s.installBasaltUpdate);
  const serverRunning = useBasaltStore((s) => s.serverSnapshot.pid !== null);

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
    if (status === "ok") return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />;
    if (status === "warn") return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />;
    return <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />;
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>{t.diagnostics.routesTitle}</CardTitle>
            <CardDescription className="mt-1">
              {t.diagnostics.routesDesc}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={openWizard}>
              <Sparkles className="h-3.5 w-3.5" />
              {t.diagnostics.wizardBtn}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void detectEnvironment()}>
              <Search className="h-3.5 w-3.5" />
              {t.diagnostics.autoDetect}
            </Button>
            <Button size="sm" onClick={() => void persistSettings()}>
              {t.diagnostics.savePaths}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-x-5 gap-y-4 md:grid-cols-2">
          <PathField
            id="env-basalt"
            label={t.extra.diagExeLabel}
            value={settings.basaltExecutable}
            placeholder=".../basalt/bin/basalt(.exe)"
            browseTitle={t.extra.diagExeLabel}
            onChange={(v) => updateSettingsLocal({ basaltExecutable: v })}
            onBrowse={() => void handleBrowseExecutable("basaltExecutable")}
          />

          <PathField
            id="env-models"
            label={
              <>
                {t.extra.diagModelsLabel}
                {models.length > 0 && (
                  <span className="ml-1.5 font-mono text-[11px] font-normal text-muted-foreground tabular-nums">
                    {models.length}
                  </span>
                )}
              </>
            }
            value={settings.modelsDir}
            placeholder=".../basalt/models"
            browseTitle={t.extra.diagModelsLabel}
            onChange={(v) => updateSettingsLocal({ modelsDir: v })}
            onBrowse={() => void handleBrowseModelsDir()}
            extraAction={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Reescanear modelos"
                onClick={() => void refreshModels()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            }
          />

          <PathField
            id="env-python"
            label={t.extra.diagPythonLabel}
            value={settings.pythonPath}
            placeholder=".../basalt/.venv/..."
            browseTitle={t.extra.diagPythonLabel}
            onChange={(v) => updateSettingsLocal({ pythonPath: v })}
            onBrowse={() => void handleBrowsePython()}
          />

          <PathField
            id="env-probe"
            label={t.extra.diagProbeLabel}
            value={settings.probeExecutable}
            placeholder={t.extra.diagProbePh}
            browseTitle={t.extra.diagProbeLabel}
            onChange={(v) => updateSettingsLocal({ probeExecutable: v })}
            onBrowse={() => void handleBrowseExecutable("probeExecutable")}
          />

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/50 pt-4 md:col-span-2">
            <div>
              <p className="text-xs font-medium text-foreground">{t.diagnostics.languageTitle}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {t.diagnostics.languageDesc}
              </p>
            </div>
            <Select
              aria-label={t.diagnostics.languageTitle}
              className="w-44 text-xs"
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

          <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-4 md:col-span-2">
            <div>
              <p className="text-xs font-medium text-foreground">{t.diagnostics.trayTitle}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {t.diagnostics.trayDesc}
              </p>
            </div>
            <Switch
              checked={settings.minimizeToTray}
              onCheckedChange={(checked) => void setMinimizeToTray(checked)}
              aria-label="Minimizar a la bandeja del sistema"
            />
          </div>

          {detectedExecutables.length > 1 && (
            <div className="space-y-2 border-t border-border/50 pt-4 md:col-span-2">
              <Label>{t.extra.diagBinaries} ({detectedExecutables.length})</Label>
              <div className="flex flex-wrap gap-1.5">
                {detectedExecutables.map((exe) => {
                  const selected = exe.toLowerCase() === settings.basaltExecutable.toLowerCase();
                  return (
                    <Button
                      key={exe}
                      size="sm"
                      variant={selected ? "default" : "ghost"}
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

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Stethoscope className="h-3.5 w-3.5 text-muted-foreground" />
                {t.diagnostics.doctorTitle}
              </CardTitle>
              <CardDescription className="mt-1">
                {t.extra.diagDoctorDesc}
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => void runConfigCheck()}>
                <ShieldCheck className="h-3.5 w-3.5" />
                config check
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={doctorRunning}
                onClick={() => void runDoctor()}
              >
                <Stethoscope className="h-3.5 w-3.5" />
                {doctorRunning ? "…" : t.diagnostics.runDoctor}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!doctorReport ? (
              <p className="border-t border-border/50 py-8 text-center text-xs text-muted-foreground">
                {t.extra.diagDoctorEmptyPrefix}{" "}
                <span className="text-foreground">{t.diagnostics.runDoctor}</span>{" "}
                {t.extra.diagDoctorEmptySuffix}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-4">
                  <Badge variant={doctorReport.ok ? "success" : "destructive"}>
                    {doctorReport.ok ? t.extra.diagEnvReady : t.extra.diagHasIssues}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {doctorReport.usedJson
                      ? `JSON v${doctorReport.schema ?? 1}`
                      : "texto"}
                    {doctorReport.exitCode !== null ? ` · exit ${doctorReport.exitCode}` : ""}
                  </span>
                </div>

                {(doctorReport.gpus.length > 0 || doctorReport.driver || doctorReport.cuda || doctorReport.ram || doctorReport.disk) && (
                  <div className="grid gap-x-6 gap-y-3 border-t border-border/50 pt-4 sm:grid-cols-2">
                    {doctorReport.gpus.map((gpu) => (
                      <div key={gpu.index} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-xs font-medium">
                          <span className="truncate">
                            GPU {gpu.index}: {gpu.name}
                          </span>
                          {gpu.arch && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              sm_{gpu.arch.replace(".", "")}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-muted-foreground tabular-nums">
                          VRAM {gpu.vramMib ? `${(gpu.vramMib / 1024).toFixed(1)} GiB` : "N/D"}
                        </p>
                      </div>
                    ))}
                    {doctorReport.driver && (
                      <div className="space-y-0.5">
                        <p className="text-xs font-medium">Driver / CUDA</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {doctorReport.driver.name ?? "N/D"} · CUDA {doctorReport.driver.cuda ?? "N/D"}
                        </p>
                        {doctorReport.cuda?.cublas && (
                          <p
                            className="truncate font-mono text-[11px] text-muted-foreground/80"
                            title={doctorReport.cuda.cublas.path ?? ""}
                          >
                            cuBLAS {doctorReport.cuda.cublas.found ? "OK" : "NO"} · {doctorReport.cuda.cublas.version ?? "N/D"}
                          </p>
                        )}
                      </div>
                    )}
                    {doctorReport.ram && (
                      <div className="flex items-start gap-2">
                        <MemoryStick className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                        <div>
                          <p className="text-xs font-medium">RAM</p>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">
                            {doctorReport.ram.availableMib ? `${(doctorReport.ram.availableMib / 1024).toFixed(1)} GiB libres` : "N/D"}
                            {doctorReport.ram.totalMib ? ` / ${(doctorReport.ram.totalMib / 1024).toFixed(1)} GiB` : ""}
                          </p>
                        </div>
                      </div>
                    )}
                    {doctorReport.disk && (
                      <div className="flex items-start gap-2">
                        <HardDrive className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium">Disco</p>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">
                            {doctorReport.disk.freeBytes ? `${formatBytes(doctorReport.disk.freeBytes)} libres` : "N/D"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="divide-y divide-border/40 border-t border-border/50">
                  {doctorReport.checks.map((check, idx) => (
                    <div
                      key={`${check.id}-${idx}`}
                      className="flex items-start gap-2.5 py-2 text-xs"
                    >
                      <span className="mt-0.5">{renderCheckIcon(check.status)}</span>
                      <div className="min-w-0 flex-1">
                        <span className="mr-2 font-mono text-[10px] uppercase text-muted-foreground">
                          {check.id}
                        </span>
                        <span className="break-words text-foreground/85">{check.message}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {doctorReport.rawOutput && (
                  <details className="border-t border-border/50 pt-3">
                    <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                      {t.extra.diagRawOutput}
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto rounded-lg bg-[#08090c] p-3 font-mono text-[11px] text-muted-foreground whitespace-pre-wrap">
                      {doctorReport.rawOutput}
                    </pre>
                  </details>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <ArrowUpCircle className="h-3.5 w-3.5 text-muted-foreground" />
                  {t.diagnostics.updateTitle}
                </CardTitle>
                {updateInfo && (
                  <Badge variant={updateInfo.updateAvailable ? "warning" : "success"}>
                    {updateInfo.updateAvailable
                      ? updateInfo.latestTag
                      : t.diagnostics.updateUpToDate}
                  </Badge>
                )}
              </div>
              <CardDescription>
                <code className="font-mono">basalt --version</code> ↔ GitHub Releases.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {updateInfo && (
                <div className="space-y-1 text-[11px] text-muted-foreground">
                  <div className="flex justify-between font-mono tabular-nums">
                    <span>{t.diagnostics.updateInstalled}</span>
                    <span className="text-foreground">
                      {updateInfo.currentVersion ?? "—"}
                    </span>
                  </div>
                  <div className="flex justify-between font-mono tabular-nums">
                    <span>{t.diagnostics.updateLatest}</span>
                    <span className="text-foreground">{updateInfo.latestTag}</span>
                  </div>
                  {updateInfo.assetName && updateInfo.assetSizeBytes ? (
                    <div className="flex justify-between font-mono tabular-nums">
                      <span>{t.diagnostics.updatePackage}</span>
                      <span className="truncate pl-2" title={updateInfo.assetName}>
                        {formatBytes(updateInfo.assetSizeBytes)}
                      </span>
                    </div>
                  ) : null}
                </div>
              )}

              {updatingBasalt && updateProgress && (
                <div className="space-y-1.5 rounded-md border border-border/60 bg-background/60 p-2.5 text-[11px]">
                  <p className="text-foreground">{updateProgress.message}</p>
                  {updateProgress.percent !== null && (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full bg-brand transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, updateProgress.percent))}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                {updateInfo?.updateAvailable &&
                  updateInfo.supportedPlatform &&
                  updateInfo.assetUrl && (
                    <Button
                      className="w-full"
                      size="sm"
                      disabled={updatingBasalt}
                      onClick={() => void installBasaltUpdate()}
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      {updatingBasalt
                        ? t.header.updating
                        : serverRunning
                          ? `${t.diagnostics.updateInstall} ${updateInfo.latestTag} ${t.diagnostics.updateInstallRestart}`
                          : `${t.diagnostics.updateInstall} ${updateInfo.latestTag}`}
                    </Button>
                  )}

                <div className="flex gap-1.5">
                  <Button
                    className="flex-1"
                    variant="outline"
                    size="sm"
                    disabled={updateChecking || updatingBasalt}
                    onClick={() => void checkForBasaltUpdate(false)}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${updateChecking ? "animate-spin" : ""}`} />
                    {updateChecking ? t.diagnostics.updateChecking : t.diagnostics.updateCheck}
                  </Button>
                  {updateInfo && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7.5 w-7.5 shrink-0"
                      title={t.extra.diagViewRelease}
                      onClick={() => void openExternalUrl(updateInfo.releaseUrl)}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>

                {updateInfo?.releaseNotes && (
                  <details className="rounded-md border border-border/50 bg-background/40 px-2.5 py-1.5 text-[11px]">
                    <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                      {t.extra.diagReleaseNotes}
                    </summary>
                    <pre className="mt-1.5 max-h-36 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-muted-foreground">
                      {updateInfo.releaseNotes}
                    </pre>
                  </details>
                )}

                <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px]">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{t.extra.diagDesktopUpdateTitle}</p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                      {desktopUpdateInfo
                        ? desktopUpdateInfo.updateAvailable
                          ? `${t.extra.diagDesktopUpdateAvailable}: ${desktopUpdateInfo.latestTag}`
                          : `${desktopUpdateInfo.currentVersion} (${t.diagnostics.updateUpToDate})`
                        : "—"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {desktopUpdateInfo?.updateAvailable && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void openExternalUrl(desktopUpdateInfo.releaseUrl)}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={desktopUpdateChecking}
                      onClick={() => void checkForDesktopUpdate(false)}
                      title={t.diagnostics.updateCheck}
                    >
                      <RefreshCw className={`h-3 w-3 ${desktopUpdateChecking ? "animate-spin" : ""}`} />
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                {t.extra.diagAutoTuning}
              </CardTitle>
              <CardDescription>
                {t.extra.diagProbeDesc}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                variant="secondary"
                size="sm"
                disabled={probeRunning}
                onClick={() => void runProbe(true)}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {probeRunning ? t.extra.diagProbeRunning : t.extra.diagProbeRun}
              </Button>
              {probeResult && (
                <div className="space-y-1.5 border-t border-border/50 pt-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={probeResult.suggestedPoolWorkers ? "success" : "warning"}>
                      {probeResult.found ? t.extra.diagExecuted : t.extra.diagNotFound}
                    </Badge>
                    {probeResult.suggestedPoolWorkers && (
                      <span className="font-mono text-[11px] text-foreground">
                        --pool-workers {probeResult.suggestedPoolWorkers}
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">{probeResult.message}</p>
                  {probeResult.rawOutput && (
                    <pre className="max-h-32 overflow-auto rounded-md bg-[#08090c] p-2 font-mono text-[10px] text-muted-foreground whitespace-pre-wrap">
                      {probeResult.rawOutput}
                    </pre>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>{t.extra.diagFlagsTitle}</CardTitle>
              <CardDescription>
                {t.extra.diagFlagsDesc}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                variant="outline"
                size="sm"
                onClick={() => void fetchSupportedFlags()}
              >
                {t.extra.diagFlagsBtn}
              </Button>
              {supportedFlags.length > 0 && (
                <div className="max-h-44 overflow-auto rounded-md bg-[#08090c] p-2.5 font-mono text-[11px] text-muted-foreground">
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
