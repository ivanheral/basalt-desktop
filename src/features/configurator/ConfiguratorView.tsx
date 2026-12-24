import { useState } from "react";
import { Check, Save, SaveAll, Terminal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/useI18n";
import { useBasaltStore } from "@/stores/useBasaltStore";
import { AdvancedTab } from "./AdvancedTab";
import { CliPreviewBar } from "./CliPreviewBar";
import { HardwareTab } from "./HardwareTab";
import { ModelsTab } from "./ModelsTab";
import { SamplingTab } from "./SamplingTab";
import { ServerTab } from "./ServerTab";

export function ConfiguratorView() {
  const { t } = useI18n();
  const activeProfileId = useBasaltStore((s) => s.settings.activeProfileId);
  const profiles = useBasaltStore((s) => s.profiles);
  const configDirty = useBasaltStore((s) => s.configDirty);
  const validationIssues = useBasaltStore((s) => s.validationIssues);
  const extraArgsError = useBasaltStore((s) => s.extraArgsError);
  const saveCurrentToActiveProfile = useBasaltStore((s) => s.saveCurrentToActiveProfile);
  const createProfile = useBasaltStore((s) => s.createProfile);

  const [showCli, setShowCli] = useState(false);
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [newProfileName, setNewProfileName] = useState("");
  const [newProfileDesc, setNewProfileDesc] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  const errorCount = validationIssues.length;
  const saveDisabled = errorCount > 0 || Boolean(extraArgsError);

  const handleSaveAsSubmit = async () => {
    const trimmedName = newProfileName.trim();
    if (!trimmedName || saveDisabled || savingProfile) return;
    setSavingProfile(true);
    try {
      const ok = await createProfile(trimmedName, newProfileDesc.trim(), false);
      if (ok) {
        setNewProfileName("");
        setNewProfileDesc("");
        setShowSaveAs(false);
      }
    } finally {
      setSavingProfile(false);
    }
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
          {activeProfile && (
            <Button
              size="sm"
              variant={configDirty ? "secondary" : "ghost"}
              disabled={saveDisabled}
              className={
                configDirty
                  ? "border border-warning/35 text-warning hover:bg-warning/10"
                  : undefined
              }
              title={activeProfile.name}
              onClick={() => void saveCurrentToActiveProfile()}
            >
              <Save className="h-3.5 w-3.5" />
              {t.extra.cfgSaveBtn}
            </Button>
          )}

          <Button
            size="sm"
            variant={showSaveAs ? "secondary" : "ghost"}
            aria-pressed={showSaveAs}
            disabled={saveDisabled}
            onClick={() => {
              setShowSaveAs((v) => !v);
              if (!showSaveAs && activeProfile && !newProfileName) {
                setNewProfileName(`${activeProfile.name} (${t.extra.copySuffix})`);
              }
            }}
          >
            <SaveAll className="h-3.5 w-3.5" />
            {t.extra.cfgSaveAsBtn}
          </Button>

          <Button
            size="sm"
            variant={showCli ? "secondary" : "ghost"}
            aria-pressed={showCli}
            onClick={() => setShowCli((v) => !v)}
          >
            <Terminal className="h-3.5 w-3.5" />
            {t.extra.cliPreviewBtn}
          </Button>
        </div>
      </div>

      {showSaveAs && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveAsSubmit();
          }}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/35 bg-card p-3"
        >
          <Input
            autoFocus
            aria-label={t.extra.cfgSaveAsPlaceholder}
            placeholder={t.extra.cfgSaveAsPlaceholder}
            className="h-8 min-w-[12rem] flex-1 text-xs"
            value={newProfileName}
            onChange={(e) => setNewProfileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setShowSaveAs(false);
              }
            }}
          />
          <Input
            aria-label={t.extra.cfgSaveAsDescPlaceholder}
            placeholder={t.extra.cfgSaveAsDescPlaceholder}
            className="h-8 min-w-[12rem] flex-1 text-xs"
            value={newProfileDesc}
            onChange={(e) => setNewProfileDesc(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setShowSaveAs(false);
              }
            }}
          />
          <Button
            type="submit"
            size="sm"
            disabled={!newProfileName.trim() || errorCount > 0 || savingProfile}
          >
            <Check className="h-3.5 w-3.5" />
            {t.extra.cfgSaveBtn}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setShowSaveAs(false)}
          >
            <X className="h-3.5 w-3.5" />
            {t.extra.profileCancel}
          </Button>
        </form>
      )}

      {showCli && <CliPreviewBar />}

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
  );
}
