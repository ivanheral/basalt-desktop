import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Check,
  Copy,
  ExternalLink,
  HardDrive,
  Loader2,
  Stethoscope,
  Terminal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DiagnosticsView } from "@/features/diagnostics/DiagnosticsView";
import { useI18n } from "@/i18n/useI18n";
import {
  detectDiskOffloadRisk,
  extractStartupDiagnostics,
  extractUnknownArguments,
  extractVramOomContextError,
  hasActiveDrafterSpec,
  stepDownContext,
} from "@/lib/modelSwitch";
import { SERVER_STATUS_META } from "@/lib/status";
import { api, openExternalUrl } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractServerEndpoint } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { LogLevel } from "@/types/config";
import { ThroughputChart } from "./ThroughputChart";

const MAX_RENDERED_LOGS = 500;

const LEVEL_CLASS: Record<LogLevel, string> = {
  debug: "text-muted-foreground/75",
  info: "text-foreground/85",
  warn: "text-warning",
  error: "text-destructive",
};

function formatTime(ms: number, locale: string): string {
  return new Date(ms).toLocaleTimeString(locale, { hour12: false });
}

function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function MonitorView() {
  const { locale, t } = useI18n();
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const loadedModels = useBasaltStore((s) => s.loadedModels);
  const busyAction = useBasaltStore((s) => s.busyAction);
  const refreshLoadedModels = useBasaltStore((s) => s.refreshLoadedModels);
  const stopAllModels = useBasaltStore((s) => s.stopAllModels);
  const startServer = useBasaltStore((s) => s.startServer);
  const removeFlagsAndRestart = useBasaltStore((s) => s.removeFlagsAndRestart);
  const lowerContextAndRestart = useBasaltStore((s) => s.lowerContextAndRestart);
  const config = useBasaltStore((s) => s.config);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const logs = useBasaltStore((s) => s.logs);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const setSettingsOpen = useBasaltStore((s) => s.setSettingsOpen);
  const notify = useBasaltStore((s) => s.notify);

  const [subTab, setSubTab] = useState<"logs" | "environment">("logs");
  const [logLevelFilter, setLogLevelFilter] = useState<"all" | "warn" | "error">("all");
  const [logQuery, setLogQuery] = useState("");
  const [syncingUv, setSyncingUv] = useState(false);
  const { copied: copiedUrl, copy } = useCopyFeedback();

  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const endpoint = extractServerEndpoint(config);
  const meta = SERVER_STATUS_META[snapshot.status];

  const renderedLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    const filtered = logs.filter((entry) => {
      if (logLevelFilter === "error" && entry.level !== "error") return false;
      if (logLevelFilter === "warn" && entry.level !== "warn" && entry.level !== "error") {
        return false;
      }
      if (q && !entry.message.toLowerCase().includes(q)) return false;
      return true;
    });
    return filtered.length > MAX_RENDERED_LOGS ? filtered.slice(-MAX_RENDERED_LOGS) : filtered;
  }, [logLevelFilter, logQuery, logs]);

  useEffect(() => {
    void refreshLoadedModels();
  }, [refreshLoadedModels, snapshot.pid, snapshot.status]);

  useEffect(() => {
    if (!stickToBottomRef.current || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [renderedLogs]);

  const unknownArgs = useMemo(() => extractUnknownArguments(logs), [logs]);
  const startupDiag = useMemo(() => extractStartupDiagnostics(logs), [logs]);
  const oomError = useMemo(() => extractVramOomContextError(logs), [logs]);
  const nextContextStep = oomError ? stepDownContext(oomError.context) : null;
  const rawVision = config.models[0]?.vision;
  const hasVisionEnabled =
    rawVision !== undefined &&
    rawVision !== null &&
    !["", "off", "0", "false", "none"].includes(String(rawVision).trim().toLowerCase());
  const hasSpecEnabled = useMemo(
    () => hasActiveDrafterSpec(config, extraArgsRaw, logs),
    [config, extraArgsRaw, logs],
  );
  const diskOffload = useMemo(
    () => detectDiskOffloadRisk(config, loadedModels?.telemetry),
    [config, loadedModels?.telemetry],
  );

  const handleRunUvSync = async (projectDir: string) => {
    setSyncingUv(true);
    try {
      await api.syncPythonEnv(projectDir);
      notify("success", `${t.extra.uvSyncDonePrefix} ${projectDir}`);
      await startServer();
    } catch (err) {
      notify("error", String(err));
    } finally {
      setSyncingUv(false);
    }
  };

  const handleScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };

  const handleCopyApiUrl = async () => {
    if (await copy(endpoint.apiBaseUrl)) {
      notify("success", `${t.extra.urlCopiedPrefix}: ${endpoint.apiBaseUrl}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardContent className="space-y-2 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="shrink-0 text-xs font-medium text-foreground">
                  {t.monitor.statusTitle}
                </h2>
                <span
                  className="hidden truncate font-mono text-[10px] text-muted-foreground sm:inline"
                  title={snapshot.commandLine ?? `http://${endpoint.host}:${endpoint.port}/health`}
                >
                  {snapshot.commandLine ?? `http://${endpoint.host}:${endpoint.port}/health`}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {snapshot.pid === null && health?.reachable && (
                  <Badge variant="success" className="text-[10px]">
                    {t.extra.externalBadge} · {t.status[health.status]}
                  </Badge>
                )}
                <Badge variant={meta.variant} className="text-[10px]">
                  {t.status[snapshot.status]}
                  {snapshot.loadPercent !== null && snapshot.status === "loading"
                    ? ` · ${snapshot.loadPercent.toFixed(0)}%`
                    : ""}
                </Badge>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border/50 pt-2 font-mono text-[11px] tabular-nums">
              <span className="text-muted-foreground">
                <span className="font-sans">PID </span>
                <span className="text-foreground">{snapshot.pid ?? "—"}</span>
              </span>
              <span
                className="min-w-0 max-w-[16rem] truncate text-muted-foreground"
                title={snapshot.model ?? health?.model ?? ""}
              >
                <span className="font-sans">{t.extra.monitorModel} </span>
                <span className="text-foreground">{snapshot.model ?? health?.model ?? "—"}</span>
              </span>
              <span className="text-muted-foreground">
                <span className="font-sans">{t.extra.monitorContext} </span>
                <span className="text-foreground">
                  {(snapshot.maxContext ?? health?.maxContext)?.toLocaleString(locale) ?? "—"}
                </span>
              </span>
              <span className="text-muted-foreground">
                <span className="font-sans">/health </span>
                <span className="text-foreground">
                  {health?.reachable ? `HTTP ${health.httpStatus}` : t.extra.monitorNoResponse}
                </span>
              </span>
            </div>

            {(snapshot.lastError || snapshot.message) && (
              <p
                className={`truncate border-t border-border/50 pt-1.5 font-mono text-[11px] ${
                  snapshot.lastError ? "text-destructive" : "text-muted-foreground"
                }`}
                title={snapshot.lastError ?? snapshot.message ?? undefined}
              >
                {snapshot.lastError ?? snapshot.message}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardContent className="space-y-2 p-3.5">
            <h2 className="text-xs font-medium text-foreground">{t.monitor.quickActions}</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-[11px]"
                onClick={() => setActiveSection("agents")}
              >
                <Bot className="h-3 w-3 text-muted-foreground" />
                {t.monitor.launchAgent}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-[11px] text-foreground/90"
                onClick={() => void openExternalUrl(endpoint.dashboardUrl)}
              >
                <ExternalLink className="h-3 w-3 text-muted-foreground" />
                {t.monitor.openDashboard}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-[11px] text-foreground/90"
                onClick={() => void openExternalUrl(endpoint.docsUrl)}
              >
                <BookOpen className="h-3 w-3 text-muted-foreground" />
                {t.monitor.openDocs}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 max-w-full gap-1.5 px-2.5 font-mono text-[10px] text-muted-foreground"
                title={endpoint.apiBaseUrl}
                onClick={() => void handleCopyApiUrl()}
              >
                <span className="truncate">{endpoint.apiBaseUrl}</span>
                {copiedUrl ? (
                  <Check className="h-3 w-3 shrink-0 text-success" />
                ) : (
                  <Copy className="h-3 w-3 shrink-0" />
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <ThroughputChart />

      {unknownArgs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium text-foreground">{t.extra.unknownArgTitle}</p>
              <p className="mt-0.5 font-mono text-[11px] text-destructive">
                {unknownArgs.map((f) => `--${f}`).join(", ")}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="destructive"
            disabled={busyAction !== null}
            onClick={() => void removeFlagsAndRestart(unknownArgs)}
          >
            {t.extra.unknownArgFixBtn} ({unknownArgs.map((f) => `--${f}`).join(", ")})
          </Button>
        </div>
      )}

      {oomError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>
              <p className="font-medium text-foreground">{t.extra.oomTitle}</p>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                --max-context {oomError.context.toLocaleString(locale)}: {oomError.neededMib} MiB /{" "}
                {oomError.availableMib} MiB
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {nextContextStep && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busyAction !== null}
                onClick={() => void lowerContextAndRestart(nextContextStep, false)}
              >
                {t.extra.oomLowerBtn} {nextContextStep.toLocaleString(locale)}
              </Button>
            )}
            {hasVisionEnabled && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() => void lowerContextAndRestart(oomError.context, true)}
              >
                {t.extra.oomDisableVisionBtn}
              </Button>
            )}
            {hasSpecEnabled && (
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() => void lowerContextAndRestart(oomError.context, false, true)}
              >
                {t.extra.oomDisableSpecBtn}
              </Button>
            )}
          </div>
        </div>
      )}

      {startupDiag.noVisionProjector && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>
              <p className="font-medium text-foreground">{t.extra.errNoVisionTitle}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{t.extra.errNoVisionDesc}</p>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={busyAction !== null}
            onClick={() => void removeFlagsAndRestart(["vision", "vision-exe"])}
          >
            {t.extra.errNoVisionFix}
          </Button>
        </div>
      )}

      {startupDiag.unsupportedArch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-foreground">{t.extra.errArchTitle}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {t.extra.errArchDesc}{" "}
                <code className="font-mono text-destructive">{startupDiag.unsupportedArch}</code>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => setSettingsOpen(true)}>
              {t.extra.errChangeBinary}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveSection("models-hf")}
            >
              {t.extra.errOpenModels}
            </Button>
          </div>
        </div>
      )}

      {startupDiag.uvSyncMismatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>
              <p className="font-medium text-foreground">{t.extra.errUvTitle}</p>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                {startupDiag.uvSyncMismatch.detail} → uv.lock: {startupDiag.uvSyncMismatch.expected} ·{" "}
                {startupDiag.uvSyncMismatch.projectDir}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              disabled={syncingUv || busyAction !== null}
              onClick={() => void handleRunUvSync(startupDiag.uvSyncMismatch!.projectDir)}
            >
              {syncingUv && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {syncingUv ? t.extra.errUvSyncing : t.extra.errUvFix}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const cmd = `cd "${startupDiag.uvSyncMismatch!.projectDir}" && uv sync`;
                void copy(cmd).then((ok) => {
                  if (ok) notify("success", t.extra.copiedLabel);
                });
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              {t.chat.copy}
            </Button>
          </div>
        </div>
      )}

      {startupDiag.missingModelPath && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div>
              <p className="font-medium text-foreground">{t.extra.errMissingModelTitle}</p>
              <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                {startupDiag.missingModelPath}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setActiveSection("models-hf")}
            >
              {t.extra.errOpenModels}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveSection("configurator")}
            >
              {t.nav.configurator}
            </Button>
          </div>
        </div>
      )}

      {startupDiag.portInUse && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>
              <p className="font-medium text-foreground">{t.extra.errPortBusyTitle}</p>
              {startupDiag.portNumber !== null && (
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                  :{startupDiag.portNumber}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              disabled={busyAction !== null}
              onClick={() =>
                void stopAllModels().then((ok) => {
                  if (ok) void startServer();
                })
              }
            >
              {t.extra.errPortBusyFix}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveSection("configurator")}
            >
              {t.nav.configurator}
            </Button>
          </div>
        </div>
      )}

      {diskOffload.active && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs">
          <div className="flex items-start gap-2.5">
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>
              <p className="font-medium text-foreground">{t.extra.diskOffloadTitle}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {t.extra.diskOffloadDesc}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {diskOffload.reasons.map((reason) => (
                  <Badge key={reason} variant="outline" className="font-mono text-[10px]">
                    {reason}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          {diskOffload.hasDiskCacheConfig && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveSection("configurator")}
            >
              {t.nav.configurator}
            </Button>
          )}
        </div>
      )}

      {loadedModels?.telemetry && (() => {
        const tel = loadedModels.telemetry;
        const gpus =
          tel.gpus && tel.gpus.length > 0
            ? tel.gpus
            : tel.gpu
              ? [tel.gpu]
              : [];
        const sysItems: Array<{ label: string; value: string }> = [
          {
            label: "RAM",
            value:
              tel.ram?.usedGib != null && tel.ram?.totalGib != null
                ? `${tel.ram.usedGib.toFixed(1)}/${tel.ram.totalGib.toFixed(1)} GiB`
                : "—",
          },
          {
            label: "CPU",
            value: tel.cpuPct != null ? `${tel.cpuPct.toFixed(1)}%` : "—",
          },
          ...(tel.diskReadMb != null
            ? [{ label: t.extra.telemetryDisk, value: `${tel.diskReadMb.toFixed(1)} MB/s` }]
            : []),
          {
            label: t.extra.telemetrySlots,
            value: `${tel.concurrency?.running ?? 0}/${tel.concurrency?.queued ?? 0}`,
          },
          { label: t.extra.telemetryUptime, value: formatUptime(tel.uptimeS) },
        ];
        return (
          <Card>
            <CardContent className="space-y-2.5 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  {t.extra.telemetryTitle}
                </span>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
                  {tel.driver && <span>Driver {tel.driver}</span>}
                  {tel.cuda && <span>CUDA {tel.cuda}</span>}
                  {tel.liveState && (
                    <span
                      className={
                        tel.liveState === "generating" || tel.liveState === "reading"
                          ? "text-success"
                          : "text-muted-foreground"
                      }
                    >
                      {tel.liveState}
                      {tel.liveTokS != null && tel.liveTokS > 0
                        ? ` · ${tel.liveTokS.toFixed(1)} tok/s`
                        : ""}
                    </span>
                  )}
                </div>
              </div>

              {gpus.map((gpu, idx) => {
                const vramPct =
                  gpu.usedMib != null && gpu.totalMib != null && gpu.totalMib > 0
                    ? Math.min(100, Math.max(0, (gpu.usedMib / gpu.totalMib) * 100))
                    : null;
                return (
                  <div
                    key={`gpu-${gpu.index ?? idx}-${gpu.bus ?? idx}`}
                    className="space-y-1.5 border-t border-border/40 pt-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <span className="truncate font-medium text-foreground">
                        {gpu.index != null ? `GPU ${gpu.index} · ` : ""}
                        {gpu.name ?? "GPU"}
                      </span>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {gpu.utilPct != null && (
                          <span className="text-foreground">{gpu.utilPct.toFixed(0)}%</span>
                        )}
                        {gpu.usedMib != null && gpu.totalMib != null && (
                          <span className="text-foreground">
                            {(gpu.usedMib / 1024).toFixed(1)}/{(gpu.totalMib / 1024).toFixed(1)} GiB
                          </span>
                        )}
                        {gpu.tempC != null && <span>{Math.round(gpu.tempC)} °C</span>}
                        {gpu.powerW != null && (
                          <span>
                            {Math.round(gpu.powerW)}
                            {gpu.powerLimitW != null ? `/${Math.round(gpu.powerLimitW)}` : ""} W
                          </span>
                        )}
                        {(gpu.smClockMhz != null || gpu.memClockMhz != null) && (
                          <span>
                            {gpu.smClockMhz ?? "—"}/{gpu.memClockMhz ?? "—"} MHz
                          </span>
                        )}
                        {gpu.pcieGen != null && (
                          <span>
                            Gen{gpu.pcieGen}
                            {gpu.pcieGenMax != null ? `/${gpu.pcieGenMax}` : ""}
                            {gpu.pcieWidth != null ? `×${gpu.pcieWidth}` : ""}
                          </span>
                        )}
                        {(gpu.pcieRxMb != null || gpu.pcieTxMb != null) && (
                          <span>
                            RX {gpu.pcieRxMb != null ? gpu.pcieRxMb.toFixed(0) : "—"} / TX{" "}
                            {gpu.pcieTxMb != null ? gpu.pcieTxMb.toFixed(0) : "—"} MB/s
                          </span>
                        )}
                        {gpu.h2dGbps != null && <span>H2D {gpu.h2dGbps.toFixed(1)} GB/s</span>}
                        {gpu.throttle && <span className="text-warning">{gpu.throttle}</span>}
                      </div>
                    </div>
                    {vramPct != null && (
                      <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full bg-brand transition-all duration-300"
                          style={{ width: `${vramPct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-border/40 pt-2.5 font-mono text-[11px] tabular-nums">
                {sysItems.map((item) => (
                  <span key={item.label} className="text-muted-foreground">
                    <span className="font-sans">{item.label} </span>
                    <span className="text-foreground">{item.value}</span>
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })()}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
        <div role="tablist" aria-label={t.nav.monitor} className="flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "logs"}
            onClick={() => setSubTab("logs")}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
              subTab === "logs"
                ? "bg-secondary text-foreground ring-1 ring-border"
                : "text-muted-foreground hover:bg-secondary/40 hover:text-foreground"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            {t.monitor.logsTitle}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "environment"}
            onClick={() => setSubTab("environment")}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
              subTab === "environment"
                ? "bg-secondary text-foreground ring-1 ring-border"
                : "text-muted-foreground hover:bg-secondary/40 hover:text-foreground"
            }`}
          >
            <Stethoscope className="h-3.5 w-3.5" />
            {t.nav.diagnostics}
          </button>
        </div>

        {subTab === "logs" && (
          <div className="flex items-center gap-1.5">
            {(
              [
                ["all", t.extra.logFilterAll],
                ["warn", t.extra.logFilterWarn],
                ["error", t.extra.logFilterError],
              ] as const
            ).map(([level, label]) => (
              <button
                key={level}
                type="button"
                aria-pressed={logLevelFilter === level}
                onClick={() => setLogLevelFilter(level)}
                className={`h-7 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors ${
                  logLevelFilter === level
                    ? "bg-secondary text-foreground ring-1 ring-border"
                    : "text-muted-foreground hover:bg-secondary/40 hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
            <input
              type="search"
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              placeholder={t.extra.logSearchPh}
              aria-label={t.extra.logSearchPh}
              className="h-7 w-40 rounded-md border border-border/70 bg-background px-2 text-[11px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-brand/60"
            />
          </div>
        )}
      </div>

      {subTab === "environment" ? (
        <DiagnosticsView />
      ) : (
        <div
          ref={logContainerRef}
          onScroll={handleScroll}
          className="h-[460px] overflow-auto rounded-xl border border-border/60 bg-background p-3.5 font-mono text-xs leading-relaxed"
        >
          {renderedLogs.length === 0 ? (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              {t.monitor.noLogs}
            </div>
          ) : (
            renderedLogs.map((entry) => (
              <div key={entry.id} className="flex gap-2.5 whitespace-pre-wrap break-all">
                <span className="shrink-0 select-none text-muted-foreground tabular-nums">
                  {formatTime(entry.timestampMs, locale)}
                </span>
                <span className="w-10 shrink-0 select-none text-muted-foreground">
                  {entry.stream === "system" ? "sys" : entry.stream === "stderr" ? "err" : "out"}
                </span>
                <span className={LEVEL_CLASS[entry.level]}>{entry.message}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
