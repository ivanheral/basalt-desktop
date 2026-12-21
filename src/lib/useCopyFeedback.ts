import { useCallback, useEffect, useRef, useState } from "react";
import { copyToClipboard } from "@/lib/tauri";

/** Hook ligero para copiar texto al portapapeles con feedback visual temporal. */
export function useCopyFeedback(delayMs = 1600) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      const ok = await copyToClipboard(text);
      if (ok) {
        setCopied(true);
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopied(false), delayMs);
      }
      return ok;
    },
    [delayMs],
  );

  return { copied, copy };
}
