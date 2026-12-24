/**
 * THE CONSOLE'S CONTROLS: buttons, a switch, a choice of a few, a slider —
 * each in the tokens' colours, keyboard-complete, a focus ring in the
 * console's colour. A primary button is a choice, so it wears the corners
 * frame.
 */
import { forwardRef, type ButtonHTMLAttributes, type ForwardedRef, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { sfx } from "../../audio/sound";
import { useConfirm } from "./confirm";
import { toneVar, type Tone } from "./frame";

/** The focus ring every control shows from the keyboard. */
export const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-console focus-visible:ring-offset-1 focus-visible:ring-offset-surface-0";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
const VARIANT: Record<ButtonVariant, string> = {
  // The one thing to do here: filled with its tone, lined in it. @see toneVar
  primary: "border border-tone bg-tone-soft text-fg hover:bg-tone-fill",
  secondary: "border border-line bg-surface-2 text-fg hover:border-line-strong",
  quiet: "text-fg-muted hover:bg-surface-2 hover:text-fg",
  danger: "border border-bad-line text-bad hover:bg-bad-soft",
};
const SIZE = { sm: "px-2 py-0.5 text-xs", md: "px-3 py-1.5 text-sm" };

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "prefix"> & {
  variant?: ButtonVariant;
  size?: keyof typeof SIZE;
  /** The primary's frame tone. */
  tone?: Tone;
  loading?: boolean;
  /**
   * Asks for a second press before it acts: the first arms it ("Press again"),
   * the second confirms, with the confirm tone. For what costs, or cannot be
   * taken back.
   */
  confirm?: boolean | string;
  children?: ReactNode;
};

export const Button = forwardRef(function Button(
  { variant = "secondary", size = "md", tone = "console", loading, confirm, className, children, onClick, disabled, onBlur, onKeyDown, ...rest }: ButtonProps,
  ref: ForwardedRef<HTMLButtonElement>,
) {
  const { armed, disarm, press, keyDown } = useConfirm(!!confirm);
  const body = (
    <span className="relative flex items-center justify-center gap-1.5">
      {armed ? (typeof confirm === "string" ? confirm : "Press again") : children}
      {loading && <span aria-hidden className="h-3 w-3 animate-spin rounded-full border-2 border-line border-t-console" />}
    </span>
  );
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onBlur={(e) => { disarm(); onBlur?.(e); }}
      onKeyDown={(e) => { keyDown(e); onKeyDown?.(e); }}
      onClick={(e) => {
        if (press(e) !== "acts") return;
        if (confirm) sfx("confirm");
        onClick?.(e);
      }}
      className={twMerge(
        "cursor-pointer select-none font-space-mono transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        FOCUS, SIZE[size], VARIANT[variant], armed && "border-warn text-warn", className,
      )}
      style={{ ...toneVar(tone), ...rest.style }}
    >
      {body}
    </button>
  );
});

/** A button that is only an icon: its label for the screen reader and the tooltip. */
export function IconButton({ label, children, className, ...rest }: Omit<ButtonProps, "children" | "variant"> & { label: string; children: ReactNode }) {
  return (
    <Button variant="quiet" size="sm" aria-label={label} title={label} className={twMerge("px-1.5", className)} {...rest}>{children}</Button>
  );
}

/** A switch: on or off. */
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={twMerge("relative inline-flex h-4 w-8 shrink-0 cursor-pointer items-center border transition-colors disabled:opacity-50", FOCUS,
        on ? "border-console bg-accent-soft" : "border-line bg-surface-2")}>
      {/* (By its own width, so that it slides when it is pressed and not when the scale changes.) */}
      <span className={twMerge("absolute h-2.5 w-2.5 transition-transform", on ? "translate-x-[160%] bg-console" : "translate-x-[20%] bg-fg-faint")} />
    </button>
  );
}

/** One of a few: a row of choices, the chosen one lit. Arrow keys move between them. */
export function Segmented<T extends string>({ value, options, onChange, label, size = "sm", disabled }: {
  disabled?: boolean;
  value: T;
  options: readonly { value: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  label: string;
  size?: keyof typeof SIZE;
}) {
  // The focus goes with the choice: the ring is on the one now chosen.
  const move = (dir: number, group: HTMLElement) => {
    const i = options.findIndex((o) => o.value === value);
    const j = (i + dir + options.length) % options.length;
    onChange(options[j].value);
    group.querySelectorAll<HTMLElement>("[role=radio]")[j]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={twMerge("inline-flex border border-line", disabled && "opacity-50")}
      onKeyDown={(e) => { if (disabled) return; if (e.key === "ArrowRight") { e.preventDefault(); move(1, e.currentTarget); } else if (e.key === "ArrowLeft") { e.preventDefault(); move(-1, e.currentTarget); } }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} title={o.title} tabIndex={on ? 0 : -1} disabled={disabled} onClick={() => onChange(o.value)}
            className={twMerge("cursor-pointer transition-colors disabled:pointer-events-none", FOCUS, SIZE[size],
              on ? "bg-surface-3 text-console" : "text-fg-muted hover:bg-surface-2 hover:text-fg")}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** The keys that move a slider. */
const SLIDER_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/** A slider, in the console's colour or its tone's. */
export function Slider({ value, onChange, min = 0, max = 1, step = 0.05, label, disabled, onCommit, tone = "console", id, className }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; label: string; disabled?: boolean;
  /** When the pointer lets go, or a key that moves it does: to hear what it set. */
  onCommit?: () => void;
  tone?: Tone; id?: string; className?: string;
}) {
  return (
    <input id={id} type="range" min={min} max={max} step={step} value={value} aria-label={label} disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onCommit}
      onKeyUp={onCommit && ((e) => { if (SLIDER_KEYS.has(e.key)) onCommit(); })} style={toneVar(tone)}
      className={twMerge("h-1 w-24 cursor-pointer accent-[var(--tone)] disabled:cursor-not-allowed disabled:opacity-40", FOCUS, className)} />
  );
}

/**
 * A CHOICE AS A TILE: something to pick or buy — a founder, a term sheet, an
 * upgrade. A hairline at rest; `lit`, it can be had now, and is lined in the
 * console's colour; `selected`, it is the one chosen, filled with a tint of it
 * and marked down its left edge.
 */
export const Tile = forwardRef(function Tile(
  { lit, selected, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { lit?: boolean; selected?: boolean },
  ref: ForwardedRef<HTMLButtonElement>,
) {
  return (
    <button ref={ref} type="button" {...rest}
      className={twMerge(
        "relative cursor-pointer border border-line-quiet bg-surface-1 text-left text-fg transition-colors hover:border-line-strong hover:bg-surface-2",
        "disabled:cursor-not-allowed disabled:text-fg-muted disabled:hover:border-line-quiet disabled:hover:bg-surface-1",
        // (One that still opens its card, but does nothing: `aria-disabled` keeps the hover and the focus.)
        "aria-disabled:cursor-help aria-disabled:text-fg-muted aria-disabled:hover:border-line-quiet aria-disabled:hover:bg-surface-1",
        FOCUS,
        lit && "border-console-line",
        selected && "border-console bg-console-soft shadow-[inset_3px_0_0_var(--ui-console)] hover:bg-console-fill",
        className,
      )}>
      {children}
    </button>
  );
});
