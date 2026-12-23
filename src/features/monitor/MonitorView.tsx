import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  Square,
  Stethoscope,
  Terminal,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DiagnosticsView } from "@/features/diagnostics/DiagnosticsView";
import { useI18n } from "@/i18n/useI18n";
import {
  extractUnknownArguments,
  extractVramOomContextError,
  stepDownContext,
} from "@/lib/modelSwitch";
import { SERVER_STATUS_META } from "@/lib/status";
import { openExternalUrl, pickSavePath } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractServerEndpoint } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { LogLevel, LogStream } from "@/types/config";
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
  const loadedModelsBusy = useBasaltStore((s) => s.loadedModelsBusy);
  const busyAction = useBasaltStore((s) => s.busyAction);
  const refreshLoadedModels = useBasaltStore((s) => s.refreshLoadedModels);
  const unloadLoadedModel = useBasaltStore((s) => s.unloadLoadedModel);
  const stopBasaltProcess = useBasaltStore((s) => s.stopBasaltProcess);
  const stopAllModels = useBasaltStore((s) => s.stopAllModels);
  const removeFlagsAndRestart = useBasaltStore((s) => s.removeFlagsAndRestart);
  const lowerContextAndRestart = useBasaltStore((s) => s.lowerContextAndRestart);
  const config = useBasaltStore((s) => s.config);
  const logs = useBasaltStore((s) => s.logs);
  const clearLogs = useBasaltStore((s) => s.clearLogs);
  const exportLogs = useBasaltStore((s) => s.exportLogs);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const notify = useBasaltStore((s) => s.notify);

  const [subTab, setSubTab] = useState<"logs" | "environment">("logs");
  const [query, setQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<"all" | LogLevel>("all");
  const [streamFilter, setStreamFilter] = useState<"all" | LogStream>("all");
  const [autoScroll, setAutoScroll] = useState(true);
  const { copied: copiedUrl, copy } = useCopyFeedback();

  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const endpoint = extractServerEndpoint(config);
  const meta = SERVER_STATUS_META[snapshot.status];

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== "all" && entry.level !== levelFilter) return false;
      if (streamFilter !== "all" && entry.stream !== streamFilter) return false;
      if (q && !entry.message.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, query, levelFilter, streamFilter]);

  const renderedLogs = useMemo(
    () =>
      filteredLogs.length > MAX_RENDERED_LOGS
        ? filteredLogs.slice(-MAX_RENDERED_LOGS)
        : filteredLogs,
    [filteredLogs],
  );

  useEffect(() => {
    void refreshLoadedModels();
  }, [refreshLoadedModels, snapshot.pid, snapshot.status]);

  useEffect(() => {
    if (!autoScroll || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [renderedLogs, autoScroll]);

  const activeModelsList = loadedModels?.models ?? [];
  const activeProcesses = loadedModels?.processes ?? [];
  const unknownArgs = useMemo(() => extractUnknownArguments(logs), [logs]);
  const oomError = useMemo(() => extractVramOomContextError(logs), [logs]);
  const nextContextStep = oomError ? stepDownContext(oomError.context) : null;
  const hasVisionEnabled = Boolean(config.models[0]?.vision);
  const canStopAny =
    snapshot.pid !== null ||
    activeProcesses.length > 0 ||
    activeModelsList.some((m) => m.status === "loaded" || m.status === "loading");

  const handleScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom > 60 && autoScroll) {
      setAutoScroll(false);
    }
  };

  const handleCopyApiUrl = async () => {
    if (await copy(endpoint.apiBaseUrl)) {
      notify("success", `URL copiada: ${endpoint.apiBaseUrl}`);
    }
  };

  const handleExportLogs = async () => {
    const picked = await pickSavePath({
      title: "Exportar logs de Basalt",
      defaultPath: "basalt-logs.txt",
      filters: [{ name: "Texto", extensions: ["txt", "log"] }],
    });
    if (!picked) return;
    const text = filteredLogs
      .map((l) => `[${formatTime(l.timestampMs, locale)}] [${l.stream}] [${l.level.toUpperCase()}] ${l.message}`)
      .join("\n");
    await exportLogs(picked, text);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{t.monitor.statusTitle}</CardTitle>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {snapshot.commandLine ?? `http://${endpoint.host}:${endpoint.port}/health`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {snapshot.pid === null && health?.reachable && (
                  <Badge variant="success">
                    {t.extra.externalBadge} · {t.status[health.status]}
                  </Badge>
                )}
                <Badge variant={meta.variant}>
                  {t.status[snapshot.status]}
                  {snapshot.loadPercent !== null && snapshot.status === "loading"
                    ? ` · ${snapshot.loadPercent.toFixed(0)}%`
                    : ""}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 divide-y divide-border/50 border-t border-border/50 pt-4 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="pb-3 sm:pr-4 sm:pb-0">
                <p className="text-[11px] text-muted-foreground">PID</p>
                <p className="mt-1 font-mono text-sm font-medium tabular-nums">
                  {snapshot.pid ?? "—"}
                </p>
              </div>
              <div className="pb-3 sm:px-4 sm:pb-0">
                <p className="text-[11px] text-muted-foreground">{t.extra.monitorModel}</p>
                <p
                  className="mt-1 truncate font-mono text-sm font-medium"
                  title={snapshot.model ?? health?.model ?? ""}
                >
                  {snapshot.model ?? health?.model ?? "—"}
                </p>
              </div>
              <div className="pt-3 sm:px-4 sm:pt-0">
                <p className="text-[11px] text-muted-foreground">{t.extra.monitorContext}</p>
                <p className="mt-1 font-mono text-sm font-medium tabular-nums">
                  {(snapshot.maxContext ?? health?.maxContext)?.toLocaleString(locale) ?? "—"}
                </p>
              </div>
              <div className="pt-3 sm:pl-4 sm:pt-0">
                <p className="text-[11px] text-muted-foreground">/health</p>
                <p className="mt-1 font-mono text-sm font-medium tabular-nums">
                  {health?.reachable ? `HTTP ${health.httpStatus}` : t.extra.monitorNoResponse}
                </p>
              </div>
            </div>

            {(snapshot.lastError || snapshot.message) && (
              <p
                className={`border-t border-border/50 pt-3 font-mono text-xs ${
                  snapshot.lastError ? "text-destructive" : "text-muted-foreground"
                }`}
              >
                {snapshot.lastError ?? snapshot.message}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>{t.monitor.quickActions}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-between"
              onClick={() => setActiveSection("agents")}
            >
              {t.monitor.launchAgent}
              <Bot className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-between text-foreground/90"
              onClick={() => void openExternalUrl(endpoint.dashboardUrl)}
            >
              {t.monitor.openDashboard}
              <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-between text-foreground/90"
              onClick={() => void openExternalUrl(endpoint.docsUrl)}
            >
              {t.monitor.openDocs}
              <BookOpen className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-between font-mono text-[11px] text-muted-foreground"
              onClick={() => void handleCopyApiUrl()}
            >
              <span className="truncate">{endpoint.apiBaseUrl}</span>
              {copiedUrl ? (
                <Check className="h-3.5 w-3.5 text-success" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </Button>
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
          </div>
        </div>
      )}

      {loadedModels?.telemetry && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>{t.extra.telemetryTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-[11px] text-muted-foreground">
                {loadedModels.telemetry.gpu?.name ?? "GPU"}
              </p>
              <p className="mt-0.5 font-mono font-medium tabular-nums">
                {loadedModels.telemetry.gpu?.usedMib != null && loadedModels.telemetry.gpu?.totalMib != null
                  ? `${(loadedModels.telemetry.gpu.usedMib / 1024).toFixed(1)} / ${(loadedModels.telemetry.gpu.totalMib / 1024).toFixed(1)} GiB`
                  : "—"}
                {loadedModels.telemetry.gpu?.utilPct != null
                  ? ` · ${loadedModels.telemetry.gpu.utilPct.toFixed(0)}%`
                  : ""}
              </p>
              {(loadedModels.telemetry.gpu?.tempC != null || loadedModels.telemetry.gpu?.powerW != null) && (
                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {loadedModels.telemetry.gpu?.tempC != null ? `${Math.round(loadedModels.telemetry.gpu.tempC)} °C` : ""}
                  {loadedModels.telemetry.gpu?.tempC != null && loadedModels.telemetry.gpu?.powerW != null ? " · " : ""}
                  {loadedModels.telemetry.gpu?.powerW != null ? `${Math.round(loadedModels.telemetry.gpu.powerW)} W` : ""}
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">RAM</p>
              <p className="mt-0.5 font-mono font-medium tabular-nums">
                {loadedModels.telemetry.ram?.usedGib != null && loadedModels.telemetry.ram?.totalGib != null
                  ? `${loadedModels.telemetry.ram.usedGib.toFixed(1)} / ${loadedModels.telemetry.ram.totalGib.toFixed(1)} GiB`
                  : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">{t.extra.telemetrySlots}</p>
              <p className="mt-0.5 font-mono font-medium tabular-nums">
                {loadedModels.telemetry.concurrency?.running ?? 0} running · {loadedModels.telemetry.concurrency?.queued ?? 0} queued
              </p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">{t.extra.telemetryUptime}</p>
              <p className="mt-0.5 font-mono font-medium tabular-nums">
                {formatUptime(loadedModels.telemetry.uptimeS)}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
          <div>
            <CardTitle>{t.extra.activeModelsTitle}</CardTitle>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {t.extra.activeModelsDesc}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              disabled={loadedModelsBusy}
              onClick={() => void refreshLoadedModels()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadedModelsBusy ? "animate-spin" : ""}`} />
              {t.extra.activeModelsRefresh}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!canStopAny || busyAction !== null}
              onClick={() => void stopAllModels()}
            >
              <Square className="h-3 w-3 fill-current" />
              {t.extra.activeModelsStopAll}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {activeModelsList.length === 0 && activeProcesses.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t.extra.activeModelsEmpty}</p>
          ) : (
            <div className="divide-y divide-border/50">
              {activeModelsList.map((m) => {
                const isLoaded = m.status === "loaded" || m.status === "loading";
                return (
                  <div
                    key={`model-${m.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-mono text-xs font-medium text-foreground">
                          {m.id}
                        </span>
                        <Badge variant={isLoaded ? "success" : "outline"}>
                          {m.asleep ? "asleep" : m.status}
                        </Badge>
                        {m.contextLength ? (
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                            {m.contextLength.toLocaleString(locale)} ctx
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {isLoaded && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyAction !== null}
                        onClick={() => void unloadLoadedModel(m.id)}
                      >
                        <Square className="h-3 w-3" />
                        {t.extra.activeModelsUnload}
                      </Button>
                    )}
                  </div>
                );
              })}

              {activeProcesses.map((proc) => (
                <div
                  key={`proc-${proc.pid}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-medium text-foreground tabular-nums">
                        PID {proc.pid}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {proc.name}
                      </span>
                      <Badge variant={proc.managed ? "secondary" : "warning"}>
                        {proc.managed ? t.extra.activeModelsManaged : t.extra.activeModelsExternal}
                      </Badge>
                    </div>
                    {proc.commandLine && (
                      <p
                        className="truncate font-mono text-[11px] text-muted-foreground/80"
                        title={proc.commandLine}
                      >
                        {proc.commandLine}
                      </p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busyAction !== null}
                    onClick={() => void stopBasaltProcess(proc.pid)}
                  >
                    <Square className="h-3 w-3 fill-current" />
                    {t.extra.activeModelsStopProc}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div
        role="tablist"
        aria-label={t.nav.monitor}
        className="flex items-center gap-1 border-b border-border/60 pb-2"
      >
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
          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
            {logs.length}
          </span>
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

      {subTab === "environment" ? (
        <DiagnosticsView />
      ) : (
        <Card className="flex flex-col">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-3.5 w-3.5 text-muted-foreground" />
            <CardTitle>{t.monitor.logsTitle}</CardTitle>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {renderedLogs.length < filteredLogs.length
                ? `${renderedLogs.length}/${filteredLogs.length} (${logs.length})`
                : `${filteredLogs.length} / ${logs.length}`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              className="h-7.5 w-40 text-xs"
              placeholder={t.monitor.filterPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Select
              className="h-8 w-auto min-w-[7.5rem] pr-2 text-xs"
              aria-label={t.extra.monitorLevelAria}
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as "all" | LogLevel)}
            >
              <option value="all">{t.extra.monitorLevelAll}</option>
              <option value="debug">debug</option>
              <option value="info">info</option>
              <option value="warn">warn</option>
              <option value="error">error</option>
            </Select>
            <Select
              className="h-8 w-auto min-w-[8.25rem] pr-2 text-xs"
              aria-label={t.extra.monitorStreamAria}
              value={streamFilter}
              onChange={(e) => setStreamFilter(e.target.value as "all" | LogStream)}
            >
              <option value="all">{t.extra.monitorStreamAll}</option>
              <option value="stdout">stdout</option>
              <option value="stderr">stderr</option>
              <option value="system">system</option>
            </Select>
            <Button
              size="sm"
              variant={autoScroll ? "secondary" : "ghost"}
              aria-pressed={autoScroll}
              onClick={() => setAutoScroll((v) => !v)}
              title={t.extra.monitorAutoScrollAria}
            >
              {autoScroll ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {t.monitor.autoScroll}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleExportLogs()}
              disabled={filteredLogs.length === 0}
            >
              <Download className="h-3 w-3" />
              {t.monitor.exportLogs}
            </Button>
            <ConfirmButton
              size="sm"
              variant="ghost"
              disabled={logs.length === 0}
              confirmLabel={t.extra.monitorClearLogsConfirm}
              cancelLabel={t.extra.profileCancel}
              onConfirm={() => void clearLogs()}
            >
              <Trash2 className="h-3 w-3" />
              {t.monitor.clearLogs}
            </ConfirmButton>
          </div>
        </CardHeader>
        <CardContent>
          <div
            ref={logContainerRef}
            onScroll={handleScroll}
            className="h-[440px] overflow-auto rounded-lg bg-[#08090c] p-3.5 font-mono text-xs leading-relaxed"
          >
            {filteredLogs.length === 0 ? (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                {logs.length === 0
                  ? t.monitor.noLogs
                  : "—"}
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
        </CardContent>
      </Card>
      )}
    </div>
  );
}
