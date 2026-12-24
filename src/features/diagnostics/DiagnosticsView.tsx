import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  MemoryStick,
  Settings,
  ShieldCheck,
  Sparkles,
  Stethoscope,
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
import { useI18n } from "@/i18n/useI18n";
import { formatBytes } from "@/schemas/basaltConfig";
import { useBasaltStore } from "@/stores/useBasaltStore";

export function DiagnosticsView() {
  const { t } = useI18n();
  const settings = useBasaltStore((s) => s.settings);
  const setSettingsOpen = useBasaltStore((s) => s.setSettingsOpen);
  const doctorReport = useBasaltStore((s) => s.doctorReport);
  const doctorRunning = useBasaltStore((s) => s.doctorRunning);
  const runDoctor = useBasaltStore((s) => s.runDoctor);
  const probeResult = useBasaltStore((s) => s.probeResult);
  const probeRunning = useBasaltStore((s) => s.probeRunning);
  const runProbe = useBasaltStore((s) => s.runProbe);
  const supportedFlags = useBasaltStore((s) => s.supportedFlags);
  const fetchSupportedFlags = useBasaltStore((s) => s.fetchSupportedFlags);
  const runConfigCheck = useBasaltStore((s) => s.runConfigCheck);

  const renderCheckIcon = (status: string) => {
    if (status === "ok") return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />;
    if (status === "warn") return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" />;
    return <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 text-xs">
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-foreground">{t.diagnostics.routesTitle}</p>
          {settings.basaltExecutable && (
            <p className="truncate font-mono text-[11px] text-muted-foreground">
              {settings.basaltExecutable}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground">{t.extra.diagRouteSummaryHint}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setSettingsOpen(true)}>
          <Settings className="h-3.5 w-3.5" />
          {t.extra.settingsOpenBtn}
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Stethoscope className="h-3.5 w-3.5 text-muted-foreground" />
                {t.diagnostics.doctorTitle}
              </CardTitle>
              <CardDescription className="mt-1">{t.extra.diagDoctorDesc}</CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => void runConfigCheck()}>
                <ShieldCheck className="h-3.5 w-3.5" />
                config check
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={doctorRunning}
                onClick={() => void runDoctor()}
              >
                <Stethoscope className="h-3.5 w-3.5" />
                {doctorRunning ? "…" : t.diagnostics.runDoctor}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!doctorReport ? (
              <p className="border-t border-border/50 py-8 text-center text-xs text-muted-foreground">
                {t.extra.diagDoctorEmptyPrefix}{" "}
                <span className="text-foreground">{t.diagnostics.runDoctor}</span>{" "}
                {t.extra.diagDoctorEmptySuffix}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-4">
                  <Badge variant={doctorReport.ok ? "success" : "destructive"}>
                    {doctorReport.ok ? t.extra.diagEnvReady : t.extra.diagHasIssues}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {doctorReport.usedJson
                      ? `JSON v${doctorReport.schema ?? 1}`
                      : t.extra.diagTextFormat}
                    {doctorReport.exitCode !== null ? ` · exit ${doctorReport.exitCode}` : ""}
                  </span>
                </div>

                {(doctorReport.gpus.length > 0 ||
                  doctorReport.driver ||
                  doctorReport.cuda ||
                  doctorReport.ram ||
                  doctorReport.disk) && (
                  <div className="grid gap-x-6 gap-y-3 border-t border-border/50 pt-4 sm:grid-cols-2">
                    {doctorReport.gpus.map((gpu) => (
                      <div key={gpu.index} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-xs font-medium">
                          <span className="truncate">
                            GPU {gpu.index}: {gpu.name}
                          </span>
                          {gpu.arch && (
                            <span className="font-mono text-[10px] text-muted-foreground">
                              sm_{gpu.arch.replace(".", "")}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-muted-foreground tabular-nums">
                          VRAM {gpu.vramMib ? `${(gpu.vramMib / 1024).toFixed(1)} GiB` : "N/D"}
                        </p>
                      </div>
                    ))}
                    {doctorReport.driver && (
                      <div className="space-y-0.5">
                        <p className="text-xs font-medium">{t.extra.diagDriverCuda}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {doctorReport.driver.name ?? "N/D"} · CUDA{" "}
                          {doctorReport.driver.cuda ?? "N/D"}
                        </p>
                        {doctorReport.cuda?.cublas && (
                          <p
                            className="truncate font-mono text-[11px] text-muted-foreground"
                            title={doctorReport.cuda.cublas.path ?? ""}
                          >
                            cuBLAS {doctorReport.cuda.cublas.found ? "OK" : "NO"} ·{" "}
                            {doctorReport.cuda.cublas.version ?? "N/D"}
                          </p>
                        )}
                      </div>
                    )}
                    {doctorReport.ram && (
                      <div className="flex items-start gap-2">
                        <MemoryStick className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                        <div>
                          <p className="text-xs font-medium">RAM</p>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">
                            {doctorReport.ram.availableMib
                              ? `${(doctorReport.ram.availableMib / 1024).toFixed(1)} GiB ${t.extra.diagFree}`
                              : "N/D"}
                            {doctorReport.ram.totalMib
                              ? ` / ${(doctorReport.ram.totalMib / 1024).toFixed(1)} GiB`
                              : ""}
                          </p>
                        </div>
                      </div>
                    )}
                    {doctorReport.disk && (
                      <div className="flex items-start gap-2">
                        <HardDrive className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium">{t.extra.diagDisk}</p>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">
                            {doctorReport.disk.freeBytes
                              ? `${formatBytes(doctorReport.disk.freeBytes)} ${t.extra.diagFree}`
                              : "N/D"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="divide-y divide-border/40 border-t border-border/50">
                  {doctorReport.checks.map((check, idx) => (
                    <div
                      key={`${check.id}-${idx}`}
                      className="flex items-start gap-2.5 py-2 text-xs"
                    >
                      <span className="mt-0.5">{renderCheckIcon(check.status)}</span>
                      <div className="min-w-0 flex-1">
                        <span className="mr-2 font-mono text-[10px] uppercase text-muted-foreground">
                          {check.id}
                        </span>
                        <span className="break-words text-foreground/90">{check.message}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {doctorReport.rawOutput && (
                  <details className="border-t border-border/50 pt-3">
                    <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                      {t.extra.diagRawOutput}
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-background p-3 font-mono text-[11px] text-muted-foreground">
                      {doctorReport.rawOutput}
                    </pre>
                  </details>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                {t.extra.diagAutoTuning}
              </CardTitle>
              <CardDescription>{t.extra.diagProbeDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                variant="secondary"
                size="sm"
                disabled={probeRunning}
                onClick={() => void runProbe(true)}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {probeRunning ? t.extra.diagProbeRunning : t.extra.diagProbeRun}
              </Button>
              {probeResult && (
                <div className="space-y-1.5 border-t border-border/50 pt-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={probeResult.suggestedPoolWorkers ? "success" : "warning"}>
                      {probeResult.found ? t.extra.diagExecuted : t.extra.diagNotFound}
                    </Badge>
                    {probeResult.suggestedPoolWorkers && (
                      <span className="font-mono text-[11px] text-foreground">
                        --pool-workers {probeResult.suggestedPoolWorkers}
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">{probeResult.message}</p>
                  {probeResult.rawOutput && (
                    <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-md bg-background p-2 font-mono text-[10px] text-muted-foreground">
                      {probeResult.rawOutput}
                    </pre>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>{t.extra.diagFlagsTitle}</CardTitle>
              <CardDescription>{t.extra.diagFlagsDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                variant="outline"
                size="sm"
                onClick={() => void fetchSupportedFlags()}
              >
                {t.extra.diagFlagsBtn}
              </Button>
              {supportedFlags.length > 0 && (
                <div className="max-h-44 overflow-auto rounded-md bg-background p-2.5 font-mono text-[11px] text-muted-foreground">
                  {supportedFlags.map((flag) => (
                    <div key={flag}>{flag}</div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
