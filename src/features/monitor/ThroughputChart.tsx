import { useMemo, useState } from "react";
import {
  Activity,
  AreaChart,
  BarChart3,
  Download,
  Flame,
  Gauge,
  LineChart,
  Trash2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/useI18n";
import { api, isTauriRuntime, pickSavePath } from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { useThroughputStore } from "@/stores/useThroughputStore";
import type { ThroughputSample } from "@/types/config";

type ChartMode = "both" | "decode" | "prefill";
type ChartDesign = "area" | "bars" | "line";

interface Point {
  x: number;
  y: number;
  idx: number;
}

const CHART_STYLE_STORAGE_KEY = "basalt-desktop-chart-style";

// Paleta exacta extraída de public/basalt-desktop.svg (#111419, #1c2129, #262c36, #ea7a3d)
// más acentos minerales armónicos (brasa clara, cobre oscuro y acero basalt).
const LOGO_PALETTE = {
  canvas: "#111419",
  facet: "#1c2129",
  border: "#262c36",
  brand: "#ea7a3d",
  brandLight: "#f29a66",
  brandDeep: "#b85420",
  slate: "#94a3b8",
  slateLight: "#cbd5e1",
  slateMuted: "#64748b",
} as const;

const VIEW_W = 960;
const VIEW_H = 260;
const PAD_L = 48;
const PAD_R = 52;
const PAD_T = 22;
const PAD_B = 34;
const INNER_W = VIEW_W - PAD_L - PAD_R;
const INNER_H = VIEW_H - PAD_T - PAD_B;

function readSavedDesign(): ChartDesign {
  try {
    const raw = window.localStorage.getItem(CHART_STYLE_STORAGE_KEY);
    if (raw === "area" || raw === "bars" || raw === "line") return raw;
  } catch {
    // localStorage no disponible en tests o modo restringido.
  }
  return "area";
}

function saveDesign(design: ChartDesign) {
  try {
    window.localStorage.setItem(CHART_STYLE_STORAGE_KEY, design);
  } catch {
    // Ignorar errores de cuota o entorno sin localStorage.
  }
}

function buildSmoothPath(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dx = (p1.x - p0.x) * 0.42;
    d += ` C ${(p0.x + dx).toFixed(1)} ${p0.y.toFixed(1)}, ${(p1.x - dx).toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function buildLinearPath(points: Point[]): string {
  if (points.length === 0) return "";
  return points
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
}

function buildAreaPath(points: Point[], baselineY: number): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const x = points[0].x.toFixed(1);
    const y = points[0].y.toFixed(1);
    return `M ${x} ${baselineY.toFixed(1)} L ${x} ${y} Z`;
  }
  const line = buildSmoothPath(points);
  const last = points[points.length - 1];
  const first = points[0];
  return `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

function formatRate(val: number | null | undefined, digits = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) return "—";
  if (val >= 1000) return `${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  return val.toFixed(digits);
}

function formatCompactTokens(total: number): string {
  if (total <= 0) return "0";
  if (total >= 1_000_000) return `${(total / 1_000_000).toFixed(2)}M`;
  if (total >= 1000) return `${(total / 1000).toFixed(1)}k`;
  return String(total);
}

function niceCeil(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 100;
  const pow = Math.pow(10, Math.floor(Math.log10(val)));
  const scaled = val / pow;
  for (const step of [1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    if (scaled <= step) return step * pow;
  }
  return 10 * pow;
}

export function ThroughputChart() {
  const { locale, t } = useI18n();
  const allSamples = useThroughputStore((s) => s.samples);
  const clearSamples = useThroughputStore((s) => s.clearSamples);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const notify = useBasaltStore((s) => s.notify);
  const [mode, setMode] = useState<ChartMode>("both");
  const [modelFilter, setModelFilter] = useState<string>("all");
  const [design, setDesign] = useState<ChartDesign>(readSavedDesign);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const modelNames = useMemo(
    () =>
      Array.from(
        new Set(
          allSamples
            .map((s) => s.model?.trim())
            .filter((m): m is string => Boolean(m)),
        ),
      ),
    [allSamples],
  );

  const samples = useMemo(
    () =>
      modelFilter === "all"
        ? allSamples
        : allSamples.filter((s) => (s.model ?? "") === modelFilter),
    [allSamples, modelFilter],
  );

  const handleExport = async (format: "csv" | "json") => {
    const content =
      format === "json"
        ? JSON.stringify(samples, null, 2)
        : [
            "timestamp,model,source,decode_tok_s,prefill_tok_s,prompt_tokens,output_tokens,cached_tokens",
            ...samples.map((s) =>
              [
                new Date(s.timestampMs).toISOString(),
                JSON.stringify(s.model ?? ""),
                s.source,
                s.decodeTokPerSec ?? "",
                s.prefillTokPerSec ?? "",
                s.promptTokens ?? "",
                s.outputTokens ?? "",
                s.cachedTokens ?? "",
              ].join(","),
            ),
          ].join("\n");
    const defaultName = `basalt-throughput.${format}`;
    if (isTauriRuntime()) {
      const picked = await pickSavePath({
        title: format === "json" ? t.extra.chartExportJson : t.extra.chartExportCsv,
        defaultPath: defaultName,
        filters: [{ name: format.toUpperCase(), extensions: [format] }],
      });
      if (picked) {
        await api.exportLogs(picked, content);
        notify("success", picked);
      }
      return;
    }
    const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectDesign = (next: ChartDesign) => {
    setDesign(next);
    saveDesign(next);
  };

  const stats = useMemo(() => {
    const decodeVals = samples
      .map((s) => s.decodeTokPerSec)
      .filter((v): v is number => v !== null && v > 0);
    const prefillVals = samples
      .map((s) => s.prefillTokPerSec)
      .filter((v): v is number => v !== null && v > 0);
    const latestDecode = decodeVals.length > 0 ? decodeVals[decodeVals.length - 1] : null;
    const avgDecode =
      decodeVals.length > 0
        ? decodeVals.reduce((a, b) => a + b, 0) / decodeVals.length
        : null;
    const peakDecode = decodeVals.length > 0 ? Math.max(...decodeVals) : null;
    const peakPrefill = prefillVals.length > 0 ? Math.max(...prefillVals) : null;
    const totalOut = samples.reduce((acc, s) => acc + (s.outputTokens ?? 0), 0);
    return {
      latestDecode,
      avgDecode,
      peakDecode,
      peakPrefill,
      totalOut,
      decodeMax: niceCeil((peakDecode ?? 60) * 1.15),
      prefillMax: niceCeil((peakPrefill ?? 1000) * 1.15),
    };
  }, [samples]);

  const showDecode = mode === "both" || mode === "decode";
  const showPrefill = mode === "both" || mode === "prefill";
  const baselineY = PAD_T + INNER_H;

  const getX = (idx: number, len: number) => {
    if (design === "bars") {
      const slotW = INNER_W / Math.max(1, len);
      return PAD_L + idx * slotW + slotW / 2;
    }
    return len <= 1 ? PAD_L + INNER_W / 2 : PAD_L + (idx / (len - 1)) * INNER_W;
  };

  const decodePoints = useMemo(() => {
    const pts: Point[] = [];
    samples.forEach((s, idx) => {
      if (s.decodeTokPerSec && s.decodeTokPerSec > 0) {
        const ratio = Math.min(1, s.decodeTokPerSec / stats.decodeMax);
        pts.push({
          idx,
          x:
            design === "bars"
              ? PAD_L + idx * (INNER_W / Math.max(1, samples.length)) + INNER_W / Math.max(1, samples.length) / 2
              : samples.length <= 1
                ? PAD_L + INNER_W / 2
                : PAD_L + (idx / (samples.length - 1)) * INNER_W,
          y: baselineY - ratio * INNER_H,
        });
      }
    });
    return pts;
  }, [samples, stats.decodeMax, baselineY, design]);

  const prefillPoints = useMemo(() => {
    const pts: Point[] = [];
    samples.forEach((s, idx) => {
      if (s.prefillTokPerSec && s.prefillTokPerSec > 0) {
        const ratio = Math.min(1, s.prefillTokPerSec / stats.prefillMax);
        pts.push({
          idx,
          x:
            design === "bars"
              ? PAD_L + idx * (INNER_W / Math.max(1, samples.length)) + INNER_W / Math.max(1, samples.length) / 2
              : samples.length <= 1
                ? PAD_L + INNER_W / 2
                : PAD_L + (idx / (samples.length - 1)) * INNER_W,
          y: baselineY - ratio * INNER_H,
        });
      }
    });
    return pts;
  }, [samples, stats.prefillMax, baselineY, design]);

  const avgDecodeY =
    stats.avgDecode !== null
      ? baselineY - Math.min(1, stats.avgDecode / stats.decodeMax) * INNER_H
      : null;

  const activeSample: ThroughputSample | null =
    hoverIdx !== null && samples[hoverIdx] ? samples[hoverIdx] : null;
  const hoverX = hoverIdx !== null ? getX(hoverIdx, samples.length) : null;
  const lastDecodePt = decodePoints.length > 0 ? decodePoints[decodePoints.length - 1] : null;
  const lastPrefillPt = prefillPoints.length > 0 ? prefillPoints[prefillPoints.length - 1] : null;
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const slotW = INNER_W / Math.max(1, samples.length);
  const pairBars = showDecode && showPrefill;
  const singleBarW = Math.max(3, Math.min(26, slotW * (pairBars ? 0.34 : 0.62)));

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (samples.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    const clamped = Math.max(PAD_L, Math.min(PAD_L + INNER_W, relX));
    const idx =
      design === "bars"
        ? Math.floor(((clamped - PAD_L) / INNER_W) * samples.length)
        : samples.length === 1
          ? 0
          : Math.round(((clamped - PAD_L) / INNER_W) * (samples.length - 1));
    setHoverIdx(Math.max(0, Math.min(samples.length - 1, idx)));
  };

  if (samples.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#262c36] bg-[#111419] px-4 py-3.5 text-xs">
        <div className="flex items-center gap-2.5">
          <Zap className="h-4 w-4 shrink-0 text-[#ea7a3d]" />
          <div>
            <p className="font-medium text-foreground">{t.extra.chartTitle}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t.extra.chartEmptyCompact}
            </p>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setActiveSection("chat")}>
          {t.extra.chartGoChat}
        </Button>
      </div>
    );
  }

  const designOptions: Array<{ id: ChartDesign; label: string; icon: typeof AreaChart }> = [
    { id: "area", label: t.extra.chartStyleArea, icon: AreaChart },
    { id: "bars", label: t.extra.chartStyleBars, icon: BarChart3 },
    { id: "line", label: t.extra.chartStyleLine, icon: LineChart },
  ];

  return (
    <Card className="overflow-hidden border-[#262c36] bg-[#111419]">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4 space-y-0 pb-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Zap className="h-4 w-4 text-[#ea7a3d]" />
            {t.extra.chartTitle}
          </CardTitle>
          <p className="text-[11px] text-muted-foreground">{t.extra.chartDesc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle de diseño visual */}
          <div
            role="group"
            aria-label={t.extra.chartStyleAria}
            className="inline-flex items-center gap-0.5 rounded-lg border border-[#262c36] bg-[#1c2129] p-0.5"
          >
            {designOptions.map((opt) => {
              const Icon = opt.icon;
              const active = design === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectDesign(opt.id)}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-[#ea7a3d]/20 text-[#f29a66] ring-1 ring-[#ea7a3d]/45"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Filtro de series */}
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-[#262c36] bg-[#1c2129] p-0.5">
            {(
              [
                { id: "both", label: t.extra.chartBoth },
                { id: "decode", label: "Decode" },
                { id: "prefill", label: "Prefill" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={mode === item.id}
                onClick={() => setMode(item.id)}
                className={`h-7 cursor-pointer rounded-md px-2 text-[11px] font-medium transition-colors ${
                  mode === item.id
                    ? "bg-[#262c36] text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {modelNames.length > 1 && (
            <Select
              aria-label={t.extra.chartFilterModelAll}
              className="h-8 w-auto max-w-[11rem] text-[11px]"
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
            >
              <option value="all">{t.extra.chartFilterModelAll}</option>
              {modelNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          )}

          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2 text-[11px]"
            onClick={() => void handleExport("csv")}
            title={t.extra.chartExportCsv}
          >
            <Download className="h-3.5 w-3.5" />
            {t.extra.chartExportCsv}
          </Button>

          <ConfirmButton
            size="icon"
            variant="ghost"
            disabled={samples.length === 0}
            confirmLabel={t.extra.chartClearConfirm}
            cancelLabel={t.extra.profileCancel}
            onConfirm={clearSamples}
            aria-label={t.monitor.clearLogs}
            title={t.monitor.clearLogs}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </ConfirmButton>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-lg border border-[#ea7a3d]/35 bg-[#ea7a3d]/[0.10] px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#f29a66]">
              <Zap className="h-3 w-3" />
              {t.extra.chartLatestDecode}
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#ea7a3d] tabular-nums">
              {formatRate(stats.latestDecode)}
              <span className="ml-1 text-[11px] font-normal text-[#f29a66]">tok/s</span>
            </p>
          </div>

          <div className="rounded-lg border border-[#262c36] bg-[#1c2129] px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
              <Activity className="h-3 w-3 text-[#ea7a3d]/80" />
              {t.extra.chartAvgDecode}
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground tabular-nums">
              {formatRate(stats.avgDecode)}
              <span className="ml-1 text-[11px] font-normal text-muted-foreground">tok/s</span>
            </p>
          </div>

          <div className="rounded-lg border border-[#262c36] bg-[#1c2129] px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">
              <Flame className="h-3 w-3 text-[#ea7a3d]" />
              {t.extra.chartPeakDecode}
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground tabular-nums">
              {formatRate(stats.peakDecode)}
              <span className="ml-1 text-[11px] font-normal text-muted-foreground">tok/s</span>
            </p>
          </div>

          <div className="rounded-lg border border-[#94a3b8]/25 bg-[#1c2129] px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#cbd5e1]">
              <Gauge className="h-3 w-3 text-[#94a3b8]" />
              {t.extra.chartPeakPrefill}
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#cbd5e1] tabular-nums">
              {formatRate(stats.peakPrefill, 0)}
              <span className="ml-1 text-[11px] font-normal text-[#94a3b8]">tok/s</span>
            </p>
          </div>

          <div className="col-span-2 rounded-lg border border-[#262c36] bg-[#1c2129] px-3 py-2.5 sm:col-span-1">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {t.extra.chartTotalTokens}
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground tabular-nums">
              {formatCompactTokens(stats.totalOut)}
              <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                ({samples.length})
              </span>
            </p>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-[#262c36] bg-[#0d1015]">
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            data-chart-design={design}
            className="block h-[240px] w-full select-none sm:h-[260px]"
            onMouseMove={handlePointerMove}
            onMouseLeave={() => setHoverIdx(null)}
            role="img"
            aria-label={t.extra.chartTitle}
          >
            <defs>
              <linearGradient id="basaltLogoDecodeArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={LOGO_PALETTE.brand} stopOpacity="0.34" />
                <stop offset="58%" stopColor={LOGO_PALETTE.brandDeep} stopOpacity="0.14" />
                <stop offset="100%" stopColor={LOGO_PALETTE.canvas} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="basaltLogoDecodeStroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={LOGO_PALETTE.brandDeep} />
                <stop offset="50%" stopColor={LOGO_PALETTE.brand} />
                <stop offset="100%" stopColor={LOGO_PALETTE.brandLight} />
              </linearGradient>
              <linearGradient id="basaltLogoDecodeBar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={LOGO_PALETTE.brandLight} />
                <stop offset="35%" stopColor={LOGO_PALETTE.brand} />
                <stop offset="100%" stopColor={LOGO_PALETTE.brandDeep} stopOpacity="0.55" />
              </linearGradient>
              <linearGradient id="basaltLogoPrefillArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={LOGO_PALETTE.slate} stopOpacity="0.22" />
                <stop offset="100%" stopColor={LOGO_PALETTE.facet} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="basaltLogoPrefillBar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={LOGO_PALETTE.slateLight} stopOpacity="0.72" />
                <stop offset="100%" stopColor={LOGO_PALETTE.border} stopOpacity="0.35" />
              </linearGradient>
              <filter id="basaltLogoGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="2.8" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Rejilla con el borde mineral exacto del logo (#262c36) */}
            {gridTicks.map((tick) => {
              const y = baselineY - tick * INNER_H;
              const decodeTick = stats.decodeMax * tick;
              const prefillTick = stats.prefillMax * tick;
              return (
                <g key={tick}>
                  <line
                    x1={PAD_L}
                    x2={VIEW_W - PAD_R}
                    y1={y}
                    y2={y}
                    stroke={LOGO_PALETTE.border}
                    strokeDasharray={tick === 0 ? undefined : "4 5"}
                    strokeWidth={1}
                  />
                  {showDecode && (
                    <text
                      x={PAD_L - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill={LOGO_PALETTE.brandLight}
                      fontSize="10"
                      fontFamily="ui-monospace, monospace"
                    >
                      {Math.round(decodeTick)}
                    </text>
                  )}
                  {showPrefill && (
                    <text
                      x={VIEW_W - PAD_R + 8}
                      y={y + 3.5}
                      textAnchor="start"
                      fill={LOGO_PALETTE.slate}
                      fontSize="10"
                      fontFamily="ui-monospace, monospace"
                    >
                      {prefillTick >= 1000
                        ? `${(prefillTick / 1000).toFixed(1)}k`
                        : Math.round(prefillTick)}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Timestamps */}
            <text
              x={PAD_L}
              y={VIEW_H - 10}
              fill={LOGO_PALETTE.slate}
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              {new Date(samples[0].timestampMs).toLocaleTimeString(locale, { hour12: false })}
            </text>
            <text
              x={VIEW_W - PAD_R}
              y={VIEW_H - 10}
              textAnchor="end"
              fill={LOGO_PALETTE.slate}
              fontSize="10"
              fontFamily="ui-monospace, monospace"
            >
              {new Date(samples[samples.length - 1].timestampMs).toLocaleTimeString(locale, {
                hour12: false,
              })}
            </text>

            {/* Diseño 1: Área suave dual-axis */}
            {design === "area" && (
              <>
                {showPrefill && prefillPoints.length > 0 && (
                  <g>
                    <path
                      d={buildAreaPath(prefillPoints, baselineY)}
                      fill="url(#basaltLogoPrefillArea)"
                    />
                    <path
                      d={buildSmoothPath(prefillPoints)}
                      fill="none"
                      stroke={LOGO_PALETTE.slate}
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeOpacity={0.85}
                    />
                  </g>
                )}

                {showDecode && decodePoints.length > 0 && (
                  <g>
                    <path
                      d={buildAreaPath(decodePoints, baselineY)}
                      fill="url(#basaltLogoDecodeArea)"
                    />
                    <path
                      d={buildSmoothPath(decodePoints)}
                      fill="none"
                      stroke="url(#basaltLogoDecodeStroke)"
                      strokeWidth={2.75}
                      strokeLinecap="round"
                      filter="url(#basaltLogoGlow)"
                    />
                  </g>
                )}

                {showPrefill && lastPrefillPt && (
                  <circle
                    cx={lastPrefillPt.x}
                    cy={lastPrefillPt.y}
                    r={3.5}
                    fill={LOGO_PALETTE.slateLight}
                    stroke={LOGO_PALETTE.canvas}
                    strokeWidth={1.5}
                  />
                )}

                {showDecode && lastDecodePt && (
                  <g>
                    <circle
                      cx={lastDecodePt.x}
                      cy={lastDecodePt.y}
                      r={9}
                      fill={LOGO_PALETTE.brand}
                      opacity="0.22"
                    >
                      <animate
                        attributeName="r"
                        values="5;12;5"
                        dur="2.2s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.4;0.05;0.4"
                        dur="2.2s"
                        repeatCount="indefinite"
                      />
                    </circle>
                    <circle
                      cx={lastDecodePt.x}
                      cy={lastDecodePt.y}
                      r={4.2}
                      fill={LOGO_PALETTE.brandLight}
                      stroke={LOGO_PALETTE.canvas}
                      strokeWidth={1.8}
                    />
                  </g>
                )}
              </>
            )}

            {/* Diseño 2: Barras de telemetría */}
            {design === "bars" && (
              <g>
                {samples.map((s, idx) => {
                  const center = getX(idx, samples.length);
                  const isHovered = hoverIdx === idx;
                  const decodeH =
                    s.decodeTokPerSec && s.decodeTokPerSec > 0
                      ? Math.max(2, Math.min(1, s.decodeTokPerSec / stats.decodeMax) * INNER_H)
                      : 0;
                  const prefillH =
                    s.prefillTokPerSec && s.prefillTokPerSec > 0
                      ? Math.max(2, Math.min(1, s.prefillTokPerSec / stats.prefillMax) * INNER_H)
                      : 0;
                  const decodeX = pairBars ? center - singleBarW - 1 : center - singleBarW / 2;
                  const prefillX = pairBars ? center + 1 : center - singleBarW / 2;
                  return (
                    <g key={s.id}>
                      {isHovered && (
                        <rect
                          x={PAD_L + idx * slotW}
                          y={PAD_T}
                          width={slotW}
                          height={INNER_H}
                          fill={LOGO_PALETTE.facet}
                          opacity={0.75}
                        />
                      )}
                      {showPrefill && prefillH > 0 && (
                        <rect
                          x={prefillX}
                          y={baselineY - prefillH}
                          width={singleBarW}
                          height={prefillH}
                          rx={Math.min(3, singleBarW / 2)}
                          fill="url(#basaltLogoPrefillBar)"
                        />
                      )}
                      {showDecode && decodeH > 0 && (
                        <rect
                          x={decodeX}
                          y={baselineY - decodeH}
                          width={singleBarW}
                          height={decodeH}
                          rx={Math.min(3, singleBarW / 2)}
                          fill="url(#basaltLogoDecodeBar)"
                        />
                      )}
                    </g>
                  );
                })}
              </g>
            )}

            {/* Diseño 3: Línea minimalista de precisión con nodos */}
            {design === "line" && (
              <>
                {showPrefill && prefillPoints.length > 0 && (
                  <g>
                    <path
                      d={buildLinearPath(prefillPoints)}
                      fill="none"
                      stroke={LOGO_PALETTE.slate}
                      strokeWidth={1.6}
                      strokeDasharray="5 3"
                    />
                    {prefillPoints.map((pt) => (
                      <circle
                        key={`p-${pt.idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={hoverIdx === pt.idx ? 4 : 2.3}
                        fill={LOGO_PALETTE.canvas}
                        stroke={LOGO_PALETTE.slateLight}
                        strokeWidth={1.4}
                      />
                    ))}
                  </g>
                )}

                {showDecode && decodePoints.length > 0 && (
                  <g>
                    <path
                      d={buildLinearPath(decodePoints)}
                      fill="none"
                      stroke={LOGO_PALETTE.brand}
                      strokeWidth={2.2}
                      strokeLinejoin="round"
                    />
                    {decodePoints.map((pt) => {
                      const isActive = hoverIdx === pt.idx;
                      const size = isActive ? 4.8 : 3.2;
                      return (
                        <polygon
                          key={`d-${pt.idx}`}
                          points={`${pt.x},${pt.y - size} ${pt.x + size},${pt.y} ${pt.x},${pt.y + size} ${pt.x - size},${pt.y}`}
                          fill={isActive ? LOGO_PALETTE.brandLight : LOGO_PALETTE.canvas}
                          stroke={LOGO_PALETTE.brand}
                          strokeWidth={1.6}
                        />
                      );
                    })}
                  </g>
                )}
              </>
            )}

            {hoverX !== null && activeSample && design !== "bars" && (
              <line
                x1={hoverX}
                x2={hoverX}
                y1={PAD_T}
                y2={baselineY}
                stroke={LOGO_PALETTE.slate}
                strokeDasharray="3 3"
                strokeOpacity={0.45}
                strokeWidth={1}
              />
            )}

            {/* Línea y pastilla de media dibujadas encima de los datos (Barras y Línea) */}
            {(design === "bars" || design === "line") && showDecode && avgDecodeY !== null && (
              <g pointerEvents="none">
                <line
                  x1={PAD_L}
                  x2={VIEW_W - PAD_R}
                  y1={avgDecodeY}
                  y2={avgDecodeY}
                  stroke={LOGO_PALETTE.brand}
                  strokeDasharray="6 4"
                  strokeOpacity={0.7}
                  strokeWidth={1.25}
                />
                <rect
                  x={PAD_L + 4}
                  y={Math.max(PAD_T + 2, avgDecodeY - 17)}
                  width={Math.max(58, (`${t.extra.chartAvgLabel} ${formatRate(stats.avgDecode)}`).length * 6.2 + 10)}
                  height={15}
                  rx={4}
                  fill={LOGO_PALETTE.canvas}
                  stroke={LOGO_PALETTE.brand}
                  strokeOpacity={0.55}
                  strokeWidth={1}
                />
                <text
                  x={PAD_L + 9}
                  y={Math.max(PAD_T + 12.5, avgDecodeY - 6.5)}
                  fill={LOGO_PALETTE.brandLight}
                  fontSize="9.5"
                  fontFamily="ui-monospace, monospace"
                >
                  {t.extra.chartAvgLabel} {formatRate(stats.avgDecode)}
                </text>
              </g>
            )}
          </svg>

          {activeSample && hoverX !== null && (
            <div
              className="pointer-events-none absolute top-3 z-10 min-w-[180px] rounded-lg border border-[#262c36] bg-[#111419]/95 px-3 py-2 text-[11px] shadow-xl backdrop-blur-md"
              style={{
                left:
                  hoverX > VIEW_W * 0.62
                    ? undefined
                    : `${Math.min(72, (hoverX / VIEW_W) * 100 + 2)}%`,
                right:
                  hoverX > VIEW_W * 0.62
                    ? `${Math.min(72, ((VIEW_W - hoverX) / VIEW_W) * 100 + 2)}%`
                    : undefined,
              }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#262c36] pb-1 font-mono text-[10px] text-muted-foreground">
                <span>
                  {new Date(activeSample.timestampMs).toLocaleTimeString(locale, {
                    hour12: false,
                  })}
                </span>
                <span className="uppercase">{activeSample.source}</span>
              </div>
              <div className="mt-1.5 space-y-0.5 font-mono tabular-nums">
                <div className="flex justify-between gap-3">
                  <span className="text-[#ea7a3d]">Decode</span>
                  <span className="font-medium text-foreground">
                    {formatRate(activeSample.decodeTokPerSec)} tok/s
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#cbd5e1]">Prefill</span>
                  <span className="font-medium text-foreground">
                    {formatRate(activeSample.prefillTokPerSec, 0)} tok/s
                  </span>
                </div>
                {(activeSample.promptTokens !== null || activeSample.outputTokens !== null) && (
                  <div className="flex justify-between gap-3 pt-0.5 text-[10px] text-muted-foreground">
                    <span>Tokens</span>
                    <span>
                      {activeSample.promptTokens ?? "—"} → {activeSample.outputTokens ?? "—"}
                      {activeSample.cachedTokens ? ` (${activeSample.cachedTokens}c)` : ""}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#ea7a3d] shadow-[0_0_8px_#ea7a3d]" />
              Decode (tok/s · {t.extra.chartLeftAxis})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#cbd5e1]" />
              Prefill (tok/s · {t.extra.chartRightAxis})
            </span>
          </div>
          <span className="font-mono text-[10px] text-muted-foreground">
            {t.extra.chartSources}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
