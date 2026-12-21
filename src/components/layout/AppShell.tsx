import type { ReactNode } from "react";
import {
  Activity,
  Bot,
  Download,
  FolderKanban,
  Play,
  RotateCw,
  SlidersHorizontal,
  Square,
  Star,
  Stethoscope,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SERVER_STATUS_META } from "@/lib/status";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { AppSection } from "@/types/config";

interface AppShellProps {
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppSection;
  label: string;
  icon: typeof SlidersHorizontal;
}> = [
  { id: "configurator", label: "Configurador", icon: SlidersHorizontal },
  { id: "models-hf", label: "Modelos HF", icon: Download },
  { id: "agents", label: "Agentes", icon: Bot },
  { id: "profiles", label: "Perfiles", icon: FolderKanban },
  { id: "diagnostics", label: "Entorno y Doctor", icon: Stethoscope },
  { id: "monitor", label: "Monitor y Logs", icon: Activity },
];

/** Shell principal con control del ciclo de vida del servidor siempre visible. */
export function AppShell({ children }: AppShellProps) {
  const activeSection = useBasaltStore((s) => s.activeSection);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const busyAction = useBasaltStore((s) => s.busyAction);
  const startServer = useBasaltStore((s) => s.startServer);
  const stopServer = useBasaltStore((s) => s.stopServer);
  const restartServer = useBasaltStore((s) => s.restartServer);
  const toast = useBasaltStore((s) => s.toast);
  const dismissToast = useBasaltStore((s) => s.dismissToast);
  const activeProfileId = useBasaltStore((s) => s.settings.activeProfileId);
  const profiles = useBasaltStore((s) => s.profiles);
  const applyProfile = useBasaltStore((s) => s.applyProfile);

  const isRunning = snapshot.pid !== null || snapshot.status === "starting" || snapshot.status === "loading" || snapshot.status === "ready";
  const statusMeta = SERVER_STATUS_META[snapshot.status];
  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  const favoriteProfiles = profiles.filter((p) => p.favorite);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/85 px-5 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <img
            src="/basalt-gui.svg"
            alt="Logotipo de Basalt GUI"
            className="h-7 w-7"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight">
                Basalt GUI
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                v0.1.0
              </span>
              {activeProfile && (
                <Badge variant="secondary" className="hidden text-[11px] sm:inline-flex">
                  {activeProfile.name}
                </Badge>
              )}
            </div>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-muted/50 p-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Badge variant={statusMeta.variant} className="gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                snapshot.status === "ready"
                  ? "bg-success"
                  : snapshot.status === "error"
                    ? "bg-destructive"
                    : snapshot.status === "stopped"
                      ? "bg-muted-foreground/60"
                      : "animate-pulse bg-warning"
              }`}
            />
            {statusMeta.label}
            {snapshot.loadPercent !== null && snapshot.status === "loading"
              ? ` ${snapshot.loadPercent.toFixed(0)}%`
              : ""}
          </Badge>

          {!isRunning ? (
            <Button
              size="sm"
              disabled={busyAction !== null}
              onClick={() => void startServer()}
            >
              <Play className="h-3.5 w-3.5" />
              Lanzar
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() => void restartServer()}
                title="Reiniciar servidor"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Reiniciar
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={busyAction !== null}
                onClick={() => void stopServer()}
              >
                <Square className="h-3.5 w-3.5" />
                Detener
              </Button>
            </>
          )}
        </div>
      </header>

      {favoriteProfiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-muted/25 px-5 py-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            Favoritos
          </span>
          {favoriteProfiles.map((fav) => {
            const active = fav.id === activeProfileId;
            return (
              <button
                key={fav.id}
                type="button"
                onClick={() => applyProfile(fav)}
                title={fav.description || fav.name}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border bg-card/70 text-muted-foreground hover:border-primary/50 hover:text-foreground"
                }`}
              >
                {fav.name}
              </button>
            );
          })}
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 p-5">
        {children}
      </main>

      {toast && (
        <div
          role="status"
          className={`fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-3 rounded-md border px-4 py-2.5 text-xs shadow-lg backdrop-blur-md ${
            toast.kind === "error"
              ? "border-destructive/50 bg-destructive/20 text-destructive-foreground"
              : toast.kind === "warn"
                ? "border-warning/50 bg-warning/20 text-foreground"
                : toast.kind === "success"
                  ? "border-success/50 bg-success/20 text-foreground"
                  : "border-border bg-card/95 text-foreground"
          }`}
        >
          <span className="flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={dismissToast}
            className="cursor-pointer opacity-70 hover:opacity-100"
            aria-label="Cerrar notificación"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
