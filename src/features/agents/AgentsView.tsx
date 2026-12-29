import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  FileJson,
  FolderOpen,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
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
import { PathField } from "@/components/ui/path-field";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/useI18n";
import { collectModelOptions, resolveActiveServer } from "@/lib/status";
import { readStorage, writeStorage } from "@/lib/storage";
import { api, isTauriRuntime, pickDirectory, revealPathInFolder } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractCliApiKey } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { DetectedAgent, LaunchAgentResult } from "@/types/config";

const JSON_CONFIG_AGENTS = new Set(["claude", "opencode", "pi"]);
const GLOBAL_CONFIG_HINTS: Record<string, string> = {
  claude: "~/.claude/settings.json",
  opencode: "~/.config/opencode/opencode.json",
  pi: "~/.pi/agent/models.json",
  hermes: "~/.hermes/config.yaml",
  codex: "~/.codex/config.toml",
  qwen: "~/.qwen/settings.json",
  aider: "~/.aider.conf.yml",
  goose: "~/.config/goose/config.yaml",
};
const WORKDIRS_STORAGE_KEY = "basalt-desktop-agent-workdirs";

function readWorkdirs(): Record<string, string> {
  try {
    const raw = readStorage(WORKDIRS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function formatContextLabel(ctx?: number): string {
  if (!ctx || !Number.isFinite(ctx) || ctx <= 0) return "—";
  if (ctx >= 1024 && ctx % 1024 === 0) return `${ctx / 1024}K`;
  return ctx.toLocaleString();
}

export function AgentsView() {
  const { t } = useI18n();
  const config = useBasaltStore((s) => s.config);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const busyAction = useBasaltStore((s) => s.busyAction);
  const startServer = useBasaltStore((s) => s.startServer);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const preferredModel = useBasaltStore((s) => s.preferredModel);
  const setPreferredModel = useBasaltStore((s) => s.setPreferredModel);
  const notify = useBasaltStore((s) => s.notify);

  const [agents, setAgents] = useState<DetectedAgent[]>([]);
  const [scanning, setScanning] = useState(false);
  const [workdirs, setWorkdirs] = useState<Record<string, string>>(readWorkdirs);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [pendingOfflineAgent, setPendingOfflineAgent] = useState<DetectedAgent | null>(null);
  const [lastLaunch, setLastLaunch] = useState<LaunchAgentResult | null>(null);
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const { copy } = useCopyFeedback();

  const workingDir = workdirs["__default__"] ?? "";
  const setDefaultWorkdir = (dir: string) => {
    setWorkdirs((prev) => {
      const next = { ...prev, __default__: dir };
      writeStorage(WORKDIRS_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const {
    targetHost,
    targetPort,
    displayHost,
    activeModel: defaultModel,
    serverOnline,
  } = resolveActiveServer(config, snapshot, health);

  const modelOptions = useMemo(
    () => collectModelOptions(defaultModel, config.models),
    [config.models, defaultModel],
  );
  const { activeModel, activeContext, activeContextSource } = resolveActiveServer(
    config,
    snapshot,
    health,
    preferredModel,
  );

  const scanAgents = async () => {
    if (!isTauriRuntime()) return;
    setScanning(true);
    try {
      const list = await api.detectAgents();
      setAgents(list);
      const count = list.filter((a) => a.installed).length;
      if (count === 0) notify("info", t.extra.agentsNoneInstalled);
    } catch (err) {
      notify("error", String(err));
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void scanAgents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBrowseDir = async () => {
    const picked = await pickDirectory(t.agents.workdirLabel);
    if (picked) setDefaultWorkdir(picked);
  };

  const executeLaunch = async (agent: DetectedAgent) => {
    setLaunchingId(agent.id);
    setPendingOfflineAgent(null);
    const chosenDir = (workdirs[agent.id] || workingDir || "").trim() || undefined;
    try {
      const result = await api.launchAgent({
        agentId: agent.id,
        host: targetHost,
        port: targetPort,
        model: activeModel,
        maxContext: activeContext,
        apiKey: extractCliApiKey(extraArgsRaw),
        workingDir: chosenDir,
      });
      setLastLaunch(result);
      setShowJsonPreview(false);
      if (chosenDir) {
        setWorkdirs((prev) => {
          const next = { ...prev, [agent.id]: chosenDir };
          writeStorage(WORKDIRS_STORAGE_KEY, JSON.stringify(next));
          return next;
        });
      }
      notify("success", `${agent.name} → ${result.endpoint}`);
    } catch (err) {
      notify("error", String(err));
    } finally {
      setLaunchingId(null);
    }
  };

  const handlePreviewAgent = async (agent: DetectedAgent) => {
    if (!isTauriRuntime()) {
      notify("info", t.extra.agentsTauriOnly);
      return;
    }
    setPreviewingId(agent.id);
    const chosenDir = (workdirs[agent.id] || workingDir || "").trim() || undefined;
    try {
      const preview = await api.getAgentConfigPreview({
        agentId: agent.id,
        host: targetHost,
        port: targetPort,
        model: activeModel,
        maxContext: activeContext,
        apiKey: extractCliApiKey(extraArgsRaw),
        workingDir: chosenDir,
      });
      setLastLaunch(preview);
      setShowJsonPreview(Boolean(preview.configPreview));
    } catch (err) {
      notify("error", String(err));
    } finally {
      setPreviewingId(null);
    }
  };

  const handleLaunchClick = (agent: DetectedAgent) => {
    if (!serverOnline) {
      setPendingOfflineAgent(agent);
      return;
    }
    void executeLaunch(agent);
  };

  const installedAgents = useMemo(() => agents.filter((a) => a.installed), [agents]);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-3.5 w-3.5 text-muted-foreground" />
              {t.agents.title}
            </CardTitle>
            <CardDescription className="mt-1">{t.agents.subtitle}</CardDescription>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={scanning}
            onClick={() => void scanAgents()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? t.agents.detectingBtn : t.agents.detectBtn}
          </Button>
        </CardHeader>
        <CardContent className="grid gap-x-6 gap-y-4 md:grid-cols-2">
          <PathField
            id="agent-workdir"
            label={t.agents.workdirLabel}
            value={workingDir}
            placeholder={t.extra.agentsWorkdirPh}
            browseTitle={t.agents.workdirLabel}
            onChange={setDefaultWorkdir}
            onBrowse={() => void handleBrowseDir()}
          />

          <div className="grid grid-cols-3 divide-x divide-border/50 self-end pb-1 text-xs">
            <div className="pr-3">
              <p className="text-[11px] text-muted-foreground">{t.agents.endpointLabel}</p>
              <p className="mt-0.5 truncate font-mono font-medium">
                http://{displayHost}:{targetPort}
              </p>
            </div>
            <div className="px-3">
              <p className="text-[11px] text-muted-foreground">{t.agents.modelLabel}</p>
              <div className="mt-0.5 flex items-center gap-2">
                {modelOptions.length > 1 ? (
                  <Select
                    aria-label={t.agents.modelLabel}
                    className="h-8 w-auto min-w-[8rem] pr-2 font-mono text-[11px]"
                    value={activeModel}
                    onChange={(e) => setPreferredModel(e.target.value)}
                  >
                    {modelOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="truncate font-mono font-medium">{activeModel}</span>
                )}
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${serverOnline ? "bg-success" : "bg-warning"}`}
                  />
                  {serverOnline ? t.chat.online : t.chat.offline}
                </span>
              </div>
            </div>
            <div className="pl-3">
              <p className="text-[11px] text-muted-foreground">{t.extra.monitorContext}</p>
              <div
                className="mt-0.5 flex items-center gap-1.5 font-mono font-medium"
                title={
                  activeContext
                    ? `${activeContext.toLocaleString()} tokens (${
                        activeContextSource === "server" ? t.chat.online : t.nav.configurator
                      })`
                    : `${t.extra.monitorContext}: 32K (fallback)`
                }
              >
                <span className="truncate">{formatContextLabel(activeContext)}</span>
                {activeContextSource !== "none" && (
                  <Badge variant="outline" className="text-[9px] font-sans font-normal">
                    {activeContextSource === "server" ? t.chat.online : t.nav.configurator}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-start gap-2.5 rounded-xl border border-success/30 bg-success/[0.07] px-4 py-3 text-xs">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">{t.extra.agentsIsolationTitle}</p>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {t.extra.agentsIsolationDesc}
          </p>
        </div>
      </div>

      {pendingOfflineAgent && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs">
          <span className="text-foreground">
            {pendingOfflineAgent.name} — {t.extra.agentsOfflineWarn}{" "}
            <span className="font-mono text-muted-foreground">:{targetPort}</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              disabled={busyAction !== null || launchingId !== null}
              onClick={() => {
                const target = pendingOfflineAgent;
                void startServer().then((ok) => {
                  if (ok) void executeLaunch(target);
                });
              }}
            >
              <Play className="h-3 w-3 fill-current" />
              {t.extra.agentsStartAndLaunch}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={launchingId !== null}
              onClick={() => void executeLaunch(pendingOfflineAgent)}
            >
              {t.extra.agentsLaunchAnyway}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPendingOfflineAgent(null)}>
              {t.extra.profileCancel}
            </Button>
          </div>
        </div>
      )}

      {lastLaunch && (
        <div className="space-y-2 rounded-lg bg-card px-3 py-2.5 ring-1 ring-border/70">
          <div className="flex items-center gap-2">
            <Terminal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-foreground/90">
              {lastLaunch.commandPreview}
            </code>
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0"
              onClick={() => {
                void copy(lastLaunch.commandPreview).then((ok) => {
                  if (ok) notify("success", t.extra.copiedLabel);
                });
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              {t.chat.copy}
            </Button>
          </div>
          {lastLaunch.configPath && (
            <div className="space-y-2 border-t border-border/50 pt-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <FileJson className="h-3.5 w-3.5 shrink-0 text-brand" />
                <span className="shrink-0">{t.extra.agentsConfigLabel}:</span>
                <code
                  className="min-w-0 flex-1 truncate font-mono text-foreground/85"
                  title={lastLaunch.configPath}
                >
                  {lastLaunch.configPath}
                </code>
                {lastLaunch.configPreview && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="shrink-0 text-[11px]"
                    onClick={() => setShowJsonPreview((v) => !v)}
                  >
                    <FileJson className="h-3 w-3" />
                    {t.extra.agentsViewJson}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0 text-[11px]"
                  onClick={() => {
                    void revealPathInFolder(lastLaunch.configPath ?? "").catch((err) =>
                      notify("error", String(err)),
                    );
                  }}
                >
                  <FolderOpen className="h-3 w-3" />
                  {t.extra.agentsOpenFolder}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="shrink-0 text-[11px]"
                  onClick={() => {
                    void copy(lastLaunch.configPath ?? "").then((ok) => {
                      if (ok) notify("success", t.extra.copiedLabel);
                    });
                  }}
                >
                  <Copy className="h-3 w-3" />
                  {t.extra.agentsCopyPath}
                </Button>
              </div>
              {showJsonPreview && lastLaunch.configPreview && (
                <pre className="max-h-60 overflow-auto rounded-lg bg-background p-3 font-mono text-[11px] text-foreground/90">
                  {lastLaunch.configPreview}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {t.agents.detectedLabel}: <span className="text-foreground">{installedAgents.length}</span>
        </span>
      </div>

      {installedAgents.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-xs text-muted-foreground">
            {isTauriRuntime()
              ? scanning
                ? t.agents.detectingBtn
                : t.extra.agentsNoneInstalled
              : t.extra.agentsTauriOnly}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {installedAgents.map((agent) => {
            const usesJson = JSON_CONFIG_AGENTS.has(agent.id);
            const globalHint = GLOBAL_CONFIG_HINTS[agent.id];
            const customDir = workdirs[agent.id]?.trim();
            return (
              <Card key={agent.id} className="border-border/80">
                <CardHeader className="space-y-1.5 pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-xs font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                      {agent.name}
                    </CardTitle>
                    <Badge variant={usesJson ? "secondary" : "outline"} className="text-[10px]">
                      {usesJson ? t.extra.agentsModeJson : t.extra.agentsModeCli}
                    </Badge>
                  </div>
                  <p
                    className="truncate font-mono text-[11px] text-muted-foreground"
                    title={agent.executablePath ?? undefined}
                  >
                    {agent.executablePath}
                  </p>
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    {usesJson
                      ? t.extra.agentsCardJsonSafe
                      : t.extra.agentsCardCliSafe}
                    {globalHint ? (
                      <span className="ml-1 font-mono text-[10px] text-foreground/75">
                        ({globalHint} {t.extra.agentsUntouched})
                      </span>
                    ) : null}
                  </p>
                  {customDir && (
                    <div className="flex items-center gap-1.5 rounded-md bg-secondary/40 px-2 py-1 text-[10px] text-muted-foreground">
                      <FolderOpen className="h-3 w-3 shrink-0" />
                      <span className="min-w-0 flex-1 truncate font-mono" title={customDir}>
                        {customDir}
                      </span>
                      <button
                        type="button"
                        aria-label={`${t.extra.agentsWorkdirClearAria} (${agent.name})`}
                        className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setWorkdirs((prev) => {
                            const next = { ...prev };
                            delete next[agent.id];
                            writeStorage(WORKDIRS_STORAGE_KEY, JSON.stringify(next));
                            return next;
                          });
                        }}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="flex items-center gap-2">
                  <Button
                    className="flex-1"
                    size="sm"
                    variant="secondary"
                    disabled={launchingId !== null}
                    onClick={() => handleLaunchClick(agent)}
                  >
                    <Play className="h-3 w-3 fill-current" />
                    {launchingId === agent.id ? "…" : `${t.agents.launchPrefix} ${agent.name}`}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={previewingId === agent.id}
                    onClick={() => void handlePreviewAgent(agent)}
                    title={usesJson ? t.extra.agentsViewJson : t.extra.agentsPreviewCmd}
                  >
                    {usesJson ? (
                      <FileJson className="h-3.5 w-3.5" />
                    ) : (
                      <Terminal className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden xl:inline">
                      {usesJson ? t.extra.agentsViewJson : t.extra.agentsPreviewCmd}
                    </span>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
