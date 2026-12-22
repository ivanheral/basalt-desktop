import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      className={cn(
        "flex h-8.5 w-full rounded-md border border-input/90 bg-background px-2.5 py-1 text-xs text-foreground transition-colors placeholder:text-muted-foreground/55 focus-visible:border-foreground/35 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
      ref={ref}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
