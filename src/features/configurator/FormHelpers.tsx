import { useEffect, useState, type ReactNode } from "react";
import { Info } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/useI18n";
import { PARAM_TOOLTIPS } from "./paramTooltips";

/** Icono informativo con tooltip ligero al pasar el ratón o enfocar con teclado. */
export function InfoTooltip({ text, label }: { text?: string; label: string }) {
  const { t } = useI18n();
  if (!text) return null;
  return (
    <span className="group/tip relative inline-flex shrink-0 items-center align-middle">
      <button
        type="button"
        tabIndex={0}
        aria-label={`${t.extra.helpAriaPrefix}: ${label}`}
        className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full text-muted-foreground/75 transition-colors hover:text-brand-light focus-visible:text-brand-light focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Info className="h-3 w-3" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-0 z-40 mb-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-popover px-3 py-2 text-[11px] font-normal leading-snug text-foreground opacity-0 shadow-xl transition-opacity duration-150 group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

interface FieldWrapperProps {
  id: string;
  label: string;
  keyName?: string;
  hint?: string;
  tooltip?: string;
  children: ReactNode;
}

export function FieldWrapper({
  id,
  label,
  keyName,
  hint,
  tooltip,
  children,
}: FieldWrapperProps) {
  const tipText = tooltip ?? (keyName ? PARAM_TOOLTIPS[keyName] : undefined) ?? hint;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <Label htmlFor={id} className="truncate">
            {label}
          </Label>
          <InfoTooltip text={tipText} label={label} />
        </div>
        {keyName && (
          <span className="shrink-0 truncate font-mono text-[10px] text-muted-foreground">
            {keyName}
          </span>
        )}
      </div>
      {children}
      {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function TextField({
  id,
  label,
  keyName,
  hint,
  tooltip,
  value,
  placeholder,
  mono = false,
  onChange,
}: {
  id: string;
  label: string;
  keyName?: string;
  hint?: string;
  tooltip?: string;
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
    <FieldWrapper id={id} label={label} keyName={keyName} hint={hint} tooltip={tooltip}>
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
  keyName,
  hint,
  tooltip,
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
  keyName?: string;
  hint?: string;
  tooltip?: string;
  value: unknown;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  onChange: (val: number | undefined) => void;
}) {
  const externalStr = value === undefined || value === null ? "" : String(value);
  const [draft, setDraft] = useState(externalStr);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(externalStr);
  }, [externalStr, focused]);

  return (
    <FieldWrapper id={id} label={label} keyName={keyName} hint={hint} tooltip={tooltip}>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step ?? (integer ? 1 : "any")}
        value={focused ? draft : externalStr}
        placeholder={placeholder}
        className="font-mono text-xs tabular-nums"
        onFocus={() => {
          setDraft(externalStr);
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
          setDraft(externalStr);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const trimmed = raw.trim();
          if (trimmed === "") return onChange(undefined);
          const parsed = Number(trimmed);
          if (!Number.isFinite(parsed)) return;
          if (integer && !Number.isInteger(parsed)) return;
          onChange(parsed);
        }}
      />
    </FieldWrapper>
  );
}

export function SelectField({
  id,
  label,
  keyName,
  hint,
  tooltip,
  value,
  options,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  keyName?: string;
  hint?: string;
  tooltip?: string;
  value: unknown;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  onChange: (val: string | undefined) => void;
}) {
  const { t } = useI18n();
  const str = value === undefined || value === null ? "" : String(value);
  return (
    <FieldWrapper id={id} label={label} keyName={keyName} hint={hint} tooltip={tooltip}>
      <Select
        id={id}
        value={str}
        className="text-xs"
        onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
      >
        <option value="">{placeholder ?? t.extra.selectDefault}</option>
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
  keyName,
  hint,
  tooltip,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  keyName?: string;
  hint?: string;
  tooltip?: string;
  checked: boolean;
  onChange: (val: boolean | undefined) => void;
}) {
  const tipText = tooltip ?? (keyName ? PARAM_TOOLTIPS[keyName] : undefined) ?? hint;
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-secondary/40">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Label htmlFor={id} className="cursor-pointer">
            {label}
          </Label>
          <InfoTooltip text={tipText} label={label} />
          {keyName && (
            <span className="font-mono text-[10px] text-muted-foreground">
              {keyName}
            </span>
          )}
        </div>
        {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      <Switch
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(next) => onChange(next ? true : undefined)}
      />
    </div>
  );
}

export function SectionTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div className="border-b border-border/50 pb-2">
      <h3 className="text-xs font-medium text-foreground">{title}</h3>
      {description && (
        <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>
      )}
    </div>
  );
}
