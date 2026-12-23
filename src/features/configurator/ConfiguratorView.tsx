import { useState } from "react";
import { Code2, Columns2, Save, SlidersHorizontal, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/useI18n";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { AdvancedTab } from "./AdvancedTab";
import { CliPreviewBar } from "./CliPreviewBar";
import { HardwareTab } from "./HardwareTab";
import { JsonHighlightEditor } from "./JsonHighlightEditor";
import { ModelsTab } from "./ModelsTab";
import { SamplingTab } from "./SamplingTab";
import { ServerTab } from "./ServerTab";

type ViewMode = "form" | "split" | "json";

const VIEW_MODES: Array<{ id: ViewMode; icon: typeof SlidersHorizontal }> = [
  { id: "form", icon: SlidersHorizontal },
  { id: "split", icon: Columns2 },
  { id: "json", icon: Code2 },
];

export function ConfiguratorView() {
  const { t } = useI18n();
  const activeProfileId = useBasaltStore((s) => s.settings.activeProfileId);
  const profiles = useBasaltStore((s) => s.profiles);
  const configDirty = useBasaltStore((s) => s.configDirty);
  const jsonError = useBasaltStore((s) => s.jsonError);
  const validationIssues = useBasaltStore((s) => s.validationIssues);
  const saveCurrentToActiveProfile = useBasaltStore((s) => s.saveCurrentToActiveProfile);

  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== "undefined" && window.innerWidth >= 1440 ? "split" : "form",
  );
  const [showCli, setShowCli] = useState(false);

  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  const errorCount = jsonError ? 1 : validationIssues.length;

  const modeLabel: Record<ViewMode, string> = {
    form: t.configurator.viewForm,
    split: t.configurator.viewSplit,
    json: t.configurator.viewJson,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-sm font-medium tracking-tight text-foreground">
            {t.configurator.title}
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t.configurator.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {configDirty && activeProfile && (
            <Button
              size="sm"
              variant="secondary"
              className="border border-warning/35 text-warning hover:bg-warning/10"
              onClick={() => void saveCurrentToActiveProfile()}
            >
              <Save className="h-3.5 w-3.5" />
              {t.extra.profilesSaveActiveHint} {activeProfile.name}
            </Button>
          )}

          <Button
            size="sm"
            variant={showCli ? "secondary" : "ghost"}
            aria-pressed={showCli}
            onClick={() => setShowCli((v) => !v)}
          >
            <Terminal className="h-3.5 w-3.5" />
            {t.extra.cliPreviewBtn}
          </Button>

          <div className="inline-flex items-center gap-0.5 rounded-lg bg-secondary/60 p-0.5">
            {VIEW_MODES.map((mode) => {
              const Icon = mode.icon;
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setViewMode(mode.id)}
                  className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-card text-foreground ring-1 ring-border"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{modeLabel[mode.id]}</span>
                  {mode.id === "json" && errorCount > 0 && (
                    <span className="rounded-full bg-destructive/20 px-1.5 py-0.5 font-mono text-[10px] text-destructive tabular-nums">
                      {errorCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {showCli && <CliPreviewBar />}

      <div
        className={`grid items-start gap-6 ${viewMode === "split" ? "xl:grid-cols-12" : "grid-cols-1"}`}
      >
        {viewMode !== "json" && (
          <div className={viewMode === "split" ? "xl:col-span-7" : ""}>
            <Tabs defaultValue="models">
              <TabsList>
                <TabsTrigger value="models">{t.extra.cfgTabModels}</TabsTrigger>
                <TabsTrigger value="hardware">{t.extra.cfgTabHardware}</TabsTrigger>
                <TabsTrigger value="server">{t.extra.cfgTabServer}</TabsTrigger>
                <TabsTrigger value="sampling">{t.extra.cfgTabSampling}</TabsTrigger>
                <TabsTrigger value="advanced">{t.extra.cfgTabAdvanced}</TabsTrigger>
              </TabsList>

              <TabsContent value="models">
                <ModelsTab />
              </TabsContent>
              <TabsContent value="hardware">
                <HardwareTab />
              </TabsContent>
              <TabsContent value="server">
                <ServerTab />
              </TabsContent>
              <TabsContent value="sampling">
                <SamplingTab />
              </TabsContent>
              <TabsContent value="advanced">
                <AdvancedTab />
              </TabsContent>
            </Tabs>
          </div>
        )}

        {viewMode !== "form" && (
          <div
            className={`rounded-xl border border-border/70 bg-card p-4 ${
              viewMode === "split" ? "xl:sticky xl:top-20 xl:col-span-5" : ""
            }`}
          >
            <JsonHighlightEditor />
          </div>
        )}
      </div>
    </div>
  );
}
