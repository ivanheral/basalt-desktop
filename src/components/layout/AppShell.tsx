import type { ReactNode } from "react";
import {
  Activity,
  ArrowUpCircle,
  Bot,
  Copy,
  Download,
  FolderKanban,
  Loader2,
  MessageSquare,
  Play,
  RotateCw,
  Settings,
  SlidersHorizontal,
  Square,
  Star,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/useI18n";
import { openExternalUrl } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { AppSection } from "@/types/config";

interface AppShellProps {
  children: ReactNode;
}

/** Shell principal limpio con navegación accesible, control de servidor y acceso global a Ajustes. */
export function AppShell({ children }: AppShellProps) {
  const { t } = useI18n();
  const activeSection = useBasaltStore((s) => s.activeSection);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const setSettingsOpen = useBasaltStore((s) => s.setSettingsOpen);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const loadedModels = useBasaltStore((s) => s.loadedModels);
  const busyAction = useBasaltStore((s) => s.busyAction);
  const needsRestart = useBasaltStore((s) => s.needsRestart);
  const configDirty = useBasaltStore((s) => s.configDirty);
  const startServer = useBasaltStore((s) => s.startServer);
  const stopAllModels = useBasaltStore((s) => s.stopAllModels);
  const restartServer = useBasaltStore((s) => s.restartServer);
  const toasts = useBasaltStore((s) => s.toasts);
  const dismissToast = useBasaltStore((s) => s.dismissToast);
  const activeProfileId = useBasaltStore((s) => s.settings.activeProfileId);
  const profiles = useBasaltStore((s) => s.profiles);
  const applyProfile = useBasaltStore((s) => s.applyProfile);
  const updateInfo = useBasaltStore((s) => s.updateInfo);
  const updateProgress = useBasaltStore((s) => s.updateProgress);
  const updatingBasalt = useBasaltStore((s) => s.updatingBasalt);
  const installBasaltUpdate = useBasaltStore((s) => s.installBasaltUpdate);
  const { copy } = useCopyFeedback();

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
        <div className="mx-auto flex h-12 max-w-[1360px] items-center justify-between gap-3 px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/basalt-desktop.svg"
              alt="Basalt Desktop"
              className="h-6 w-6 shrink-0"
            />
            <span className="shrink-0 text-sm font-medium tracking-tight text-foreground">
              Basalt Desktop
            </span>
            {activeProfile && (
              <button
                type="button"
                onClick={() => setActiveSection("profiles")}
                title={
                  configDirty
                    ? `${activeProfile.name} (${t.extra.profilesUnsavedBadge})`
                    : activeProfile.name
                }
                className="hidden cursor-pointer items-center gap-1.5 truncate text-xs text-muted-foreground transition-colors hover:text-foreground lg:inline-flex"
              >
                <span className="text-border">/</span>
                <span className="truncate">{activeProfile.name}</span>
                {configDirty && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
                    aria-label={t.extra.profilesUnsavedBadge}
                  />
                )}
              </button>
            )}
          </div>

          <nav className="flex h-full min-w-0 items-center gap-0.5 overflow-x-auto" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveSection(item.id)}
                  className={`relative inline-flex h-full shrink-0 cursor-pointer items-center gap-1.5 px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-brand" : "opacity-75"}`}
                  />
                  <span>{item.label}</span>
                  {active && (
                    <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-brand" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {showUpdateButton && (
              <Button
                size="sm"
                variant="outline"
                disabled={updatingBasalt}
                className="border-brand/50 bg-brand/10 text-brand hover:bg-brand/20 hover:text-brand"
                title={
                  updateInfo
                    ? `${updateInfo.latestTag} (${updateInfo.currentVersion ?? "—"})`
                    : t.header.updating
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
                        ? "bg-muted-foreground"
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
                  {busyAction === "start" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" />
                  )}
                  {busyAction === "start" ? t.status.starting : t.header.launch}
                </Button>
                {hasExternalModel && (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busyAction !== null}
                    onClick={() => void stopAllModels()}
                    title={t.extra.activeModelsStopExternal}
                  >
                    {busyAction === "stop" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Square className="h-3 w-3 fill-current" />
                    )}
                    {busyAction === "stop" ? t.header.stopping : t.header.stop}
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant={needsRestart ? "outline" : "ghost"}
                  className={needsRestart ? "border-warning/50 text-warning hover:bg-warning/10" : undefined}
                  disabled={busyAction !== null}
                  onClick={() => void restartServer()}
                  title={needsRestart ? t.extra.monitorRestartNeeded : t.header.restart}
                >
                  {busyAction === "restart" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCw className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden md:inline">
                    {busyAction === "restart"
                      ? t.header.restarting
                      : needsRestart
                        ? t.extra.monitorRestartNeeded
                        : t.header.restart}
                  </span>
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busyAction !== null}
                  onClick={() => void stopAllModels()}
                >
                  {busyAction === "stop" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3 w-3 fill-current" />
                  )}
                  {busyAction === "stop" ? t.header.stopping : t.header.stop}
                </Button>
              </div>
            )}

            <Button
              size="icon"
              variant="ghost"
              aria-label={t.extra.settingsBtn}
              title={`${t.extra.settingsBtn} (Ctrl+,)`}
              onClick={() => setSettingsOpen(true)}
            >
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {favoriteProfiles.length > 0 && (
        <div className="border-b border-border/50 bg-background">
          <div className="mx-auto flex h-8 max-w-[1360px] items-center gap-1 overflow-x-auto px-4 sm:px-5">
            <Star className="mr-1.5 h-3 w-3 shrink-0 fill-brand/85 text-brand/85" />
            {favoriteProfiles.map((fav) => {
              const active = fav.id === activeProfileId;
              return (
                <button
                  key={fav.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyProfile(fav)}
                  title={fav.description || fav.name}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-secondary text-foreground ring-1 ring-border"
                      : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
                  }`}
                >
                  {fav.name}
                </button>
              );
            })}
            {needsRestart && (
              <span className="ml-auto shrink-0 font-mono text-[10px] text-warning">
                {t.extra.monitorRestartNeeded}
              </span>
            )}
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col gap-6 px-4 py-6 sm:px-5">
        {children}
      </main>

      {toasts.length > 0 && (
        <div className="fixed right-5 bottom-5 z-50 flex flex-col gap-2">
          {toasts.map((item) => (
            <div
              key={item.id}
              role={item.kind === "error" ? "alert" : "status"}
              className={`flex max-w-sm items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md ${
                item.kind === "error"
                  ? "border-destructive/40 bg-popover/95 text-destructive"
                  : item.kind === "warn"
                    ? "border-warning/35 bg-popover/95 text-warning"
                    : item.kind === "success"
                      ? "border-success/30 bg-popover/95 text-foreground"
                      : "border-border bg-popover/95 text-foreground"
              }`}
            >
              <span
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                  item.kind === "error"
                    ? "bg-destructive"
                    : item.kind === "warn"
                      ? "bg-warning"
                      : item.kind === "success"
                        ? "bg-success"
                        : "bg-muted-foreground"
                }`}
              />
              <span className="flex-1 break-words text-foreground">{item.text}</span>
              <div className="flex shrink-0 items-center gap-0.5">
                {item.kind === "error" && (
                  <button
                    type="button"
                    onClick={() => void copy(item.text)}
                    className="cursor-pointer rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={t.extra.toastCopyError}
                    title={t.extra.toastCopyError}
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissToast(item.id)}
                  className="cursor-pointer rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={t.extra.toastDismissAria}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
