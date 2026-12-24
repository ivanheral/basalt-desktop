import { useEffect, useRef, useState } from "react";
import {
  ArrowUpCircle,
  ExternalLink,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PathField } from "@/components/ui/path-field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { LOCALE_OPTIONS, type Locale } from "@/i18n/translations";
import { useI18n } from "@/i18n/useI18n";
import { applyAppearance, readAppearance, type AppDensity, type AppTheme } from "@/lib/appearance";
import { openExternalUrl, pickDirectory, pickFile } from "@/lib/tauri";
import { formatBytes } from "@/schemas/basaltConfig";
import { pathsEqual } from "@/lib/utils";
import { useBasaltStore } from "@/stores/useBasaltStore";

export function SettingsModal() {
  const { locale, t, setLocale } = useI18n();
  const settingsOpen = useBasaltStore((s) => s.settingsOpen);
  const setSettingsOpen = useBasaltStore((s) => s.setSettingsOpen);
  const settings = useBasaltStore((s) => s.settings);
  const updateSettingsLocal = useBasaltStore((s) => s.updateSettingsLocal);
  const persistSettings = useBasaltStore((s) => s.persistSettings);
  const setMinimizeToTray = useBasaltStore((s) => s.setMinimizeToTray);
  const detectEnvironment = useBasaltStore((s) => s.detectEnvironment);
  const refreshModels = useBasaltStore((s) => s.refreshModels);
  const models = useBasaltStore((s) => s.models);
  const detectedExecutables = useBasaltStore((s) => s.detectedExecutables);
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
  const [appearance, setAppearance] = useState(readAppearance);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (settingsOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [settingsOpen]);

  const updateAppearance = (patch: { theme?: AppTheme; density?: AppDensity }) => {
    const next = { ...appearance, ...patch };
    setAppearance(next);
    applyAppearance(next.theme, next.density);
  };

  if (!settingsOpen) return null;

  const handleBrowseExecutable = async (field: "basaltExecutable" | "probeExecutable") => {
    const picked = await pickFile({
      title: field === "basaltExecutable" ? t.extra.diagExeLabel : t.extra.diagProbeLabel,
    });
    if (picked) {
      updateSettingsLocal({ [field]: picked });
      await persistSettings({ [field]: picked });
    }
  };

  const handleBrowseModelsDir = async () => {
    const picked = await pickDirectory(t.extra.diagModelsLabel);
    if (picked) {
      updateSettingsLocal({ modelsDir: picked });
      await persistSettings({ modelsDir: picked });
      await refreshModels(picked);
    }
  };

  const handleBrowsePython = async () => {
    const picked = await pickFile({ title: t.extra.diagPythonLabel });
    if (picked) {
      updateSettingsLocal({ pythonPath: picked });
      await persistSettings({ pythonPath: picked });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.extra.settingsTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border/70 px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Settings className="h-4 w-4 text-muted-foreground" />
              {t.extra.settingsTitle}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{t.extra.settingsDesc}</p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label={t.wizard.closeAria}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Preferencias generales */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-foreground">{t.diagnostics.languageTitle}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {t.diagnostics.languageDesc}
                </p>
              </div>
              <Select
                aria-label={t.header.language}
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

            <div className="flex items-center justify-between gap-4 border-t border-border/50 pt-4">
              <div>
                <p className="text-xs font-medium text-foreground">{t.diagnostics.trayTitle}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {t.diagnostics.trayDesc}
                </p>
              </div>
              <Switch
                checked={settings.minimizeToTray}
                onCheckedChange={(checked) => void setMinimizeToTray(checked)}
                aria-label={t.diagnostics.trayTitle}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/50 pt-4">
              <p className="text-xs font-medium text-foreground">{t.extra.appearanceTitle}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label={`${t.extra.appearanceTitle} theme`}
                  className="h-8 w-28 text-xs"
                  value={appearance.theme}
                  onChange={(e) => updateAppearance({ theme: e.target.value as AppTheme })}
                >
                  <option value="dark">{t.extra.themeDark}</option>
                  <option value="light">{t.extra.themeLight}</option>
                </Select>
                <Select
                  aria-label={`${t.extra.appearanceTitle} density`}
                  className="h-8 w-28 text-xs"
                  value={appearance.density}
                  onChange={(e) => updateAppearance({ density: e.target.value as AppDensity })}
                >
                  <option value="normal">{t.extra.densityNormal}</option>
                  <option value="compact">{t.extra.densityCompact}</option>
                </Select>
              </div>
            </div>
          </div>

          {/* Rutas locales */}
          <div className="space-y-4 border-t border-border/60 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-medium text-foreground">{t.diagnostics.routesTitle}</h3>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {t.diagnostics.routesDesc}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSettingsOpen(false);
                    openWizard();
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t.diagnostics.wizardBtn}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void detectEnvironment()}>
                  <Search className="h-3.5 w-3.5" />
                  {t.diagnostics.autoDetect}
                </Button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <PathField
                id="settings-basalt"
                label={t.extra.diagExeLabel}
                value={settings.basaltExecutable}
                placeholder=".../basalt/bin/basalt(.exe)"
                browseTitle={t.extra.diagExeLabel}
                onChange={(v) => updateSettingsLocal({ basaltExecutable: v })}
                onBrowse={() => void handleBrowseExecutable("basaltExecutable")}
              />

              <PathField
                id="settings-models"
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
                    title={t.extra.activeModelsRefresh}
                    aria-label={t.extra.activeModelsRefresh}
                    onClick={() => void refreshModels()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                }
              />

              <PathField
                id="settings-python"
                label={t.extra.diagPythonLabel}
                value={settings.pythonPath}
                placeholder=".../basalt/.venv/..."
                browseTitle={t.extra.diagPythonLabel}
                onChange={(v) => updateSettingsLocal({ pythonPath: v })}
                onBrowse={() => void handleBrowsePython()}
              />

              <PathField
                id="settings-probe"
                label={t.extra.diagProbeLabel}
                value={settings.probeExecutable}
                placeholder={t.extra.diagProbePh}
                browseTitle={t.extra.diagProbeLabel}
                onChange={(v) => updateSettingsLocal({ probeExecutable: v })}
                onBrowse={() => void handleBrowseExecutable("probeExecutable")}
              />
            </div>

            {detectedExecutables.length > 1 && (
              <div className="space-y-2 pt-1">
                <Label>{t.extra.diagBinaries} ({detectedExecutables.length})</Label>
                <div className="flex flex-wrap gap-1.5">
                  {detectedExecutables.map((exe) => {
                    const selected = pathsEqual(exe, settings.basaltExecutable);
                    return (
                      <Button
                        key={exe}
                        size="sm"
                        variant={selected ? "secondary" : "ghost"}
                        className={`font-mono text-[11px] ${selected ? "ring-1 ring-brand/60 text-foreground" : ""}`}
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

            <div className="flex justify-end">
              <Button size="sm" onClick={() => void persistSettings()}>
                {t.diagnostics.savePaths}
              </Button>
            </div>
          </div>

          {/* Actualizaciones */}
          <div className="space-y-3 border-t border-border/60 pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-medium text-foreground">
                <ArrowUpCircle className="h-3.5 w-3.5 text-muted-foreground" />
                {t.diagnostics.updateTitle}
              </h3>
              {updateInfo && (
                <Badge variant={updateInfo.updateAvailable ? "warning" : "success"}>
                  {updateInfo.updateAvailable ? updateInfo.latestTag : t.diagnostics.updateUpToDate}
                </Badge>
              )}
            </div>

            {updateInfo && (
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-background/50 p-2.5 font-mono text-[11px] tabular-nums">
                <div>
                  <span className="block text-[10px] text-muted-foreground">
                    {t.diagnostics.updateInstalled}
                  </span>
                  <span>{updateInfo.currentVersion ?? "—"}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-muted-foreground">
                    {t.diagnostics.updateLatest}
                  </span>
                  <span>{updateInfo.latestTag}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-muted-foreground">
                    {t.diagnostics.updatePackage}
                  </span>
                  <span>
                    {updateInfo.assetSizeBytes ? formatBytes(updateInfo.assetSizeBytes) : "—"}
                  </span>
                </div>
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

            <div className="flex flex-wrap items-center gap-2">
              {updateInfo?.updateAvailable &&
                updateInfo.supportedPlatform &&
                updateInfo.assetUrl && (
                  <Button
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
              <Button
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
                  size="sm"
                  onClick={() => void openExternalUrl(updateInfo.releaseUrl)}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {t.extra.diagViewRelease}
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border/50 pt-3 text-[11px]">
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
                    size="icon"
                    variant="outline"
                    aria-label={t.extra.diagViewRelease}
                    title={t.extra.diagViewRelease}
                    onClick={() => void openExternalUrl(desktopUpdateInfo.releaseUrl)}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={desktopUpdateChecking}
                  aria-label={t.diagnostics.updateCheck}
                  title={t.diagnostics.updateCheck}
                  onClick={() => void checkForDesktopUpdate(false)}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${desktopUpdateChecking ? "animate-spin" : ""}`} />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
