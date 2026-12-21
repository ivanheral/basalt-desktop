import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

interface FieldWrapperProps {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}

export function FieldWrapper({ id, label, hint, children }: FieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
      </div>
      {children}
      {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function TextField({
  id,
  label,
  hint,
  value,
  placeholder,
  mono = false,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: unknown;
  placeholder?: string;
  mono?: boolean;
  onChange: (val: string | undefined) => void;
}) {
  const str =
    value === undefined || value === null
      ? ""
      : Array.isArray(value)
        ? value.join(",")
        : String(value);
  return (
    <FieldWrapper id={id} label={label} hint={hint}>
      <Input
        id={id}
        value={str}
        placeholder={placeholder}
        className={mono ? "font-mono text-xs" : "text-xs"}
        onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
      />
    </FieldWrapper>
  );
}

export function NumberField({
  id,
  label,
  hint,
  value,
  placeholder,
  min,
  max,
  step,
  integer = true,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: unknown;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  onChange: (val: number | undefined) => void;
}) {
  const str = value === undefined || value === null ? "" : String(value);
  return (
    <FieldWrapper id={id} label={label} hint={hint}>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step ?? (integer ? 1 : "any")}
        value={str}
        placeholder={placeholder}
        className="font-mono text-xs"
        onChange={(e) => {
          const raw = e.target.value.trim();
          if (raw === "") return onChange(undefined);
          const parsed = integer ? parseInt(raw, 10) : parseFloat(raw);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
      />
    </FieldWrapper>
  );
}

export function SelectField({
  id,
  label,
  hint,
  value,
  options,
  placeholder = "(Por defecto)",
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: unknown;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  onChange: (val: string | undefined) => void;
}) {
  const str = value === undefined || value === null ? "" : String(value);
  return (
    <FieldWrapper id={id} label={label} hint={hint}>
      <Select
        id={id}
        value={str}
        className="text-xs"
        onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </Select>
    </FieldWrapper>
  );
}

export function SwitchField({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (val: boolean | undefined) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-md border border-border bg-muted/25 px-3 py-2.5">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="cursor-pointer">
          {label}
        </Label>
        {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={(next) => onChange(next ? true : undefined)}
      />
    </div>
  );
}

export function SectionTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div className="border-b border-border/70 pb-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-primary/90">
        {title}
      </h3>
      {description && <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>}
    </div>
  );
}
