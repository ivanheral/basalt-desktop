import { useMemo, useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useCopyFeedback } from "@/lib/useCopyFeedback";

function isSvgBlock(code: string, lang: string): boolean {
  const lower = lang.trim().toLowerCase();
  const trimmed = code.trim();
  return (
    (lower === "svg" && trimmed.includes("<svg")) ||
    ((lower === "xml" || lower === "html" || lower === "") &&
      /^<svg[\s>]/i.test(trimmed) &&
      trimmed.includes("</svg>"))
  );
}

function sanitizeSvg(raw: string): string {
  const withNs = /\bxmlns\s*=/i.test(raw)
    ? raw
    : raw.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  if (typeof DOMParser === "undefined") {
    return withNs
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  }
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(withNs, "image/svg+xml");
    if (doc.querySelector("parsererror")) {
      return "";
    }
    const blockedTags = new Set(["script", "foreignobject", "iframe", "object", "embed", "link", "style"]);
    const elements = Array.from(doc.querySelectorAll("*"));
    for (const el of elements) {
      const tag = el.tagName.toLowerCase();
      if (blockedTags.has(tag)) {
        el.remove();
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim().toLowerCase();
        if (name.startsWith("on")) {
          el.removeAttribute(attr.name);
        } else if (
          (name === "href" || name === "xlink:href" || name === "src") &&
          !val.startsWith("#")
        ) {
          el.removeAttribute(attr.name);
        } else if (val.includes("javascript:") || val.includes("vbscript:")) {
          el.removeAttribute(attr.name);
        }
      }
    }
    const svgEl = doc.documentElement;
    if (!svgEl || svgEl.tagName.toLowerCase() !== "svg") return "";
    if (!svgEl.getAttribute("xmlns")) {
      svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    }
    return new XMLSerializer().serializeToString(svgEl);
  } catch {
    return "";
  }
}

export function CodeBlockView({
  code,
  lang,
  onCopied,
}: {
  code: string;
  lang: string;
  onCopied: () => void;
}) {
  const { t } = useI18n();
  const { copied, copy } = useCopyFeedback();
  const isSvg = isSvgBlock(code, lang);
  const [showPreview, setShowPreview] = useState(isSvg);

  const svgDataUrl = useMemo(() => {
    if (!isSvg) return null;
    const clean = sanitizeSvg(code.trim());
    if (!clean) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
  }, [code, isSvg]);

  const handleDownloadSvg = () => {
    if (!svgDataUrl) return;
    const a = document.createElement("a");
    a.href = svgDataUrl;
    a.download = "basalt-image.svg";
    a.click();
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border/70 bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-1 text-[10px] text-muted-foreground">
        <span className="font-mono uppercase">{isSvg ? "svg" : lang || "code"}</span>
        <div className="flex items-center gap-1.5">
          {isSvg && (
            <>
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-secondary hover:text-foreground"
              >
                {showPreview ? "</>" : t.extra.chatSvgPreview}
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-secondary hover:text-foreground"
              >
                <Download className="h-3 w-3" />
                SVG
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              void copy(code).then((ok) => {
                if (ok) onCopied();
              });
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 hover:bg-secondary hover:text-foreground"
          >
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            {copied ? t.extra.copiedLabel : t.chat.copy}
          </button>
        </div>
      </div>
      {isSvg && showPreview && svgDataUrl ? (
        <div className="flex justify-center bg-card p-4">
          <img
            src={svgDataUrl}
            alt={t.extra.chatSvgAlt}
            className="max-h-80 max-w-full rounded border border-border/40 bg-white/95 p-2"
          />
        </div>
      ) : (
        <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-foreground">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

export function FormattedContent({
  content,
  onCopied,
}: {
  content: string;
  onCopied: () => void;
}) {
  const segments: Array<{ kind: "text" | "code"; value: string; lang: string }> = [];
  const fence = /```([\w+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: "text", value: content.slice(lastIndex, match.index), lang: "" });
    }
    segments.push({ kind: "code", value: match[2].replace(/\n$/, ""), lang: match[1] ?? "" });
    lastIndex = fence.lastIndex;
  }
  if (lastIndex < content.length) {
    segments.push({ kind: "text", value: content.slice(lastIndex), lang: "" });
  }
  return (
    <>
      {segments.map((seg, idx) =>
        seg.kind === "code" ? (
          <CodeBlockView key={idx} code={seg.value} lang={seg.lang} onCopied={onCopied} />
        ) : (
          <span key={idx} className="whitespace-pre-wrap break-words">
            {seg.value.split(/(`[^`\n]+`)/g).map((part, pIdx) =>
              part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
                <code
                  key={pIdx}
                  className="rounded bg-secondary/70 px-1 py-0.5 font-mono text-[11px] text-foreground"
                >
                  {part.slice(1, -1)}
                </code>
              ) : (
                part
              ),
            )}
          </span>
        ),
      )}
    </>
  );
}
