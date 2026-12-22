import * as React from "react";
import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      "flex min-h-[76px] w-full rounded-md border border-input/90 bg-background px-3 py-2 text-xs text-foreground transition-colors placeholder:text-muted-foreground/55 focus-visible:border-foreground/35 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45",
      className,
    )}
    ref={ref}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export { Textarea };
