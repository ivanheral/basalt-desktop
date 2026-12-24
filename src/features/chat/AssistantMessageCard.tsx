import { memo } from "react";
import { Check, Copy, Gauge, Loader2, RotateCcw, ShieldAlert, Wrench, X, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/useI18n";
import { useCopyFeedback } from "@/lib/useCopyFeedback";
import type { ChatMessage } from "@/stores/useChatStore";
import type { ChatMetrics } from "@/types/config";
import { extractToolTargetSummary, formatMs, formatRate } from "./chatAgent";
import { FormattedContent } from "./CodeBlockView";

export function MetricsStrip({ metrics, streaming }: { metrics: ChatMetrics; streaming: boolean }) {
  const approxDecode = !metrics.fromServerTimings && metrics.completionTokens === null;
  const completionCount = metrics.completionTokens ?? metrics.estimatedTokens;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 font-mono text-[11px] text-muted-foreground tabular-nums">
      <span className="inline-flex items-center gap-1 text-foreground">
        <Zap className="h-3 w-3 text-brand" />
        {formatRate(metrics.decodeTokPerSec, approxDecode)}
      </span>
      <span className="inline-flex items-center gap-1">
        <Gauge className="h-3 w-3 text-info" />
        {formatRate(metrics.prefillTokPerSec, false)}
      </span>
      <span>{formatMs(metrics.prefillMs)}</span>
      <span>
        {metrics.promptTokens ?? "—"} → {completionCount > 0 ? completionCount : "—"}
        {metrics.cachedTokens ? (
          <span className="ml-1 text-success">({metrics.cachedTokens} cache)</span>
        ) : null}
      </span>
      <span className="ml-auto inline-flex items-center gap-1.5 text-[10px]">
        <span>{formatMs(metrics.totalMs)}</span>
        <span className="text-muted-foreground">
          {streaming ? "live" : metrics.fromServerTimings ? "server" : "SSE"}
        </span>
      </span>
    </div>
  );
}

