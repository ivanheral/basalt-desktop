import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/useI18n";
import { pickFile, pickSavePath } from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { ProfileRecord } from "@/types/config";

export function ProfilesView() {
  const { t } = useI18n();
  const profiles = useBasaltStore((s) => s.profiles);
  const activeId = useBasaltStore((s) => s.settings.activeProfileId);
  const configDirty = useBasaltStore((s) => s.configDirty);
  const applyProfile = useBasaltStore((s) => s.applyProfile);
  const createProfile = useBasaltStore((s) => s.createProfile);
  const toggleFavoriteProfile = useBasaltStore((s) => s.toggleFavoriteProfile);
  const saveCurrentToActiveProfile = useBasaltStore((s) => s.saveCurrentToActiveProfile);
  const duplicateProfile = useBasaltStore((s) => s.duplicateProfile);
  const renameProfile = useBasaltStore((s) => s.renameProfile);
  const deleteProfile = useBasaltStore((s) => s.deleteProfile);
  const importProfile = useBasaltStore((s) => s.importProfile);
  const exportProfile = useBasaltStore((s) => s.exportProfile);
  const setActiveSection = useBasaltStore((s) => s.setActiveSection);

  const [filter, setFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  const activeProfile = profiles.find((p) => p.id === activeId);

  const filtered = profiles.filter((p) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q)
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await createProfile(newName.trim(), newDesc.trim());
    setNewName("");
    setNewDesc("");
    setShowCreate(false);
  };

  const handleImport = async () => {
    const picked = await pickFile({
      title: t.profiles.importBtn,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (picked) await importProfile(picked);
  };

  const handleExport = async (profile: ProfileRecord) => {
    const picked = await pickSavePath({
      title: `${t.extra.profilesExportAria} '${profile.name}'`,
      defaultPath: `${profile.id}.json`,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (picked) await exportProfile(profile, picked);
  };

  const handleCommitRename = async (id: string) => {
    if (!renameText.trim()) return;
    await renameProfile(id, renameText.trim());
    setRenamingId(null);
    setRenameText("");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3">
          {profiles.length > 0 && (
            <>
              <Input
                className="max-w-xs"
                placeholder={t.profiles.searchPlaceholder}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {filtered.length}{" "}
                {filtered.length === 1 ? t.extra.profilesSingular : t.extra.profilesPlural}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => void handleImport()}>
            <Upload className="h-3.5 w-3.5" />
            {t.profiles.importBtn}
          </Button>
          {activeProfile && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void saveCurrentToActiveProfile()}
            >
              <Save className="h-3.5 w-3.5" />
              {t.extra.profilesSaveActiveHint} {activeProfile.name}
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowCreate((v) => !v)}
          >
            {showCreate ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {t.extra.profilesNewBtn}
          </Button>
        </div>
      </div>

      {showCreate && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium">{t.profiles.createTitle}</CardTitle>
            <CardDescription>{t.profiles.createDesc}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 md:grid-cols-5">
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="profile-new-name">{t.profiles.nameLabel}</Label>
                <Input
                  id="profile-new-name"
                  placeholder={t.extra.profilesNamePh}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="profile-new-desc">{t.profiles.descLabel}</Label>
                <Input
                  id="profile-new-desc"
                  placeholder={t.extra.profilesDescPh}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" className="w-full" disabled={!newName.trim()}>
                  <Plus className="h-3.5 w-3.5" />
                  {t.profiles.createBtn}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {profiles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-xs text-muted-foreground">{t.extra.profilesEmptyNone}</p>
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="h-3.5 w-3.5" />
              {t.profiles.createBtn}
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-xs text-muted-foreground">
            {t.extra.profilesEmpty}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((profile) => {
            const isActive = profile.id === activeId;
            const firstModel = profile.config.models?.[0];
            const modelCount = profile.config.models?.length ?? 0;

            const metaParts = [
              `${modelCount} ${modelCount === 1 ? t.extra.profileModelSingular : t.extra.profileModelPlural}`,
              firstModel?.kv ? `kv:${String(firstModel.kv)}` : null,
              firstModel?.["max-context"] ? `ctx:${String(firstModel["max-context"])}` : null,
              firstModel?.gpu !== undefined ? `gpu:${String(firstModel.gpu)}` : null,
            ].filter(Boolean);

            return (
              <Card
                key={profile.id}
                className={
                  isActive
                    ? "border-brand/50 bg-card"
                    : "hover:border-border"
                }
              >
                <CardHeader className="space-y-1.5 pb-3">
                  <div className="flex items-start justify-between gap-2">
                    {renamingId === profile.id ? (
                      <div className="flex flex-1 gap-1.5">
                        <Input
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleCommitRename(profile.id);
                            if (e.key === "Escape") setRenamingId(null);
                          }}
                          autoFocus
                          className="h-8 text-xs"
                        />
                        <Button
                          size="icon"
                          variant="secondary"
                          aria-label={t.extra.profileConfirmDelete}
                          onClick={() => void handleCommitRename(profile.id)}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <CardTitle className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-medium">
                        {profile.favorite && (
                          <Star className="h-3 w-3 shrink-0 fill-brand/85 text-brand/85" />
                        )}
                        <span className="truncate">{profile.name}</span>
                        {isActive && (
                          <Badge variant="success" className="text-[10px]">
                            {t.extra.profilesActiveBadge}
                          </Badge>
                        )}
                        {isActive && configDirty && (
                          <Badge variant="warning" className="text-[10px]">
                            {t.extra.profilesUnsavedBadge}
                          </Badge>
                        )}
                      </CardTitle>
                    )}
                    <button
                      type="button"
                      onClick={() => void toggleFavoriteProfile(profile.id)}
                      className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:text-brand"
                      title={profile.name}
                      aria-label={profile.name}
                      aria-pressed={Boolean(profile.favorite)}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          profile.favorite ? "fill-brand/85 text-brand/85" : ""
                        }`}
                      />
                    </button>
                  </div>
                  <CardDescription className="line-clamp-2 text-[11px]">
                    {profile.description || t.extra.profileNoDesc}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="truncate font-mono text-[11px] text-muted-foreground tabular-nums">
                    {metaParts.join(" · ")}
                    {profile.executable
                      ? ` · bin:${profile.executable.split(/[\\/]/).slice(-3, -1).join("/")}`
                      : ""}
                  </p>

                  <div className="flex items-center gap-1 border-t border-border/50 pt-3">
                    <Button
                      size="sm"
                      variant={isActive ? "ghost" : "secondary"}
                      className="flex-1 justify-center"
                      onClick={() => {
                        applyProfile(profile);
                        setActiveSection("configurator");
                      }}
                    >
                      {isActive ? t.profiles.editBtn : t.profiles.loadBtn}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title={t.extra.profilesRenameAria}
                      aria-label={`${t.extra.profilesRenameAria} ${profile.name}`}
                      onClick={() => {
                        setRenamingId(profile.id);
                        setRenameText(profile.name);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title={t.extra.profilesDuplicateAria}
                      aria-label={`${t.extra.profilesDuplicateAria} ${profile.name}`}
                      onClick={() => void duplicateProfile(profile.id)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title={t.extra.profilesExportAria}
                      aria-label={`${t.extra.profilesExportAria} ${profile.name}`}
                      onClick={() => void handleExport(profile)}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                    <ConfirmButton
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      title={t.extra.profilesDeleteAria}
                      aria-label={`${t.extra.profilesDeleteAria} ${profile.name}`}
                      confirmLabel={t.extra.profileConfirmDelete}
                      cancelLabel={t.extra.profileCancel}
                      onConfirm={() => void deleteProfile(profile.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </ConfirmButton>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
