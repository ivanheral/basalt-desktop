import { useState, type ReactNode } from "react";
import {
  Activity,
  ArrowUpCircle,
  Bot,
  Copy,
  Download,
  FolderKanban,
  Loader2,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RotateCw,
  Search,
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

const SIDEBAR_STORAGE_KEY = "basalt-desktop-sidebar-collapsed";

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Shell principal con barra lateral colapsable, favoritos en 1 clic y barra superior minimalista. */
export function AppShell({ children }: AppShellProps) {
  const { t } = useI18n();
  const activeSection = useBasaltStore((s) => s.activeSection);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const setSettingsOpen = useBasaltStore((s) => s.setSettingsOpen);
  const setCommandPaletteOpen = useBasaltStore((s) => s.setCommandPaletteOpen);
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

  const [collapsed, setCollapsed] = useState<boolean>(readSidebarCollapsed);

  const toggleSidebar = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignorar errores de localStorage en modo restringido.
      }
      return next;
    });
  };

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
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Barra lateral colapsable */}
      <aside
        className={`sticky top-0 flex h-screen shrink-0 flex-col border-r border-border/70 bg-[#0d1015] transition-[width] duration-150 ${
          collapsed ? "w-14" : "w-52"
        }`}
      >
        <div
          className={`flex h-11 shrink-0 items-center border-b border-border/60 ${
            collapsed ? "justify-center px-2" : "gap-2.5 px-3.5"
          }`}
        >
          <img
            src="/basalt-desktop.svg"
            alt="Basalt Desktop"
            className="h-6 w-6 shrink-0"
          />
          {!collapsed && (
            <span className="truncate text-sm font-medium tracking-tight text-foreground">
              Basalt Desktop
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-2 py-3">
          <nav className="flex flex-col gap-1" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  aria-label={item.label}
                  title={collapsed ? item.label : undefined}
                  onClick={() => setActiveSection(item.id)}
                  className={`relative flex h-9 cursor-pointer items-center rounded-md text-xs font-medium transition-colors ${
                    collapsed ? "justify-center px-0" : "gap-2.5 px-2.5"
                  } ${
                    active
                      ? "bg-[#1c2129] text-foreground"
                      : "text-muted-foreground hover:bg-[#1c2129]/60 hover:text-foreground"
                  }`}
                >
                  {active && (
                    <span className="absolute top-1.5 bottom-1.5 left-0 w-[2px] rounded-full bg-brand" />
                  )}
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? "text-brand" : "opacity-80"}`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          {favoriteProfiles.length > 0 && (
            <div className="space-y-1 border-t border-border/50 pt-3">
              {!collapsed && (
                <p className="flex items-center gap-1.5 px-2.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  <Star className="h-3 w-3 fill-brand/85 text-brand/85" />
                  {t.extra.favoritesLabel}
                </p>
              )}
              {favoriteProfiles.map((fav) => {
                const active = fav.id === activeProfileId;
                return (
                  <button
                    key={fav.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={fav.name}
                    title={fav.description ? `${fav.name} — ${fav.description}` : fav.name}
                    onClick={() => applyProfile(fav)}
                    className={`flex h-8 w-full cursor-pointer items-center rounded-md text-[11px] font-medium transition-colors ${
                      collapsed ? "justify-center px-0" : "gap-2 px-2.5"
                    } ${
                      active
                        ? "bg-brand/15 text-[#f29a66] ring-1 ring-brand/40"
                        : "text-muted-foreground hover:bg-[#1c2129]/60 hover:text-foreground"
                    }`}
                  >
                    <Star
                      className={`h-3 w-3 shrink-0 ${
                        active ? "fill-brand text-brand" : "fill-brand/60 text-brand/60"
                      }`}
                    />
                    {!collapsed && <span className="truncate">{fav.name}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Columna principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border/70 bg-background/85 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              size="icon"
              variant="ghost"
              aria-label={collapsed ? t.extra.sidebarExpand : t.extra.sidebarCollapse}
              aria-expanded={!collapsed}
              title={collapsed ? t.extra.sidebarExpand : t.extra.sidebarCollapse}
              onClick={toggleSidebar}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>

            {activeProfile && (
              <button
                type="button"
                onClick={() => setActiveSection("profiles")}
                title={
                  configDirty
                    ? `${activeProfile.name} (${t.extra.profilesUnsavedBadge})`
                    : activeProfile.name
                }
                className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
              >
                <span className="truncate">{activeProfile.name}</span>
                {configDirty && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
                    aria-label={t.extra.profilesUnsavedBadge}
                  />
                )}
              </button>
            )}

            {needsRestart && (
              <span className="hidden truncate font-mono text-[10px] text-warning sm:inline">
                {t.extra.monitorRestartNeeded}
              </span>
            )}
          </div>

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
                  className={
                    needsRestart ? "border-warning/50 text-warning hover:bg-warning/10" : undefined
                  }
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
              aria-label={t.extra.cmdPaletteBtn}
              title={t.extra.cmdPaletteBtn}
              onClick={() => setCommandPaletteOpen(true)}
            >
              <Search className="h-4 w-4" />
            </Button>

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
        </header>

        <main className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col gap-6 px-5 py-6">
          {children}
        </main>
      </div>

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