export const AssistantMessageCard = memo(function AssistantMessageCard({
  message,
  isLast,
  showInlineMetrics,
  canRegenerate,
  busy = false,
  onRegenerate,
  onApproveTool,
  onRejectTool,
  onCopied,
}: {
  message: ChatMessage;
  isLast: boolean;
  showInlineMetrics: boolean;
  canRegenerate: boolean;
  busy?: boolean;
  onRegenerate: () => void;
  onApproveTool: (assistantMsgId: string, toolCallId: string) => void;
  onRejectTool: (assistantMsgId: string, toolCallId: string) => void;
  onCopied: () => void;
}) {
  const { t } = useI18n();
  const { copied, copy } = useCopyFeedback();
  const isStreaming = message.status === "streaming";
  const isInactive = message.status === "cancelled" || message.status === "error";
  const m = message.metrics;
  const approxDecode = m ? !m.fromServerTimings && m.completionTokens === null : false;

  return (
    <div className="min-w-0 space-y-2">
      {message.reasoning && (
        <details
          open={isStreaming && !message.content}
          className="rounded-lg border border-border/50 bg-background/40 px-3 py-1.5"
        >
          <summary className="cursor-pointer select-none text-[11px] text-muted-foreground hover:text-foreground">
            {t.chat.thinking}
            {isStreaming && !message.content ? "…" : ""}
          </summary>
          <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-muted-foreground">
            {message.reasoning}
          </pre>
        </details>
      )}

      {message.content ? (
        <div className="text-xs leading-relaxed text-foreground">
          <FormattedContent content={message.content} onCopied={onCopied} />
          {isStreaming && (
            <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-brand align-middle" />
          )}
        </div>
      ) : isStreaming ? (
        <span className="inline-block h-3.5 w-1.5 animate-pulse bg-brand" />
      ) : message.error || (message.toolCalls && message.toolCalls.length > 0) ? null : (
        <p className="text-xs text-muted-foreground">—</p>
      )}

      {message.toolCalls && message.toolCalls.length > 0 && (
        <div className="space-y-2">
          {message.toolCalls.map((tc) => {
            const needsAction =
              !isInactive &&
              (tc.status === "awaiting_approval" || (tc.status === "pending" && !isStreaming));
            const targetSummary = extractToolTargetSummary(tc.name, tc.arguments);
            return (
              <div
                key={tc.id}
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  needsAction
                    ? "border-warning/50 bg-warning/[0.08]"
                    : tc.status === "error" || tc.status === "rejected"
                      ? "border-destructive/40 bg-destructive/[0.06]"
                      : "border-border/60 bg-background/60"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium text-foreground">
                    {needsAction ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                    ) : tc.status === "running" || (tc.status === "pending" && isStreaming) ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                    ) : (
                      <Wrench className="h-3.5 w-3.5 text-brand" />
                    )}
                    {tc.name || "tool"}
                    {tc.arguments.length > 0 &&
                      (tc.status === "pending" || tc.status === "awaiting_approval") && (
                        <span className="font-normal text-[10px] text-muted-foreground tabular-nums">
                          ({tc.arguments.length.toLocaleString()} chars)
                        </span>
                      )}
                  </span>
                  <Badge
                    variant={
                      tc.status === "done"
                        ? "success"
                        : needsAction
                          ? "warning"
                          : tc.status === "error" || tc.status === "rejected"
                            ? "destructive"
                            : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {needsAction
                      ? t.extra.chatToolApproveTitle
                      : tc.status === "running" || (tc.status === "pending" && isStreaming)
                        ? t.extra.chatToolRunning
                        : tc.status === "rejected"
                          ? t.extra.chatToolRejected
                          : tc.status}
                  </Badge>
                </div>
                {targetSummary && (
                  <p
                    className="mt-1 truncate font-mono text-[10px] text-foreground/90"
                    title={targetSummary}
                  >
                    {targetSummary}
                  </p>
                )}
                {tc.arguments && (
                  <pre className="mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-background p-2 font-mono text-[10px] text-foreground/90">
                    {tc.arguments}
                  </pre>
                )}
                {tc.result &&
                  (tc.status === "done" || tc.status === "error" || tc.status === "rejected") && (
                    <pre
                      className={`mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded p-2 font-mono text-[10px] ${
                        tc.status === "error" || tc.status === "rejected"
                          ? "bg-destructive/10 text-destructive"
                          : "bg-success/10 text-success"
                      }`}
                    >
                      {tc.result}
                    </pre>
                  )}
                {needsAction && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => onApproveTool(message.id, tc.id)}
                    >
                      <Check className="h-3 w-3" />
                      {t.extra.chatToolAllow}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => onRejectTool(message.id, tc.id)}
                    >
                      <X className="h-3 w-3" />
                      {t.extra.chatToolDeny}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {message.error && (
        <p className="rounded-md bg-destructive/10 px-2.5 py-1.5 font-mono text-[11px] text-destructive">
          {message.error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono tabular-nums">
          {showInlineMetrics && m && (
            <>
              <span className="text-foreground/85">
                {formatRate(m.decodeTokPerSec, approxDecode)}
              </span>
              <span>{formatRate(m.prefillTokPerSec, false)}</span>
              <span>{formatMs(m.prefillMs)}</span>
              <span>
                {m.promptTokens ?? "—"}→{m.completionTokens ?? m.estimatedTokens}
              </span>
            </>
          )}
          {message.status === "cancelled" && (
            <Badge variant="warning" className="text-[10px]">
              {t.status.stopped}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {isLast && canRegenerate && (
            <button
              type="button"
              aria-label={t.extra.chatRegenerate}
              title={t.extra.chatRegenerate}
              onClick={onRegenerate}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          {message.content && (
            <button
              type="button"
              aria-label={t.chat.copy}
              title={t.chat.copy}
              onClick={() => {
                void copy(message.content).then((ok) => {
                  if (ok) onCopied();
                });
              }}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-success" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
