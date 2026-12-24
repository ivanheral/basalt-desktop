import { FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PathFieldProps {
  id: string;
  label: React.ReactNode;
  value: string;
  placeholder?: string;
  browseTitle: string;
  onChange: (value: string) => void;
  onBrowse: () => void;
  extraAction?: React.ReactNode;
  hint?: React.ReactNode;
}

/** Campo reutilizable de ruta con selector nativo de archivo o carpeta. */
export function PathField({
  id,
  label,
  value,
  placeholder,
  browseTitle,
  onChange,
  onBrowse,
  extraAction,
  hint,
}: PathFieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap gap-1.5 sm:flex-nowrap">
        <Input
          id={id}
          className="min-w-0 flex-1 font-mono text-xs"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          title={browseTitle}
          aria-label={browseTitle}
          onClick={onBrowse}
        >
          <FolderOpen className="h-4 w-4" />
        </Button>
        {extraAction}
      </div>
      {hint}
    </div>
  );
}
