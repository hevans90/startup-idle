import { ClassNameValue, twMerge } from "tailwind-merge";
import { useTicking } from "../hooks/use-ticking";
import { playedMs } from "../state/session.store";
import { formatDuration } from "../utils/time-utils";

/** HOW LONG THE COMPANY HAS BEEN PLAYED, live: the clock a sponsor goes by. @see playedMs */
export const CompanyTimer = ({ className }: { className?: ClassNameValue }) => {
  useTicking(1000);

  return (
    <div
      className={twMerge(
        "flex flex-col leading-tight text-fg-muted",
        className,
      )}
      title="Time played since this company was founded. Pauses and time away are not counted."
    >
      <span className="text-[0.625rem] uppercase tracking-wide opacity-70">
        Played
      </span>
      <span className="responsive-text-xs tabular-nums">
        {formatDuration(playedMs())}
      </span>
    </div>
  );
};
