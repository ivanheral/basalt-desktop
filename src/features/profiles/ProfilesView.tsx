import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  FolderKanban,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
  Upload,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pickFile, pickSavePath } from "@/lib/tauri";
import { useBasaltStore } from "@/stores/useBasaltStore";
import type { ProfileRecord } from "@/types/config";

export function ProfilesView() {
  const profiles = useBasaltStore((s) => s.profiles);
  const activeId = useBasaltStore((s) => s.settings.activeProfileId);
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
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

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
  };

  const handleImport = async () => {
    const picked = await pickFile({
      title: "Importar perfil o basalt_config.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (picked) await importProfile(picked);
  };

  const handleExport = async (profile: ProfileRecord) => {
    const picked = await pickSavePath({
      title: `Exportar perfil '${profile.name}'`,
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
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <FolderKanban className="h-4 w-4 text-primary" />
              Guardar configuración actual como perfil
            </CardTitle>
            <CardDescription>
              Crea presets reutilizables (p.ej. &quot;Coding 128K&quot;, &quot;Bajo VRAM&quot;, &quot;Multi-GPU&quot;) e impórtalos o expórtalos en JSON.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void handleImport()}>
              <Upload className="h-3.5 w-3.5" />
              Importar .json
            </Button>
            {activeId && (
              <Button variant="secondary" size="sm" onClick={() => void saveCurrentToActiveProfile()}>
                <Save className="h-3.5 w-3.5" />
                Guardar cambios al activo
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleCreate(e)} className="grid gap-3 md:grid-cols-5">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="profile-new-name">Nombre del perfil</Label>
              <Input
                id="profile-new-name"
                placeholder="Ej. Coding Qwen4 256K"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="profile-new-desc">Descripción</Label>
              <Input
                id="profile-new-desc"
                placeholder="Notas breves de hardware o caso de uso"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={!newName.trim()}>
                <Plus className="h-4 w-4" />
                Crear perfil
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-3">
        <Input
          className="max-w-xs"
          placeholder="Buscar perfil…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <span className="font-mono text-xs text-muted-foreground">
          {filtered.length} perfiles
        </span>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No hay perfiles que coincidan con el filtro.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((profile) => {
            const isActive = profile.id === activeId;
            const firstModel = profile.config.models?.[0];
            const modelCount = profile.config.models?.length ?? 0;

            return (
              <Card
                key={profile.id}
                className={isActive ? "border-primary/60 bg-card" : "hover:border-border/80"}
              >
                <CardHeader className="space-y-2 pb-3">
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
                          className="h-8 w-8 shrink-0"
                          onClick={() => void handleCommitRename(profile.id)}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <CardTitle className="flex items-center gap-1.5 text-sm">
                        {profile.favorite && (
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />
                        )}
                        <span>{profile.name}</span>
                      </CardTitle>
                    )}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void toggleFavoriteProfile(profile.id)}
                        className="cursor-pointer rounded p-1 text-muted-foreground hover:text-amber-400"
                        title={profile.favorite ? "Quitar de favoritos" : "Añadir a favoritos"}
                        aria-label={profile.favorite ? "Quitar de favoritos" : "Añadir a favoritos"}
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            profile.favorite ? "fill-amber-400 text-amber-400" : ""
                          }`}
                        />
                      </button>
                      {isActive && <Badge variant="default">Activo</Badge>}
                    </div>
                  </div>
                  <CardDescription className="line-clamp-2 text-xs">
                    {profile.description || "Sin descripción."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                    <Badge variant="outline">
                      {modelCount} {modelCount === 1 ? "modelo" : "modelos"}
                    </Badge>
                    {firstModel?.kv && <Badge variant="outline">kv:{String(firstModel.kv)}</Badge>}
                    {firstModel?.["max-context"] && (
                      <Badge variant="outline">ctx:{String(firstModel["max-context"])}</Badge>
                    )}
                    {firstModel?.gpu !== undefined && (
                      <Badge variant="outline">gpu:{String(firstModel.gpu)}</Badge>
                    )}
                    {profile.executable && (
                      <Badge variant="secondary" title={profile.executable}>
                        bin:{profile.executable.split(/[\\/]/).slice(-3, -1).join("/")}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Button
                      size="sm"
                      variant={isActive ? "secondary" : "default"}
                      className="flex-1"
                      onClick={() => {
                        applyProfile(profile);
                        setActiveSection("configurator");
                      }}
                    >
                      Cargar
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8"
                      title="Renombrar"
                      onClick={() => {
                        setRenamingId(profile.id);
                        setRenameText(profile.name);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8"
                      title="Duplicar"
                      onClick={() => void duplicateProfile(profile.id)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8"
                      title="Exportar .json"
                      onClick={() => void handleExport(profile)}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8 text-destructive hover:bg-destructive/15"
                      title="Eliminar"
                      onClick={() => void deleteProfile(profile.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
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
