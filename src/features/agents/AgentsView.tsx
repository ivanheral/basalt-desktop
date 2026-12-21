import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  FolderOpen,
  Play,
  RefreshCw,
  Terminal,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { modelAliasFromPath } from "@/lib/status";
import { api, isTauriRuntime, pickDirectory } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractServerEndpoint, splitCliArgs } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { DetectedAgent, LaunchAgentResult } from "@/types/config";

function extractCliApiKey(extraArgsRaw: string): string | undefined {
  const { args } = splitCliArgs(extraArgsRaw);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--api-key" && args[i + 1]) return args[i + 1];
    if (args[i].startsWith("--api-key=")) return args[i].slice("--api-key=".length);
  }
  return undefined;
}

export function AgentsView() {
  const config = useBasaltStore((s) => s.config);
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const extraArgsRaw = useBasaltStore((s) => s.extraArgsRaw);
  const notify = useBasaltStore((s) => s.notify);

  const [agents, setAgents] = useState<DetectedAgent[]>([]);
  const [scanning, setScanning] = useState(false);
  const [workingDir, setWorkingDir] = useState("");
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [lastLaunch, setLastLaunch] = useState<LaunchAgentResult | null>(null);
  const { copy } = useCopyFeedback();

  const endpoint = extractServerEndpoint(config);
  const targetHost = snapshot.pid !== null ? snapshot.host : endpoint.host;
  const targetPort = snapshot.pid !== null ? snapshot.port : endpoint.port;

  const activeModel = useMemo(() => {
    const first = config.models[0];
    return (
      health?.model ??
      snapshot.model ??
      first?.alias ??
      (first?.model ? modelAliasFromPath(first.model) : "basalt-local")
    );
  }, [config.models, health?.model, snapshot.model]);

  const activeContext =
    health?.maxContext ?? snapshot.maxContext ?? config.models[0]?.["max-context"];

  const serverOnline =
    snapshot.status === "ready" || (health?.reachable && health.status === "ready");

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
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="h-4 w-4 text-primary" />
              Agentes de programación conectados a Basalt
            </CardTitle>
            <CardDescription>
              Detecta los agentes CLI instalados en tu equipo y lánzalos en una nueva terminal preconfigurados para apuntar al servidor Basalt activo (sin alterar tus archivos de configuración globales).
            </CardDescription>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={scanning}
            onClick={() => void scanAgents()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? "Detectando…" : "Detectar agentes"}
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="agent-workdir">Carpeta de proyecto (opcional)</Label>
            <div className="flex gap-2">
              <Input
                id="agent-workdir"
                className="font-mono text-xs"
                placeholder="Vacío = tu carpeta de usuario"
                value={workingDir}
                onChange={(e) => setWorkingDir(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Examinar carpeta de proyecto"
                onClick={() => void handleBrowseDir()}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
              <p className="text-muted-foreground">Endpoint destino</p>
              <p className="mt-0.5 truncate font-mono font-medium">
                http://{targetHost === "0.0.0.0" ? "127.0.0.1" : targetHost}:{targetPort}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
              <p className="text-muted-foreground">Modelo · Estado</p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="truncate font-mono font-medium">{activeModel}</span>
                <Badge variant={serverOnline ? "success" : "warning"} className="shrink-0 text-[10px]">
                  {serverOnline ? "Online" : "Offline"}
                </Badge>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {lastLaunch && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Terminal className="h-4 w-4 text-primary" />
                Último comando lanzado ({lastLaunch.agentId})
              </CardTitle>
              <Button
                size="sm"
                variant="outline"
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
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-md border border-border bg-[#07090c] px-3 py-2 font-mono text-xs text-emerald-300">
              {lastLaunch.commandPreview}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          Agentes detectados: <strong className="text-foreground">{installedCount}</strong> / {agents.length}
        </span>
        {!serverOnline && (
          <span className="text-warning">
            Aviso: no se detecta Basalt activo en el puerto {targetPort}; lánzalo antes o asegúrate de que responda.
          </span>
        )}
      </div>

      {agents.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-xs text-muted-foreground">
            {isTauriRuntime()
              ? "Pulsa Detectar agentes para escanear tu sistema."
              : "La detección de agentes requiere ejecutarse dentro de la app de escritorio Tauri."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => (
            <Card
              key={agent.id}
              className={agent.installed ? "border-border" : "border-border/50 opacity-65"}
            >
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    {agent.installed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                    {agent.name}
                  </CardTitle>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {agent.protocol}
                  </Badge>
                </div>
                <CardDescription className="text-xs">{agent.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {agent.executablePath ? (
                  <p
                    className="truncate rounded border border-border/70 bg-background/50 px-2 py-1 font-mono text-[11px] text-muted-foreground"
                    title={agent.executablePath}
                  >
                    {agent.executablePath}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">No instalado o no encontrado.</p>
                )}
                <Button
                  className="w-full"
                  size="sm"
                  disabled={!agent.installed || launchingId !== null}
                  onClick={() => void handleLaunch(agent)}
                >
                  <Play className="h-3.5 w-3.5" />
                  {launchingId === agent.id ? "Lanzando…" : `Lanzar ${agent.name}`}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
