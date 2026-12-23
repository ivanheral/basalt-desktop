import { Bot, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { DetectedAgent, ProfileRecord, SystemInspection } from "@/types/config";
import type { WizardFormState } from "./shared";

export function PreferencesStep({
  form,
  profiles,
  recommendedProfileId,
  agents,
  onChange,
}: {
  form: WizardFormState;
  profiles: ProfileRecord[];
  recommendedProfileId?: string;
  agents: DetectedAgent[];
  onChange: (patch: Partial<WizardFormState>) => void;
}) {
  const installedAgents = agents.filter((a) => a.installed);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Perfil inicial y preferencias
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Elige la configuración de partida, dirección de red y comportamiento en segundo plano.
        </p>
      </div>

      {profiles.length > 0 && (
        <div className="space-y-2">
          <Label>Perfil inicial</Label>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {profiles.map((profile) => {
              const selected = form.profileId === profile.id;
              const isRecommended = profile.id === recommendedProfileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => onChange({ profileId: profile.id })}
                  className={`cursor-pointer rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? "border-brand/80 bg-brand/10"
                      : "border-border/70 bg-background/50 hover:border-border"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-xs font-medium text-foreground">
                      {profile.name}
                    </span>
                    {isRecommended && (
                      <Badge variant="success" className="text-[10px]">
                        Sugerido
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                    {profile.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wiz-host">Host del servidor local</Label>
          <Input
            id="wiz-host"
            className="font-mono text-xs"
            value={form.host}
            onChange={(e) => onChange({ host: e.target.value })}
          />
          {form.host.trim() === "0.0.0.0" && (
            <p className="text-[11px] text-warning">
              Si expones 0.0.0.0 añade <code className="font-mono">--api-key</code> en Avanzado
              antes de lanzar.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wiz-port">Puerto HTTP</Label>
          <Input
            id="wiz-port"
            type="number"
            min={1}
            max={65535}
            className="font-mono text-xs tabular-nums"
            value={form.port}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              if (Number.isFinite(n) && n >= 1 && n <= 65535) onChange({ port: n });
            }}
          />
        </div>
      </div>

      <div className="divide-y divide-border/50 rounded-lg border border-border/70 bg-background/50">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs font-medium text-foreground">Minimizar a la bandeja del sistema</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Al cerrar la ventana, Basalt sigue ejecutándose en segundo plano.
            </p>
          </div>
          <Switch
            checked={form.minimizeToTray}
            onCheckedChange={(checked) => onChange({ minimizeToTray: checked })}
            aria-label="Minimizar a la bandeja del sistema"
          />
        </div>

        {form.profileId && (
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="flex items-center gap-2">
              <Star className="h-3.5 w-3.5 text-brand" />
              <div>
                <p className="text-xs font-medium text-foreground">Fijar perfil en ★ Favoritos</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Aparecerá en la barra superior para cambiar en 1 clic.
                </p>
              </div>
            </div>
            <Switch
              checked={form.markFavorite}
              onCheckedChange={(checked) => onChange({ markFavorite: checked })}
              aria-label="Fijar perfil en favoritos"
            />
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border/60 bg-background/50 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
          <Bot className="h-3.5 w-3.5 text-muted-foreground" />
          Agentes de programación detectados ({installedAgents.length})
        </div>
        {installedAgents.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {installedAgents.map((agent) => (
              <Badge key={agent.id} variant="secondary" className="text-[10px]">
                {agent.name}
              </Badge>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-muted-foreground">
            Podrás conectar Claude Code, OpenCode, Hermes, Codex, Aider y más desde la pestaña Agentes.
          </p>
        )}
      </div>
    </div>
  );
}

export function SummaryStep({
  form,
  inspection,
  profiles,
}: {
  form: WizardFormState;
  inspection: SystemInspection | null;
  profiles: ProfileRecord[];
}) {
  const activeProfile = profiles.find((p) => p.id === form.profileId);

  const sep =
    inspection?.os === "windows" || form.installRoot.includes("\\") ? "\\" : "/";

  const rows: Array<{ label: string; value: string; mono?: boolean }> = [
    {
      label: "Workspace base",
      value: form.installRoot || "(sin definir)",
      mono: true,
    },
    {
      label: "Carpeta de modelos",
      value:
        form.modelsDir ||
        (form.installRoot ? `${form.installRoot.replace(/[\\/]+$/, "")}${sep}models` : "(sin definir)"),
      mono: true,
    },
    {
      label: "Ejecutable Basalt",
      value: form.basaltExecutable || "Pendiente de seleccionar",
      mono: Boolean(form.basaltExecutable),
    },
    {
      label: "GPU detectada",
      value: inspection?.gpus[0]?.name ?? "No detectada",
    },
    {
      label: "Python / CUDA 13",
      value: inspection
        ? `${inspection.python.found ? `Python ${inspection.python.version}` : "Python pendiente"} · ${
            inspection.cuda.cublas13Ready
              ? "cuBLAS 13 OK"
              : inspection.hasNvidiaGpu
                ? "CUDA 13 pendiente"
                : "Sin GPU NVIDIA"
          }`
        : "Sin comprobar",
    },
    {
      label: "Perfil y endpoint",
      value: `${activeProfile?.name ?? "Por defecto"} · http://${form.host}:${form.port}`,
      mono: true,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Todo listo para empezar
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Revisa tu configuración inicial. Siempre podrás volver a abrir este asistente desde{" "}
          <span className="text-foreground">Entorno y Doctor → Asistente inicial</span>.
        </p>
      </div>

      <div className="divide-y divide-border/50 rounded-lg border border-border/70 bg-background/60">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
            <span className="text-muted-foreground">{row.label}</span>
            <span
              className={`max-w-[65%] truncate text-right font-medium text-foreground ${
                row.mono ? "font-mono text-[11px]" : ""
              }`}
              title={row.value}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-brand/25 bg-brand/10 px-4 py-3 text-[11px] leading-relaxed text-foreground/90">
        Si todavía no tienes un modelo <code className="font-mono">.basalt</code>, pulsa{" "}
        <strong>Guardar e ir a Modelos HF</strong> para descargarlo directamente desde Hugging Face
        con reanudación automática.
      </div>
    </div>
  );
}

