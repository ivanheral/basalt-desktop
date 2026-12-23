import { useEffect, useState } from "react";
import { Button, type ButtonProps } from "./button";

interface ConfirmButtonProps extends Omit<ButtonProps, "onClick"> {
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  timeoutMs?: number;
}

/**
 * Botón destructivo de 2 pasos (inline, sin diálogos bloqueantes) con auto-cancelación.
 * Mantiene el mismo patrón seguro en Perfiles, Chat, Monitor, Gráfica y Configurador.
 */
export function ConfirmButton({
  confirmLabel,
  cancelLabel,
  onConfirm,
  timeoutMs = 4000,
  children,
  variant = "ghost",
  size = "sm",
  disabled,
  ...props
}: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), timeoutMs);
    return () => window.clearTimeout(timer);
  }, [armed, timeoutMs]);

  if (!armed) {
    return (
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={disabled}
        onClick={() => setArmed(true)}
        {...props}
      >
        {children}
      </Button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={disabled}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      {cancelLabel && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setArmed(false)}
        >
          {cancelLabel}
        </Button>
      )}
    </span>
  );
}
