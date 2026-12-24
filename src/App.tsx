import { lazy, Suspense, useEffect, useRef } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { SettingsModal } from "@/components/layout/SettingsModal";
import { ConfiguratorView } from "@/features/configurator/ConfiguratorView";
import { applyAppearance, readAppearance } from "@/lib/appearance";
import {
  listenChatEvents,
  listenHfProgressEvents,
  listenLogEvents,
  listenStatusEvents,
  listenUpdateProgressEvents,
} from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { useChatStore } from "@/stores/useChatStore";
import type { AppSection } from "@/types/config";

const AgentsView = lazy(() =>
  import("@/features/agents/AgentsView").then((m) => ({ default: m.AgentsView })),
);
const ChatView = lazy(() =>
  import("@/features/chat/ChatView").then((m) => ({ default: m.ChatView })),
);
const HuggingFaceView = lazy(() =>
  import("@/features/models/HuggingFaceView").then((m) => ({
    default: m.HuggingFaceView,
  })),
);
const MonitorView = lazy(() =>
  import("@/features/monitor/MonitorView").then((m) => ({ default: m.MonitorView })),
);
const SetupWizard = lazy(() =>
  import("@/features/setup/SetupWizard").then((m) => ({ default: m.SetupWizard })),
);

const SHORTCUT_SECTIONS: AppSection[] = [
  "configurator",
  "chat",
  "models-hf",
  "agents",
  "monitor",
];

