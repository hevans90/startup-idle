/**
 * THE AI TAB'S ROWS: a figure a line — what it is on the left, its value on
 * the right — and what it means in a popover on its name, never in a sentence
 * under it. @see InfoPop, AiTab
 */
import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { InfoPop } from "../ui/InfoPop";

/** A name that explains itself on hover: dotted under, as a term is. */
export const TERM = "underline decoration-fg-faint decoration-dotted underline-offset-2";

export function Row({ label, value, help, labelClass, valueClass }: {
  label: ReactNode;
  value?: ReactNode;
  /** What it means: the popover's body. */
  help?: ReactNode;
  labelClass?: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      {help
        ? <InfoPop title={label} trigger={<span className={twMerge(TERM, labelClass ?? "text-fg-muted")}>{label}</span>}>{help}</InfoPop>
        : <span className={labelClass ?? "text-fg-muted"}>{label}</span>}
      {value != null && <span className={twMerge("min-w-0 truncate text-right tabular-nums", valueClass)}>{value}</span>}
    </div>
  );
}

/** Rows, hairlines between them. */
export const Rows = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={twMerge("flex flex-col divide-y divide-line-quiet", className)}>{children}</div>
);

/** Rows that open, one under another: the first without the line over it, which the panel's header already is. */
export const Folds = ({ children }: { children: ReactNode }) => (
  <div className="-my-1 flex flex-col [&>div:first-child]:border-t-0">{children}</div>
);
