import { AlertTriangle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * An empty, not-yet or failed state that says what will be here and, when possible, what to do.
 * `tone="error"` announces itself and names the problem; the children say how to recover.
 */
export function EmptyState({
  icon,
  title,
  children,
  action,
  tone = "neutral",
  className,
}: {
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  tone?: "neutral" | "error";
  className?: string;
}) {
  const Icon = icon ?? (tone === "error" ? AlertTriangle : undefined);
  return (
    <div role={tone === "error" ? "alert" : undefined} className={cn("flex max-w-md flex-col items-start gap-3 py-10", className)}>
      {Icon && (
        <Icon aria-hidden className={cn("size-5", tone === "error" ? "text-heat-hot-fg" : "text-muted-foreground")} strokeWidth={1.75} />
      )}
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      {children && <div className="text-sm leading-relaxed text-muted-foreground">{children}</div>}
      {action}
    </div>
  );
}
