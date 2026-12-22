import * as React from "react";
import { cn } from "@/lib/utils";

const Select = React.forwardRef<
  HTMLSelectElement,
  React.ComponentProps<"select">
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-8.5 w-full rounded-md border border-input/90 bg-background px-2.5 py-1 text-xs text-foreground transition-colors focus-visible:border-foreground/35 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45",
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export { Select };
