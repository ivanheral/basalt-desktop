import { lazy, Suspense, useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { ConfiguratorView } from "@/features/configurator/ConfiguratorView";

const AgentsView = lazy(() =>
  import("@/features/agents/AgentsView").then((m) => ({ default: m.AgentsView })),
);
const ChatView = lazy(() =>
  import("@/features/chat/ChatView").then((m) => ({ default: m.ChatView })),
);
const DiagnosticsView = lazy(() =>
  import("@/features/diagnostics/DiagnosticsView").then((m) => ({
    default: m.DiagnosticsView,
  })),
);
const HuggingFaceView = lazy(() =>
  import("@/features/models/HuggingFaceView").then((m) => ({
    default: m.HuggingFaceView,
  })),
);
const MonitorView = lazy(() =>
  import("@/features/monitor/MonitorView").then((m) => ({ default: m.MonitorView })),
);
const ProfilesView = lazy(() =>
  import("@/features/profiles/ProfilesView").then((m) => ({ default: m.ProfilesView })),
);
const SetupWizard = lazy(() =>
  import("@/features/setup/SetupWizard").then((m) => ({ default: m.SetupWizard })),
);
import {
  listenChatEvents,
  listenHfProgressEvents,
  listenLogEvents,
  listenStatusEvents,
  listenUpdateProgressEvents,
} from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { useChatStore } from "@/stores/useChatStore";

export default function App() {
  const activeSection = useBasaltStore((s) => s.activeSection);
  const wizardOpen = useBasaltStore((s) => s.wizardOpen);
  const toast = useBasaltStore((s) => s.toast);
  const dismissToast = useBasaltStore((s) => s.dismissToast);
  const serverPid = useBasaltStore((s) => s.serverSnapshot.pid);
  const bootstrap = useBasaltStore((s) => s.bootstrap);
  const appendLog = useBasaltStore((s) => s.appendLog);
  const setServerSnapshot = useBasaltStore((s) => s.setServerSnapshot);
  const upsertHfDownload = useBasaltStore((s) => s.upsertHfDownload);
  const pollHealth = useBasaltStore((s) => s.pollHealth);
  const setUpdateProgress = useBasaltStore((s) => s.setUpdateProgress);
  const applyChatEvent = useChatStore((s) => s.applyStreamEvent);

  useEffect(() => {
    void bootstrap();
    let active = true;
    const unlisteners: Array<() => void> = [];

    void listenLogEvents((entry) => {
      if (active) appendLog(entry);
    }).then((fn) => unlisteners.push(fn));

    void listenStatusEvents((snap) => {
      if (active) setServerSnapshot(snap);
    }).then((fn) => unlisteners.push(fn));

    void listenHfProgressEvents((progress) => {
      if (active) upsertHfDownload(progress);
    }).then((fn) => unlisteners.push(fn));

    void listenChatEvents((event) => {
      if (active) applyChatEvent(event);
    }).then((fn) => unlisteners.push(fn));

    void listenUpdateProgressEvents((progress) => {
      if (active) setUpdateProgress(progress);
    }).then((fn) => unlisteners.push(fn));

    return () => {
      active = false;
      for (const unlisten of unlisteners) unlisten();
    };
  }, [bootstrap, appendLog, setServerSnapshot, upsertHfDownload, applyChatEvent, setUpdateProgress]);

  // Polling ligero de /health: más frecuente mientras Basalt está en ejecución.
  useEffect(() => {
    void pollHealth();
    const intervalMs = serverPid !== null ? 2000 : 6000;
    const timer = window.setInterval(() => {
      void pollHealth();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [serverPid, pollHealth]);

  // Cierra notificaciones transitorias automáticamente.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(dismissToast, 4000);
    return () => window.clearTimeout(timer);
  }, [toast, dismissToast]);

  return (
    <AppShell>
      <Suspense fallback={null}>
        {activeSection === "configurator" && <ConfiguratorView />}
        {activeSection === "chat" && <ChatView />}
        {activeSection === "models-hf" && <HuggingFaceView />}
        {activeSection === "agents" && <AgentsView />}
        {activeSection === "profiles" && <ProfilesView />}
        {activeSection === "diagnostics" && <DiagnosticsView />}
        {activeSection === "monitor" && <MonitorView />}
        {wizardOpen && <SetupWizard />}
      </Suspense>
    </AppShell>
  );
}
