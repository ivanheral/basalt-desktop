import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  Pause,
  Play,
  Terminal,
  Trash2,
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
import { Select } from "@/components/ui/select";
import { SERVER_STATUS_META } from "@/lib/status";
import { openExternalUrl, pickSavePath } from "@/lib/tauri";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import { extractServerEndpoint } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { LogLevel, LogStream } from "@/types/config";

const LEVEL_CLASS: Record<LogLevel, string> = {
  debug: "text-muted-foreground",
  info: "text-foreground/90",
  warn: "text-warning",
  error: "text-destructive",
};

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("es-ES", { hour12: false });
}

export function MonitorView() {
  const snapshot = useBasaltStore((s) => s.serverSnapshot);
  const health = useBasaltStore((s) => s.health);
  const config = useBasaltStore((s) => s.config);
  const logs = useBasaltStore((s) => s.logs);
  const clearLogs = useBasaltStore((s) => s.clearLogs);
  const exportLogs = useBasaltStore((s) => s.exportLogs);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const notify = useBasaltStore((s) => s.notify);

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

  useEffect(() => {
    if (!autoScroll || !logContainerRef.current) return;
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [filteredLogs, autoScroll]);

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
      .map((l) => `[${formatTime(l.timestampMs)}] [${l.stream}] [${l.level.toUpperCase()}] ${l.message}`)
      .join("\n");
    await exportLogs(picked, text);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Estado en vivo del servidor</CardTitle>
              <div className="flex items-center gap-2">
                {snapshot.pid === null && health?.reachable && (
                  <Badge variant="success">
                    Externo · {health.status === "ready" ? "Listo" : "Activo"}
                  </Badge>
                )}
                <Badge variant={meta.variant}>
                  {meta.label}
                  {snapshot.loadPercent !== null && snapshot.status === "loading"
                    ? ` · ${snapshot.loadPercent.toFixed(0)}%`
                    : ""}
                </Badge>
              </div>
            </div>
            <CardDescription className="font-mono text-xs">
              {snapshot.commandLine ?? `http://${endpoint.host}:${endpoint.port}/health`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-xs sm:grid-cols-4">
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">PID</p>
              <p className="mt-1 font-mono text-sm font-medium">
                {snapshot.pid ?? "—"}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">Modelo activo</p>
              <p className="mt-1 truncate font-mono text-sm font-medium" title={snapshot.model ?? health?.model ?? ""}>
                {snapshot.model ?? health?.model ?? "—"}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">Contexto</p>
              <p className="mt-1 font-mono text-sm font-medium">
                {(snapshot.maxContext ?? health?.maxContext)?.toLocaleString("es-ES") ?? "—"}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">/health</p>
              <p className="mt-1 font-mono text-sm font-medium">
                {health?.reachable ? `HTTP ${health.httpStatus}` : "Sin respuesta"}
              </p>
            </div>
            {(snapshot.lastError || snapshot.message) && (
              <p
                className={`sm:col-span-4 font-mono text-xs ${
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
            <CardTitle className="text-base">Accesos rápidos</CardTitle>
            <CardDescription>
              Conecta clientes compatibles (OpenCode, Claude Code) o abre la UI web de Basalt.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button
              variant="default"
              size="sm"
              className="w-full justify-between"
              onClick={() => setActiveSection("agents")}
            >
              Detectar y lanzar agente
              <Bot className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-between"
              onClick={() => void openExternalUrl(endpoint.dashboardUrl)}
            >
              Abrir dashboard web
              <ExternalLink className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-between"
              onClick={() => void openExternalUrl(endpoint.docsUrl)}
            >
              Abrir documentación `/docs`
              <BookOpen className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-between font-mono text-xs"
              onClick={() => void handleCopyApiUrl()}
            >
              <span className="truncate">{endpoint.apiBaseUrl}</span>
              {copiedUrl ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="flex flex-col">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-primary" />
            <CardTitle className="text-base">Consola de logs en vivo</CardTitle>
            <Badge variant="outline" className="font-mono">
              {filteredLogs.length} / {logs.length}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="h-8 w-44 text-xs"
              placeholder="Filtrar texto…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Select
              className="h-8 w-28 text-xs"
              aria-label="Filtrar por nivel"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as "all" | LogLevel)}
            >
              <option value="all">Nivel: todos</option>
              <option value="debug">debug</option>
              <option value="info">info</option>
              <option value="warn">warn</option>
              <option value="error">error</option>
            </Select>
            <Select
              className="h-8 w-28 text-xs"
              aria-label="Filtrar por stream"
              value={streamFilter}
              onChange={(e) => setStreamFilter(e.target.value as "all" | LogStream)}
            >
              <option value="all">Stream: todos</option>
              <option value="stdout">stdout</option>
              <option value="stderr">stderr</option>
              <option value="system">system</option>
            </Select>
            <Button
              size="sm"
              variant={autoScroll ? "secondary" : "outline"}
              onClick={() => setAutoScroll((v) => !v)}
              title="Activar o pausar auto-scroll"
            >
              {autoScroll ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              Auto-scroll
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleExportLogs()}
              disabled={filteredLogs.length === 0}
            >
              <Download className="h-3.5 w-3.5" />
              Exportar
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void clearLogs()}
              disabled={logs.length === 0}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpiar
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div
            ref={logContainerRef}
            onScroll={handleScroll}
            className="h-[420px] overflow-auto rounded-md border border-border bg-[#07090c] p-3 font-mono text-xs leading-relaxed"
          >
            {filteredLogs.length === 0 ? (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                {logs.length === 0
                  ? "No hay logs todavía. Lanza Basalt para ver la salida en tiempo real."
                  : "Ninguna línea coincide con los filtros actuales."}
              </div>
            ) : (
              filteredLogs.map((entry) => (
                <div key={entry.id} className="flex gap-2 whitespace-pre-wrap break-all">
                  <span className="shrink-0 select-none text-muted-foreground/60">
                    {formatTime(entry.timestampMs)}
                  </span>
                  <span className="w-12 shrink-0 select-none text-muted-foreground/80">
                    [{entry.stream === "system" ? "sys" : entry.stream === "stderr" ? "err" : "out"}]
                  </span>
                  <span className={LEVEL_CLASS[entry.level]}>{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
