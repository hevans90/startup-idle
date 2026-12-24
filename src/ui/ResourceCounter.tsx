import { ReactNode } from "react";
import { ClassNameValue, twMerge } from "tailwind-merge";

import type { Role } from "./theme/tokens";
import { FOCUS, POPOVER_BARE } from "./console";
import { Popover, PopoverContent, PopoverTrigger } from "./Popover";

/**
 * A resource in the HUD: what it is in small capitals, its value in the
 * console's display face and its resource's colour, its rate beside it — a
 * cell between hairlines, at a steady width so a changing digit count does not
 * shift the bar. Optionally a button (to its tab) and a hover popover (its
 * breakdown). @see Toolbar
 */
export const ResourceCounter = ({
  label,
  value,
  rate,
  role,
  onClick,
  popover,
  title,
  className,
}: {
  /** What it is: "Money". */
  label?: string;
  value: ReactNode;
  /** Per-second, beside the value. */
  rate?: ReactNode;
  /** Its resource: the colour it is shown in. */
  role?: Role;
  /** If set, the cell is a button. */
  onClick?: () => void;
  /** If set, hovering the cell opens a popover with this content. */
  popover?: ReactNode;
  title?: string;
  className?: ClassNameValue;
}) => {
  const cls = twMerge(
    "flex h-full min-w-[8.5rem] flex-col justify-center gap-0.5 px-3 text-left leading-none",
    onClick && twMerge("cursor-pointer hover:bg-surface-2", FOCUS),
    !onClick && popover && "cursor-help hover:bg-surface-2",
    className,
  );

  const body = (
    <>
      {label && <span className="text-[0.625rem] uppercase tracking-[0.18em] text-fg-faint">{label}</span>}
      {/* (On a short bar the rate goes under the value, never away.) */}
      <span className="flex items-baseline gap-2 whitespace-nowrap @max-5xl:flex-col @max-5xl:items-start @max-5xl:gap-[0.1875rem]">
        <span className="font-display text-base/none tabular-nums" style={role ? { color: `var(--ui-${role})` } : undefined}>{value}</span>
        {rate != null && (
          <span className="text-[0.6875rem] tabular-nums text-fg-muted">{rate}</span>
        )}
      </span>
    </>
  );

  const cell = onClick ? (
    <button type="button" onClick={onClick} title={title} className={cls} data-hint={role ? `counter-${role}` : undefined}>
      {body}
    </button>
  ) : (
    <div title={title} className={cls} tabIndex={popover ? 0 : undefined} data-hint={role ? `counter-${role}` : undefined}>
      {body}
    </div>
  );

  if (!popover) return cell;

  return (
    // (On a tap too, where a tap does nothing else.)
    <Popover openOnHover={true} openOnClick={!onClick} persistOnHoverContent={true} placement="bottom">
      <PopoverTrigger asChild>{cell}</PopoverTrigger>
      <PopoverContent className={POPOVER_BARE}>{popover}</PopoverContent>
    </Popover>
  );
};
