import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** An empty or not-yet state that says what will be here and, when possible, what to do. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex max-w-md flex-col items-start gap-3 py-10", className)}>
      {Icon && <Icon aria-hidden className="size-5 text-muted-foreground" strokeWidth={1.75} />}
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      {children && <div className="text-sm leading-relaxed text-muted-foreground">{children}</div>}
      {action}
    </div>
  );
}
