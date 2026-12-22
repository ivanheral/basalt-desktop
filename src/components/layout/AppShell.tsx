import type { ReactNode } from "react";
import {
  Activity,
  ArrowUpCircle,
  Bot,
  Download,
  FolderKanban,
  Globe,
  Loader2,
  MessageSquare,
  Play,
  RotateCw,
  SlidersHorizontal,
  Square,
  Star,
  Stethoscope,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LOCALE_OPTIONS, type Locale } from "@/i18n/translations";
import { useI18n } from "@/i18n/useI18n";
import { openExternalUrl } from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { AppSection } from "@/types/config";

interface AppShellProps {
  children: ReactNode;
}

/** Shell principal minimalista con navegación limpia y control del servidor. */
export function AppShell({ children }: AppShellProps) {
  const { locale, t, setLocale } = useI18n();
  const activeSection = useBasaltStore((s) => s.activeSection);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const loadedModels = useBasaltStore((s) => s.loadedModels);
  const busyAction = useBasaltStore((s) => s.busyAction);
  const startServer = useBasaltStore((s) => s.startServer);
  const stopAllModels = useBasaltStore((s) => s.stopAllModels);
  const restartServer = useBasaltStore((s) => s.restartServer);
  const toast = useBasaltStore((s) => s.toast);
  const dismissToast = useBasaltStore((s) => s.dismissToast);
  const activeProfileId = useBasaltStore((s) => s.settings.activeProfileId);
  const profiles = useBasaltStore((s) => s.profiles);
  const applyProfile = useBasaltStore((s) => s.applyProfile);
  const updateInfo = useBasaltStore((s) => s.updateInfo);
  const updateProgress = useBasaltStore((s) => s.updateProgress);
  const updatingBasalt = useBasaltStore((s) => s.updatingBasalt);
  const installBasaltUpdate = useBasaltStore((s) => s.installBasaltUpdate);

  const isRunning =
    snapshot.pid !== null ||
    snapshot.status === "starting" ||
    snapshot.status === "loading" ||
    snapshot.status === "ready";
  const hasExternalModel =
    !isRunning &&
    (Boolean(health?.reachable) || (loadedModels?.processes.length ?? 0) > 0);
  const statusLabel = t.status[snapshot.status];
  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  const favoriteProfiles = profiles.filter((p) => p.favorite);
  const showUpdateButton = Boolean(updateInfo?.updateAvailable || updatingBasalt);

  const navItems: Array<{
    id: AppSection;
    label: string;
    icon: typeof SlidersHorizontal;
  }> = [
    { id: "configurator", label: t.nav.configurator, icon: SlidersHorizontal },
    { id: "chat", label: t.nav.chat, icon: MessageSquare },
    { id: "models-hf", label: t.nav.modelsHf, icon: Download },
    { id: "agents", label: t.nav.agents, icon: Bot },
    { id: "profiles", label: t.nav.profiles, icon: FolderKanban },
    { id: "diagnostics", label: t.nav.diagnostics, icon: Stethoscope },
    { id: "monitor", label: t.nav.monitor, icon: Activity },
  ];

  const updateButtonLabel = (() => {
    if (updatingBasalt) {
      if (updateProgress?.stage === "downloading" && updateProgress.percent !== null) {
        return `${t.header.update} ${updateProgress.percent.toFixed(0)}%`;
      }
      if (updateProgress?.stage === "extracting") return t.header.extracting;
      if (updateProgress?.stage === "stopping") return t.header.stopping;
      if (updateProgress?.stage === "installing") return t.header.installing;
      if (updateProgress?.stage === "restarting") return t.header.restarting;
      return t.header.updating;
    }
    return `${t.header.update} ${updateInfo?.latestTag ?? ""}`.trim();
  })();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-[1360px] items-center justify-between gap-4 px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/basalt-desktop.svg"
              alt="Logotipo de Basalt Desktop"
              className="h-6 w-6 shrink-0"
            />
            <span className="text-sm font-medium tracking-tight text-foreground">
              Basalt Desktop
            </span>
            {activeProfile && (
              <span className="hidden truncate text-xs text-muted-foreground lg:inline">
                <span className="mr-2 text-border">/</span>
                {activeProfile.name}
              </span>
            )}
          </div>

          <nav className="flex h-full items-center gap-0.5 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`relative inline-flex h-full shrink-0 cursor-pointer items-center gap-1.5 px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground/90"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-foreground" : "opacity-65"}`}
                  />
                  <span>{item.label}</span>
                  {active && (
                    <span className="absolute inset-x-2 bottom-0 h-[1.5px] rounded-full bg-foreground" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <label className="hidden items-center gap-1 text-muted-foreground xl:flex">
              <Globe className="h-3.5 w-3.5" />
              <select
                aria-label={t.header.language}
                value={locale}
                onChange={(e) => void setLocale(e.target.value as Locale)}
                className="cursor-pointer rounded-md border border-transparent bg-transparent py-1 pr-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground focus:border-border focus:outline-none"
              >
                {LOCALE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code} className="bg-popover text-foreground">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {showUpdateButton && (
              <Button
                size="sm"
                variant="outline"
                disabled={updatingBasalt}
                className="border-brand/50 bg-brand/10 text-brand hover:bg-brand/20 hover:text-brand"
                title={
                  updateInfo
                    ? `Nueva versión de Basalt: ${updateInfo.latestTag} (actual: ${updateInfo.currentVersion ?? "desconocida"}). Pulsa para actualizar y reiniciar.`
                    : "Actualizando motor Basalt"
                }
                onClick={() => {
                  if (updateInfo && (!updateInfo.supportedPlatform || !updateInfo.assetUrl)) {
                    void openExternalUrl(updateInfo.releaseUrl);
                    return;
                  }
                  void installBasaltUpdate();
                }}
              >
                {updatingBasalt ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                )}
                <span>{updateButtonLabel}</span>
              </Button>
            )}

            <div className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  snapshot.status === "ready"
                    ? "bg-success"
                    : snapshot.status === "error"
                      ? "bg-destructive"
                      : snapshot.status === "stopped"
                        ? "bg-muted-foreground/45"
                        : "animate-pulse bg-warning"
                }`}
              />
              <span className="tabular-nums">
                {statusLabel}
                {snapshot.loadPercent !== null && snapshot.status === "loading"
                  ? ` ${snapshot.loadPercent.toFixed(0)}%`
                  : ""}
              </span>
            </div>

            {!isRunning ? (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={() => void startServer()}
                >
                  <Play className="h-3 w-3 fill-current" />
                  {t.header.launch}
                </Button>
                {hasExternalModel && (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busyAction !== null}
                    onClick={() => void stopAllModels()}
                    title={t.extra.activeModelsStopExternal}
                  >
                    <Square className="h-3 w-3 fill-current" />
                    {t.header.stop}
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyAction !== null}
                  onClick={() => void restartServer()}
                  title={t.header.restart}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t.header.restart}</span>
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busyAction !== null}
                  onClick={() => void stopAllModels()}
                >
                  <Square className="h-3 w-3 fill-current" />
                  {t.header.stop}
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      {favoriteProfiles.length > 0 && (
        <div className="border-b border-border/50 bg-background">
          <div className="mx-auto flex h-8 max-w-[1360px] items-center gap-1 overflow-x-auto px-5">
            <Star className="mr-1.5 h-3 w-3 shrink-0 fill-brand/80 text-brand/80" />
            {favoriteProfiles.map((fav) => {
              const active = fav.id === activeProfileId;
              return (
                <button
                  key={fav.id}
                  type="button"
                  onClick={() => applyProfile(fav)}
                  title={fav.description || fav.name}
                  className={`inline-flex shrink-0 cursor-pointer items-center rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
                  }`}
                >
                  {fav.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col gap-6 px-5 py-6">
        {children}
      </main>

      {toast && (
        <div
          role="status"
          className={`fixed right-5 bottom-5 z-50 flex max-w-sm items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md ${
            toast.kind === "error"
              ? "border-destructive/30 bg-popover/95 text-destructive"
              : toast.kind === "warn"
                ? "border-warning/30 bg-popover/95 text-warning"
                : toast.kind === "success"
                  ? "border-success/25 bg-popover/95 text-foreground"
                  : "border-border bg-popover/95 text-foreground"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              toast.kind === "error"
                ? "bg-destructive"
                : toast.kind === "warn"
                  ? "bg-warning"
                  : toast.kind === "success"
                    ? "bg-success"
                    : "bg-muted-foreground"
            }`}
          />
          <span className="flex-1 text-foreground">{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            className="cursor-pointer text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Cerrar notificación"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