export default function App() {
  const activeSection = useBasaltStore((s) => s.activeSection);
  const wizardOpen = useBasaltStore((s) => s.wizardOpen);
  const settingsOpen = useBasaltStore((s) => s.settingsOpen);
  const commandPaletteOpen = useBasaltStore((s) => s.commandPaletteOpen);
  const toasts = useBasaltStore((s) => s.toasts);
  const dismissToast = useBasaltStore((s) => s.dismissToast);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);
  const setSettingsOpen = useBasaltStore((s) => s.setSettingsOpen);
  const setCommandPaletteOpen = useBasaltStore((s) => s.setCommandPaletteOpen);
  const saveCurrentToActiveProfile = useBasaltStore((s) => s.saveCurrentToActiveProfile);
  const activeProfileId = useBasaltStore((s) => s.settings.activeProfileId);
  const serverPid = useBasaltStore((s) => s.serverSnapshot.pid);
  const healthReachable = useBasaltStore((s) => Boolean(s.health?.reachable));
  const bootstrap = useBasaltStore((s) => s.bootstrap);
  const appendLogs = useBasaltStore((s) => s.appendLogs);
  const setServerSnapshot = useBasaltStore((s) => s.setServerSnapshot);
  const upsertHfDownload = useBasaltStore((s) => s.upsertHfDownload);
  const pollHealth = useBasaltStore((s) => s.pollHealth);
  const refreshLoadedModels = useBasaltStore((s) => s.refreshLoadedModels);
  const setUpdateProgress = useBasaltStore((s) => s.setUpdateProgress);
  const applyChatEvent = useChatStore((s) => s.applyStreamEvent);

  useEffect(() => {
    const { theme, density } = readAppearance();
    applyAppearance(theme, density);
    void bootstrap();
    let active = true;
    const unlisteners: Array<() => void> = [];

    // Agrupa ráfagas de basalt://log para evitar clonar el array en cada línea.
    let pendingLogs: Parameters<typeof appendLogs>[0] = [];
    let flushTimer: number | null = null;
    const flushLogs = () => {
      flushTimer = null;
      if (!active || pendingLogs.length === 0) {
        pendingLogs = [];
        return;
      }
      const batch = pendingLogs;
      pendingLogs = [];
      appendLogs(batch);
    };

    const register = (promise: Promise<() => void>) => {
      void promise.then((fn) => {
        if (!active) fn();
        else unlisteners.push(fn);
      });
    };

    register(
      listenLogEvents((entry) => {
        if (!active) return;
        pendingLogs.push(entry);
        if (flushTimer === null) {
          flushTimer = window.setTimeout(flushLogs, 150);
        }
      }),
    );

    register(
      listenStatusEvents((snap) => {
        if (active) setServerSnapshot(snap);
      }),
    );

    register(
      listenHfProgressEvents((progress) => {
        if (active) upsertHfDownload(progress);
      }),
    );

    register(
      listenChatEvents((event) => {
        if (active) applyChatEvent(event);
      }),
    );

    register(
      listenUpdateProgressEvents((progress) => {
        if (active) setUpdateProgress(progress);
      }),
    );

    return () => {
      active = false;
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      pendingLogs = [];
      for (const unlisten of unlisteners) unlisten();
    };
  }, [bootstrap, appendLogs, setServerSnapshot, upsertHfDownload, applyChatEvent, setUpdateProgress]);

  // Evita que soltar un archivo fuera del chat navegue el WebView hacia file:///.
  useEffect(() => {
    const preventFileNav = (e: DragEvent) => {
      if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) {
        e.preventDefault();
      }
    };
    window.addEventListener("dragover", preventFileNav);
    window.addEventListener("drop", preventFileNav);
    return () => {
      window.removeEventListener("dragover", preventFileNav);
      window.removeEventListener("drop", preventFileNav);
    };
  }, []);

  // Atajos globales: Ctrl+K (paleta), Ctrl+1..5 (vistas), Ctrl+, (Ajustes), Ctrl+S (guardar perfil), Esc.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (wizardOpen) return;
      if (e.key === "Escape") {
        if (commandPaletteOpen) setCommandPaletteOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
        return;
      }
      if (e.key === ",") {
        e.preventDefault();
        setSettingsOpen(!settingsOpen);
        return;
      }
      if (e.key.toLowerCase() === "s" && activeProfileId) {
        e.preventDefault();
        void saveCurrentToActiveProfile();
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= SHORTCUT_SECTIONS.length) {
        e.preventDefault();
        setActiveSection(SHORTCUT_SECTIONS[num - 1]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    wizardOpen,
    commandPaletteOpen,
    setCommandPaletteOpen,
    settingsOpen,
    setSettingsOpen,
    setActiveSection,
    saveCurrentToActiveProfile,
    activeProfileId,
  ]);

  // Polling de /health y telemetría en vivo (1 s en Monitor con servidor gestionado o externo); se pausa al ocultar.
  useEffect(() => {
    const serverLive = serverPid !== null || healthReachable;
    const runTick = () => {
      if (document.hidden) return;
      void pollHealth();
      if (activeSection === "monitor") {
        void refreshLoadedModels();
      }
    };
    const onVisibility = () => {
      if (!document.hidden) runTick();
    };
    runTick();
    const intervalMs =
      activeSection === "monitor" && serverLive
        ? 1000
        : activeSection === "monitor"
          ? 2500
          : serverLive
            ? 2500
            : 5000;
    const timer = window.setInterval(runTick, intervalMs);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [serverPid, healthReachable, activeSection, pollHealth, refreshLoadedModels]);

  // Los avisos informativos se cierran solos sin reiniciar timers existentes al añadir nuevos toasts.
  const toastTimersRef = useRef<Map<number, number>>(new Map());
  useEffect(() => {
    const timers = toastTimersRef.current;
    const liveIds = new Set(toasts.map((item) => item.id));
    for (const [id, timer] of timers.entries()) {
      if (!liveIds.has(id)) {
        window.clearTimeout(timer);
        timers.delete(id);
      }
    }
    for (const item of toasts) {
      if (item.kind === "error" || timers.has(item.id)) continue;
      const timer = window.setTimeout(() => {
        timers.delete(item.id);
        dismissToast(item.id);
      }, 4000);
      timers.set(item.id, timer);
    }
  }, [toasts, dismissToast]);
  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  return (
    <AppShell>
      <Suspense fallback={null}>
        {activeSection === "configurator" && <ConfiguratorView />}
        {activeSection === "chat" && <ChatView />}
        {activeSection === "models-hf" && <HuggingFaceView />}
        {activeSection === "agents" && <AgentsView />}
        {activeSection === "monitor" && <MonitorView />}
        {wizardOpen && <SetupWizard />}
      </Suspense>
      <SettingsModal />
      <CommandPalette />
    </AppShell>
  );
}
