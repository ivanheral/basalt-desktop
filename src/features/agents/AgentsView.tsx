import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  Play,
  RefreshCw,
  Terminal,
  XCircle,
} from "lucide-react";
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
import { resolveActiveServer } from "@/lib/status";
import { api, isTauriRuntime, pickDirectory } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractCliApiKey } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { DetectedAgent, LaunchAgentResult } from "@/types/config";

export function AgentsView() {
  const { t } = useI18n();
  const config = useBasaltStore((s) => s.config);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const notify = useBasaltStore((s) => s.notify);

  const [agents, setAgents] = useState<DetectedAgent[]>([]);
  const [scanning, setScanning] = useState(false);
  const [workingDir, setWorkingDir] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [lastLaunch, setLastLaunch] = useState<LaunchAgentResult | null>(null);
  const { copy } = useCopyFeedback();

  const { targetHost, targetPort, displayHost, activeModel: defaultModel, activeContext, serverOnline } =
    resolveActiveServer(config, snapshot, health);
  const modelOptions = useMemo(
    () =>
      Array.from(
        new Set([
          defaultModel,
          ...config.models
            .map((m) => (m.alias || m.model.split(/[\\/]/).pop() || "").trim())
            .filter(Boolean),
        ]),
      ),
    [config.models, defaultModel],
  );
  const activeModel =
    selectedModel && modelOptions.includes(selectedModel) ? selectedModel : defaultModel;

  const scanAgents = async () => {
    if (!isTauriRuntime()) return;
    setScanning(true);
    try {
      const list = await api.detectAgents();
      setAgents(list);
      const count = list.filter((a) => a.installed).length;
      notify(
        count > 0 ? "success" : "info",
        count > 0
          ? `${count} agente(s) compatible(s) detectado(s).`
          : "No se detectaron agentes instalados en PATH ni rutas habituales.",
      );
    } catch (err) {
      notify("error", `Error al detectar agentes: ${String(err)}`);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void scanAgents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleBrowseDir = async () => {
    const picked = await pickDirectory("Carpeta de proyecto para el agente");
    if (picked) setWorkingDir(picked);
  };

  const handleLaunch = async (agent: DetectedAgent) => {
    setLaunchingId(agent.id);
    try {
      const result = await api.launchAgent({
        agentId: agent.id,
        host: targetHost,
        port: targetPort,
        model: activeModel,
        maxContext: activeContext,
        apiKey: extractCliApiKey(extraArgsRaw),
        workingDir: workingDir || undefined,
      });
      setLastLaunch(result);
      notify("success", `${agent.name} lanzado en terminal apuntando a ${result.endpoint}`);
    } catch (err) {
      notify("error", String(err));
    } finally {
      setLaunchingId(null);
    }
  };

  const installedCount = agents.filter((a) => a.installed).length;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-3.5 w-3.5 text-muted-foreground" />
              {t.agents.title}
            </CardTitle>
            <CardDescription className="mt-1">
              {t.agents.subtitle}
            </CardDescription>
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
            placeholder="Vacío = carpeta de usuario"
            browseTitle="Examinar carpeta de proyecto"
            onChange={setWorkingDir}
            onBrowse={() => void handleBrowseDir()}
          />

          <div className="grid grid-cols-2 divide-x divide-border/50 self-end pb-1 text-xs">
            <div className="pr-4">
              <p className="text-[11px] text-muted-foreground">{t.agents.endpointLabel}</p>
              <p className="mt-0.5 truncate font-mono font-medium">
                http://{displayHost}:{targetPort}
              </p>
            </div>
            <div className="pl-4">
              <p className="text-[11px] text-muted-foreground">{t.agents.modelLabel}</p>
              <div className="mt-0.5 flex items-center gap-2">
                {modelOptions.length > 1 ? (
                  <Select
                    aria-label={t.agents.modelLabel}
                    className="h-6 w-auto min-w-[8rem] pr-2 font-mono text-[11px]"
                    value={activeModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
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
                  {serverOnline ? "Online" : "Offline"}
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {lastLaunch && (
        <div className="flex items-center gap-2 rounded-lg bg-card px-3 py-2 ring-1 ring-border/70">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-foreground/85">
            {lastLaunch.commandPreview}
          </code>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 shrink-0 px-2"
            onClick={() => {
              void copy(lastLaunch.commandPreview).then((ok) => {
                if (ok) notify("success", "Comando copiado al portapapeles.");
              });
            }}
          >
            <Copy className="h-3.5 w-3.5" />
            Copiar
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {t.agents.detectedLabel}: <span className="text-foreground">{installedCount}</span> / {agents.length}
        </span>
        {!serverOnline && (
          <span className="text-warning/90">
            Basalt no responde en el puerto {targetPort}.
          </span>
        )}
      </div>

      {agents.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-xs text-muted-foreground">
            {isTauriRuntime()
              ? "Pulsa Detectar para escanear tu sistema."
              : "La detección de agentes requiere la app de escritorio Tauri."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => (
            <Card
              key={agent.id}
              className={agent.installed ? "border-border/80" : "border-border/50 opacity-55"}
            >
              <CardHeader className="space-y-1.5 pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-xs font-medium">
                    {agent.installed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    {agent.name}
                  </CardTitle>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {agent.protocol}
                  </span>
                </div>
                <CardDescription className="text-[11px]">{agent.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p
                  className="truncate font-mono text-[11px] text-muted-foreground/80"
                  title={agent.executablePath ?? undefined}
                >
                  {agent.executablePath ?? "No encontrado"}
                </p>
                <Button
                  className="w-full"
                  size="sm"
                  variant={agent.installed ? "secondary" : "ghost"}
                  disabled={!agent.installed || launchingId !== null}
                  onClick={() => void handleLaunch(agent)}
                >
                  <Play className="h-3 w-3 fill-current" />
                  {launchingId === agent.id ? "…" : `${t.agents.launchPrefix} ${agent.name}`}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
