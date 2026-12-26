import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ClassNameValue, twMerge } from "tailwind-merge";
import {
  collectNewsMessages,
  NEWS_ROTATION_MS,
} from "../game/game-stage-messages";
import { useFounderStore } from "../state/founder.store";
import { useGeneratorStore } from "../state/generators.store";
import {
  ManagerKeyValues,
  useInnovationStore,
} from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { useUpgradeStore } from "../state/upgrades.store";
import { useConsoleMotion } from "../ui/motion";

const ONE_LINE = "max-w-full truncate text-center text-xs tracking-tight text-fg-muted";
const TWO_LINES = "line-clamp-2 max-w-full text-center text-[0.625rem] leading-[1.15] tracking-tight text-fg-muted";

export const GameStageTicker = ({ className }: { className?: ClassNameValue }) => {
  const internAmount = useGeneratorStore(
    (s) => s.generators.find((g) => g.id === "intern")?.amount ?? 0
  );
  const vibeAmount = useGeneratorStore(
    (s) => s.generators.find((g) => g.id === "vibe_coder")?.amount ?? 0
  );
  const dev10xAmount = useGeneratorStore(
    (s) => s.generators.find((g) => g.id === "10x_dev")?.amount ?? 0
  );

  const hasPositiveMps = useGeneratorStore((s) => s.getMoneyPerSecond() > 0);
  const lowMps = useGeneratorStore((s) => s.getMoneyPerSecond() < 0.5);
  const lowMoney = useMoneyStore((s) => s.money.lt(50));

  const innovationBelowOne = useInnovationStore((s) => s.innovation.lt(1));
  const innovationEarly = useInnovationStore(
    (s) => s.innovation.gte(1) && s.innovation.lt(5)
  );

  const managersUnlocked = useInnovationStore((s) => s.unlocks.managers?.unlocked ?? false);
  const employeeMgmtUnlocked = useInnovationStore(
    (s) => s.unlocks.employeeManagement?.unlocked ?? false
  );
  const upgradeCount = useUpgradeStore((s) => s.unlockedUpgradeIds.length);
  const managerTierTotal = useInnovationStore((s) =>
    ManagerKeyValues.reduce(
      (sum, k) => sum + s.managers[k].tier.floor().toNumber(),
      0
    )
  );

  const onlyGenerator = useFounderStore((s) => s.onlyGenerator);

  const isBrokeNews =
    lowMoney && lowMps && internAmount + vibeAmount + dev10xAmount > 0;

  const messages = useMemo(
    () =>
      collectNewsMessages({
        internAmount,
        vibeAmount,
        dev10xAmount,
        onlyGenerator,
        hasPositiveMps,
        innovationBelowOne,
        innovationEarly,
        isBrokeNews,
        managersUnlocked,
        employeeMgmtUnlocked,
        managerTierTotal,
        upgradeCount,
      }),
    [
      internAmount,
      vibeAmount,
      dev10xAmount,
      onlyGenerator,
      hasPositiveMps,
      innovationBelowOne,
      innovationEarly,
      isBrokeNews,
      managersUnlocked,
      employeeMgmtUnlocked,
      managerTierTotal,
      upgradeCount,
    ]
  );

  const poolKey = useMemo(() => messages.join("\u241e"), [messages]);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [poolKey]);

  useEffect(() => {
    if (messagesRef.current.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((i) => {
        const len = messagesRef.current.length;
        if (len <= 1) return 0;
        return (i + 1) % len;
      });
    }, NEWS_ROTATION_MS);
    return () => window.clearInterval(id);
  }, [poolKey]);

  const current = messages[index] ?? "";
  // Calm, each line simply replaces the last. @see useConsoleMotion
  const calm = useConsoleMotion().calm;

  // TOO LONG FOR ITS LINE: two lines of smaller type, in the same height, so nothing under it moves.
  const line = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = line.current, bar = el?.parentElement;
    if (!el || !bar) return;
    const fit = () => {
      const was = el.className;
      el.className = ONE_LINE;
      const over = el.scrollWidth > el.clientWidth;
      el.className = was;
      setLong(over);
    };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(bar);
    return () => seen.disconnect();
  }, [current]);

  return (
    <div
      className={twMerge(
        "flex h-7 items-center justify-center overflow-hidden border-b border-line-quiet bg-surface-1/90 px-4",
        className
      )}
      title={current}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <p
        key={current}
        ref={line}
        className={twMerge(long ? TWO_LINES : ONE_LINE, !calm && "news-line-enter")}
      >
        {current}
      </p>
    </div>
  );
};
