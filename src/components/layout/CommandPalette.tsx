import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bot,
  Download,
  FolderKanban,
  MessageSquare,
  Play,
  RotateCw,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  Stethoscope,
} from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { modKeyLabel } from "@/lib/utils";
import { useBasaltStore } from "@/stores/useBasaltStore";

interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  icon: typeof SlidersHorizontal;
  run: () => void;
}

export function CommandPalette() {
  const { t } = useI18n();
  const open = useBasaltStore((s) => s.commandPaletteOpen);
  const setOpen = useBasaltStore((s) => s.setCommandPaletteOpen);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const setSettingsOpen = useBasaltStore((s) => s.setSettingsOpen);
  const profiles = useBasaltStore((s) => s.profiles);
  const applyProfile = useBasaltStore((s) => s.applyProfile);
  const serverRunning = useBasaltStore((s) => s.serverSnapshot.pid !== null);
  const startServer = useBasaltStore((s) => s.startServer);
  const restartServer = useBasaltStore((s) => s.restartServer);
  const stopAllModels = useBasaltStore((s) => s.stopAllModels);
  const runDoctor = useBasaltStore((s) => s.runDoctor);

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setSelectedIndex(0);
    } else {
      setQuery("");
      setSelectedIndex(0);
      if (previousFocusRef.current) {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      { id: "nav-cfg", label: t.nav.configurator, icon: SlidersHorizontal, run: () => setActiveSection("configurator") },
      { id: "nav-chat", label: t.nav.chat, icon: MessageSquare, run: () => setActiveSection("chat") },
      { id: "nav-hf", label: t.nav.modelsHf, icon: Download, run: () => setActiveSection("models-hf") },
      { id: "nav-agents", label: t.nav.agents, icon: Bot, run: () => setActiveSection("agents") },
      { id: "nav-monitor", label: t.nav.monitor, icon: Activity, run: () => setActiveSection("monitor") },
      { id: "act-settings", label: t.extra.settingsBtn, hint: `${modKeyLabel()},`, icon: Settings, run: () => setSettingsOpen(true) },
      { id: "act-doctor", label: t.diagnostics.runDoctor, icon: Stethoscope, run: () => { setActiveSection("monitor"); void runDoctor(); } },
      ...(serverRunning
        ? [
            { id: "act-restart", label: t.header.restart, icon: RotateCw, run: () => void restartServer() },
            { id: "act-stop", label: t.header.stop, icon: Square, run: () => void stopAllModels() },
          ]
        : [{ id: "act-start", label: t.header.launch, icon: Play, run: () => void startServer() }]),
    ];

    for (const p of profiles) {
      base.push({
        id: `prof-${p.id}`,
        label: p.name,
        hint: t.nav.profiles,
        icon: FolderKanban,
        run: () => {
          applyProfile(p);
          setActiveSection("configurator");
        },
      });
    }
    return base;
  }, [t, profiles, serverRunning, setActiveSection, setSettingsOpen, applyProfile, startServer, restartServer, stopAllModels, runDoctor]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (i) => i.label.toLowerCase().includes(q) || (i.hint ?? "").toLowerCase().includes(q),
      )
    : items;

  const closeAndRun = (item: PaletteItem) => {
    setOpen(false);
    setQuery("");
    item.run();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.extra.cmdPaletteBtn}
      className="fixed inset-0 z-50 flex items-start justify-center bg-background/75 px-4 pt-24 backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "ArrowDown" && filtered.length > 0) {
                e.preventDefault();
                setSelectedIndex((prev) => (prev + 1) % filtered.length);
              } else if (e.key === "ArrowUp" && filtered.length > 0) {
                e.preventDefault();
                setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
              } else if (e.key === "Enter" && filtered.length > 0) {
                const target = filtered[Math.min(selectedIndex, filtered.length - 1)];
                if (target) closeAndRun(target);
              }
            }}
            placeholder={t.extra.cmdPalettePlaceholder}
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              {t.extra.cmdPaletteEmpty}
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === Math.min(selectedIndex, filtered.length - 1);
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => closeAndRun(item)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs text-foreground transition-colors ${
                    active ? "bg-secondary" : "hover:bg-secondary"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.hint && (
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {item.hint}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
