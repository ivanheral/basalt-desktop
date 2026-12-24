import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/useI18n";
import {
  api,
  isTauriRuntime,
  listenInstallProgressEvents,
  pickDirectory,
  pickFile,
} from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { DetectedAgent } from "@/types/config";
import { GpuStep, RuntimeStep } from "./steps/GpuAndRuntimeSteps";
import { PreferencesStep, SummaryStep } from "./steps/PrefsAndSummarySteps";
import { PathsStep, WelcomeStep } from "./steps/WelcomeAndPathsSteps";
import type { WizardFormState } from "./steps/shared";

const STEPS = [
  { id: "welcome", label: "Bienvenida" },
  { id: "paths", label: "Rutas" },
  { id: "gpu", label: "GPU" },
  { id: "runtime", label: "Python y CUDA" },
  { id: "preferences", label: "Preferencias" },
  { id: "summary", label: "Resumen" },
] as const;

export function SetupWizard() {
  const { t } = useI18n();
  const settings = useBasaltStore((s) => s.settings);
  const profiles = useBasaltStore((s) => s.profiles);
  const models = useBasaltStore((s) => s.models);
  const detectedExecutables = useBasaltStore((s) => s.detectedExecutables);
  const tauriAvailable = useBasaltStore((s) => s.tauriAvailable);
  const inspection = useBasaltStore((s) => s.systemInspection);
  const inspecting = useBasaltStore((s) => s.systemInspecting);
  const doctorReport = useBasaltStore((s) => s.doctorReport);
  const doctorRunning = useBasaltStore((s) => s.doctorRunning);
  const closeWizard = useBasaltStore((s) => s.closeWizard);
  const inspectSystem = useBasaltStore((s) => s.inspectSystem);
  const prepareInstallWorkspace = useBasaltStore((s) => s.prepareInstallWorkspace);
  const detectEnvironment = useBasaltStore((s) => s.detectEnvironment);
  const runDoctor = useBasaltStore((s) => s.runDoctor);
  const completeSetup = useBasaltStore((s) => s.completeSetup);
  const persistSettings = useBasaltStore((s) => s.persistSettings);
  const updateSettingsLocal = useBasaltStore((s) => s.updateSettingsLocal);
  const notify = useBasaltStore((s) => s.notify);

  const [stepIndex, setStepIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [appVersion, setAppVersion] = useState("0.7.4");
  const [agents, setAgents] = useState<DetectedAgent[]>([]);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [installLog, setInstallLog] = useState<Record<string, string[]>>({});
  const [form, setForm] = useState<WizardFormState>(() => ({
    installRoot: settings.installRoot,
    basaltExecutable: settings.basaltExecutable,
    modelsDir: settings.modelsDir,
    pythonPath: settings.pythonPath,
    probeExecutable: settings.probeExecutable,
    profileId: settings.activeProfileId ?? profiles[0]?.id ?? "",
    host: "127.0.0.1",
    port: 8080,
    minimizeToTray: settings.minimizeToTray,
  }));

  const profileTouchedRef = useRef(false);
  const patchForm = (patch: Partial<WizardFormState>) => {
    if ("profileId" in patch) {
      profileTouchedRef.current = true;
    }
    setForm((prev) => ({ ...prev, ...patch }));
  };

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    void api
      .getAppInfo()
      .then((info) => {
        if (active) setAppVersion(info.version);
      })
      .catch(() => {});
    void api
      .detectAgents()
      .then((list) => {
        if (active) setAgents(list);
      })
      .catch(() => {});
    void inspectSystem({
      targetPath: settings.modelsDir || settings.installRoot || undefined,
      basaltExecutable: settings.basaltExecutable || undefined,
      pythonPath: settings.pythonPath || undefined,
    }).then((report) => {
      if (!active || !report) return;
      setForm((prev) => ({
        ...prev,
        installRoot: prev.installRoot || report.defaultInstallRoot,
        pythonPath: prev.pythonPath || report.python.executable || "",
        profileId:
          profileTouchedRef.current || !profiles.some((p) => p.id === report.recommendedProfileId)
            ? prev.profileId
            : report.recommendedProfileId,
      }));
    });
    return () => {
      active = false;
    };
    // Solo se ejecuta al abrir el asistente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void listenInstallProgressEvents((evt) => {
      if (!active) return;
      setInstallLog((prev) => {
        const current = prev[evt.id] ?? [];
        return {
          ...prev,
          [evt.id]: [...current, evt.line].slice(-40),
        };
      });
    }).then((fn) => {
      if (!active) fn();
      else unlisten = fn;
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const handleInstallPrereq = async (id: string) => {
    if (!isTauriRuntime()) return;
    setInstallingId(id);
    setInstallLog((prev) => ({ ...prev, [id]: [] }));
    try {
      const res = await api.installPrerequisite(id, form.pythonPath || undefined);
      if (res.ok) {
        notify("success", t.extra.wizardInstallDone);
        await handleRescan();
      } else {
        notify("error", `${t.extra.wizardInstallFailed} (exit ${res.exitCode ?? "?"})`);
      }
    } catch (err) {
      const msg = String(err);
      if (/cancelad/i.test(msg)) {
        notify("info", t.extra.wizardInstallCancelled);
      } else {
        notify("error", `${t.extra.wizardInstallFailed}: ${msg}`);
      }
    } finally {
      setInstallingId(null);
    }
  };

  const handleCancelInstall = async () => {
    if (!isTauriRuntime()) return;
    await api.cancelPrerequisiteInstall().catch(() => {});
  };

  const handleRescan = async () => {
    const report = await inspectSystem({
      targetPath: form.modelsDir || form.installRoot || undefined,
      basaltExecutable: form.basaltExecutable || undefined,
      pythonPath: form.pythonPath || undefined,
    });
    if (!report) return;
    setForm((prev) => ({
      ...prev,
      installRoot: prev.installRoot || report.defaultInstallRoot,
      pythonPath: prev.pythonPath || report.python.executable || "",
      profileId:
        profileTouchedRef.current || !profiles.some((p) => p.id === report.recommendedProfileId)
          ? prev.profileId
          : report.recommendedProfileId,
    }));
  };

  const handleAutoDetect = async () => {
    await detectEnvironment();
    const fresh = useBasaltStore.getState().settings;
    setForm((prev) => ({
      ...prev,
      basaltExecutable: fresh.basaltExecutable || prev.basaltExecutable,
      modelsDir: fresh.modelsDir || prev.modelsDir,
      pythonPath: fresh.pythonPath || prev.pythonPath,
      probeExecutable: fresh.probeExecutable || prev.probeExecutable,
    }));
    await handleRescan();
  };

  const handleBrowseDir = async (field: "installRoot" | "modelsDir", title: string) => {
    const picked = await pickDirectory(title);
    if (picked) {
      patchForm({ [field]: picked });
      void inspectSystem({
        targetPath: picked,
        basaltExecutable: form.basaltExecutable || undefined,
        pythonPath: form.pythonPath || undefined,
      });
    }
  };

  const handleBrowseFile = async (
    field: "basaltExecutable" | "pythonPath" | "probeExecutable",
    title: string,
  ) => {
    const picked = await pickFile({ title });
    if (picked) patchForm({ [field]: picked });
  };

  const handleCreateWorkspace = async () => {
    const res = await prepareInstallWorkspace(form.installRoot);
    if (res && !form.modelsDir.trim()) {
      patchForm({ modelsDir: res.modelsDir });
    }
    if (res) {
      void inspectSystem({
        targetPath: res.modelsDir,
        basaltExecutable: form.basaltExecutable || undefined,
        pythonPath: form.pythonPath || undefined,
      });
    }
  };

  const handleRunDoctor = async () => {
    updateSettingsLocal({
      basaltExecutable: form.basaltExecutable,
      modelsDir: form.modelsDir,
      pythonPath: form.pythonPath,
      probeExecutable: form.probeExecutable,
    });
    await runDoctor();
  };

  const handleSkip = async () => {
    if (tauriAvailable) {
      await persistSettings({ setupCompleted: true });
    } else {
      updateSettingsLocal({ setupCompleted: true });
    }
    closeWizard();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        void handleSkip();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tauriAvailable]);

  const handleFinish = async (navigateTo?: "models-hf") => {
    setSaving(true);
    try {
      await completeSetup({
        installRoot: form.installRoot,
        basaltExecutable: form.basaltExecutable,
        modelsDir: form.modelsDir,
        pythonPath: form.pythonPath,
        probeExecutable: form.probeExecutable,
        minimizeToTray: form.minimizeToTray,
        profileId: form.profileId || undefined,
        host: form.host,
        port: form.port,
        navigateTo,
      });
    } finally {
      setSaving(false);
    }
  };

  const currentStep = STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === STEPS.length - 1;
  const stepLabelMap: Record<(typeof STEPS)[number]["id"], string> = {
    welcome: t.wizard.steps.welcome,
    paths: t.wizard.steps.paths,
    gpu: t.wizard.steps.gpu,
    runtime: t.wizard.steps.runtime,
    preferences: t.wizard.steps.preferences,
    summary: t.wizard.steps.summary,
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.extra.wizardAria}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-border/70 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <img src="/basalt-desktop.svg" alt="Basalt Desktop" className="h-6 w-6 shrink-0" />
            <div>
              <p className="text-sm font-medium text-foreground">{t.wizard.headerTitle}</p>
              <p className="text-[11px] text-muted-foreground">
                {t.wizard.stepLabel} {stepIndex + 1} {t.wizard.of} {STEPS.length} ·{" "}
                {stepLabelMap[currentStep.id]}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleSkip()}
            className="cursor-pointer rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label={t.wizard.closeAria}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-border/50 bg-background/40 px-6 py-3">
          <ol className="flex items-center gap-1.5 overflow-x-auto">
            {STEPS.map((step, idx) => {
              const done = idx < stepIndex;
              const active = idx === stepIndex;
              return (
                <li key={step.id} className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStepIndex(idx)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "bg-foreground text-background"
                        : done
                          ? "bg-success/15 text-success hover:bg-success/25"
                          : "bg-secondary/50 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {done ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <span className="font-mono text-[10px]">{idx + 1}</span>
                    )}
                    <span>{stepLabelMap[step.id]}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {currentStep.id === "welcome" && (
            <WelcomeStep
              inspection={inspection}
              tauriAvailable={tauriAvailable}
              appVersion={appVersion}
            />
          )}
          {currentStep.id === "paths" && (
            <PathsStep
              form={form}
              inspection={inspection}
              detectedExecutables={detectedExecutables}
              modelsCount={models.length}
              onChange={patchForm}
              onBrowseDir={(field, title) => void handleBrowseDir(field, title)}
              onBrowseFile={(field, title) => void handleBrowseFile(field, title)}
              onAutoDetect={() => void handleAutoDetect()}
              onCreateWorkspace={() => void handleCreateWorkspace()}
            />
          )}
          {currentStep.id === "gpu" && (
            <GpuStep
              inspection={inspection}
              inspecting={inspecting}
              onRescan={() => void handleRescan()}
            />
          )}
          {currentStep.id === "runtime" && (
            <RuntimeStep
              inspection={inspection}
              inspecting={inspecting}
              hasBasaltExe={Boolean(form.basaltExecutable.trim())}
              tauriAvailable={tauriAvailable}
              installingId={installingId}
              installLog={installLog}
              doctorReport={doctorReport}
              doctorRunning={doctorRunning}
              onRescan={() => void handleRescan()}
              onRunDoctor={() => void handleRunDoctor()}
              onInstallPrereq={(id) => void handleInstallPrereq(id)}
              onCancelInstall={() => void handleCancelInstall()}
              onCommandCopied={() => notify("success", t.extra.copiedLabel)}
            />
          )}
          {currentStep.id === "preferences" && (
            <PreferencesStep
              form={form}
              profiles={profiles}
              recommendedProfileId={inspection?.recommendedProfileId}
              agents={agents}
              onChange={patchForm}
            />
          )}
          {currentStep.id === "summary" && (
            <SummaryStep form={form} inspection={inspection} profiles={profiles} />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-background/40 px-6 py-3.5">
          <Button variant="ghost" size="sm" onClick={() => void handleSkip()}>
            {t.wizard.skip}
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {!isFirst && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t.wizard.back}
              </Button>
            )}

            {!isLast ? (
              <Button
                size="sm"
                onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
              >
                {t.wizard.next}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  onClick={() => void handleFinish("models-hf")}
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.wizard.finishHf}
                </Button>
                <Button size="sm" disabled={saving} onClick={() => void handleFinish()}>
                  <Check className="h-3.5 w-3.5" />
                  {saving ? t.wizard.saving : t.wizard.finish}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
