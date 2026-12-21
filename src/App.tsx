import { useEffect } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { AgentsView } from "@/features/agents/AgentsView";
import { ConfiguratorView } from "@/features/configurator/ConfiguratorView";
import { DiagnosticsView } from "@/features/diagnostics/DiagnosticsView";
import { HuggingFaceView } from "@/features/models/HuggingFaceView";
import { MonitorView } from "@/features/monitor/MonitorView";
import { ProfilesView } from "@/features/profiles/ProfilesView";
import {
  listenHfProgressEvents,
  listenLogEvents,
  listenStatusEvents,
} from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";

export default function App() {
  const activeSection = useBasaltStore((s) => s.activeSection);
  const toast = useBasaltStore((s) => s.toast);
  const dismissToast = useBasaltStore((s) => s.dismissToast);
  const serverPid = useBasaltStore((s) => s.serverSnapshot.pid);
  const bootstrap = useBasaltStore((s) => s.bootstrap);
  const appendLog = useBasaltStore((s) => s.appendLog);
  const setServerSnapshot = useBasaltStore((s) => s.setServerSnapshot);
  const upsertHfDownload = useBasaltStore((s) => s.upsertHfDownload);
  const pollHealth = useBasaltStore((s) => s.pollHealth);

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

    return () => {
      active = false;
      for (const unlisten of unlisteners) unlisten();
    };
  }, [bootstrap, appendLog, setServerSnapshot, upsertHfDownload]);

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
      {activeSection === "configurator" && <ConfiguratorView />}
      {activeSection === "models-hf" && <HuggingFaceView />}
      {activeSection === "agents" && <AgentsView />}
      {activeSection === "profiles" && <ProfilesView />}
      {activeSection === "diagnostics" && <DiagnosticsView />}
      {activeSection === "monitor" && <MonitorView />}
    </AppShell>
  );
}
