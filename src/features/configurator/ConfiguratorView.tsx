import { useState } from "react";
import { Code2, Columns2, SlidersHorizontal } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdvancedTab } from "./AdvancedTab";
import { CliPreviewBar } from "./CliPreviewBar";
import { HardwareTab } from "./HardwareTab";
import { JsonHighlightEditor } from "./JsonHighlightEditor";
import { ModelsTab } from "./ModelsTab";
import { SamplingTab } from "./SamplingTab";
import { ServerTab } from "./ServerTab";

type ViewMode = "form" | "split" | "json";

export function ConfiguratorView() {
  const [viewMode, setViewMode] = useState<ViewMode>("split");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            Configurador total (GUI ↔ JSON ↔ CLI)
          </h2>
          <p className="text-xs text-muted-foreground">
            Los cambios se sincronizan en tiempo real con validación Zod sobre `basalt_config.json` v2.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-border bg-muted/60 p-1">
          <button
            type="button"
            onClick={() => setViewMode("form")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium ${
              viewMode === "form"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Formulario
          </button>
          <button
            type="button"
            onClick={() => setViewMode("split")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium ${
              viewMode === "split"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            Dividida
          </button>
          <button
            type="button"
            onClick={() => setViewMode("json")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium ${
              viewMode === "json"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            JSON v2
          </button>
        </div>
      </div>

      <div
        className={`grid gap-4 ${viewMode === "split" ? "xl:grid-cols-12" : "grid-cols-1"}`}
      >
        {viewMode !== "json" && (
          <Card className={viewMode === "split" ? "xl:col-span-7" : ""}>
            <CardContent className="p-4">
              <Tabs defaultValue="models">
                <TabsList className="w-full flex-wrap justify-start h-auto">
                  <TabsTrigger value="models">Modelos</TabsTrigger>
                  <TabsTrigger value="hardware">Hardware y MoE</TabsTrigger>
                  <TabsTrigger value="server">Servidor y API</TabsTrigger>
                  <TabsTrigger value="sampling">Muestreo y Thinking</TabsTrigger>
                  <TabsTrigger value="advanced">Avanzado / Custom</TabsTrigger>
                </TabsList>

                <TabsContent value="models" className="pt-2">
                  <ModelsTab />
                </TabsContent>
                <TabsContent value="hardware" className="pt-2">
                  <HardwareTab />
                </TabsContent>
                <TabsContent value="server" className="pt-2">
                  <ServerTab />
                </TabsContent>
                <TabsContent value="sampling" className="pt-2">
                  <SamplingTab />
                </TabsContent>
                <TabsContent value="advanced" className="pt-2">
                  <AdvancedTab />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        )}

        {viewMode !== "form" && (
          <Card className={viewMode === "split" ? "xl:col-span-5" : ""}>
            <CardContent className="p-4">
              <JsonHighlightEditor />
            </CardContent>
          </Card>
        )}
      </div>

      <CliPreviewBar />
    </div>
  );
}
