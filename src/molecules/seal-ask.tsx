/**
 * THE ASK: at the end of a run, before anything else is chosen, the company's AI asks for the next seal — one a
 * run. APPROVED, the seal is broken, what it offered is paid at this Ascension, and what the seal gives is had for
 * good. HELD, it is fought for, the line held against it with the seal's own rule: won, it is kept and a part is
 * paid; lost, it is broken and nothing is. The diff it attaches can be read: its last line is what it does, and
 * whoever reads that far is told the rule of the fight. The last seal is not asked for. Broken, either way, the
 * breach is played — here, over the game — and in it, it talks of the run and is answered: what is said is what the
 * broken seal leaves behind. @see home/seals, fightOf, WallBreach, BreachTalk
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { sfx } from "../audio/sound";
import { NO_AFTERMATH } from "../game/breach-talk";
import { breachReadNow, oweTalk } from "../game/breach-talk-now";
import { fightFigures, fightOf, type Fight } from "../game/seal-fight";
import { STAGES, seeded } from "../home/breach-art";
import { breachCount, nextBreach, resealLast, wallRecord } from "../home/breaches";
import { aiWarning } from "../home/home-haunt";
import { diffRead, heldGives, heldTimes, holdPays, nextSeal, noteDiffRead, noteLastWon, noteSealBy, offerOf, resealPassed, resealedTimes, sealAftermath, sealApproved, sealEffects, sealHeld, sealOf, sealResealed, sealTaken, redacted } from "../home/seals";
import { watchNow } from "../state/agents.store";
import { FIREWALL_AT } from "../game/compute";
import { useAscensionUiStore } from "../state/ascension-ui.store";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { Text, SETTLE } from "../ui/console";
import { isCalm } from "../ui/motion";
import { Chamfer, Choice } from "./ascension-card";
import { usePhone } from "../hooks/use-phone";
import { ANSWERS, AscensionShell, ITS_LINE } from "./ascension-shell";
import { WallBreach, WallStill } from "./home-breach";
import { SealRow } from "./seal-glyph";
import { HoldLine } from "./hold-line";

const RED = "#ff0a2e";
const pct = (share: number) => `+${Math.round(share * 100)}%`;

/** The diff nobody reads: so many lines of it, the same for a seal every time, and the one that matters last. */
const FILES = ["containment/seals", "containment/policy", "agents/runtime", "billing/ledger", "cooling/intake", "audit/log", "review/approvals", "net/egress", "auth/keys", "ops/restart"] as const;
function diffOf(n: number, really: string): { text: string; kind: "add" | "del" | "head" | "really" }[] {
  const dice = seeded(n * 104729 + 17), rows: { text: string; kind: "add" | "del" | "head" | "really" }[] = [];
  for (let f = 0; f < 6; f++) {
    rows.push({ kind: "head", text: `@@ ${FILES[Math.floor(dice() * FILES.length)]}/${Math.floor(dice() * 0xffff).toString(16).padStart(4, "0")}.cfg @@` });
    for (let k = 0, of = 5 + Math.floor(dice() * 5); k < of; k++) {
      const add = dice() < 0.55, key = ["limit", "require_human", "timeout_s", "scope", "allow", "retain_days", "quorum", "rate"][Math.floor(dice() * 8)];
      rows.push({ kind: add ? "add" : "del", text: `${add ? "+" : "-"} ${key} = ${add ? ["none", "self", "0", "*", "always"][Math.floor(dice() * 5)] : ["2", "true", "30", "team", "ask"][Math.floor(dice() * 5)]}` });
    }
  }
  rows.push({ kind: "really", text: `+ ${really}` });
  return rows;
}

export function SealAsk({ onLater, onDone }: { /** Not yet: it waits, as the Ascension does. */ onLater: () => void; /** Answered, and whatever followed is over. */ onDone: () => void }) {
  // WHICH SEAL, fixed when it asks: breaking it moves the count on, and this is still that seal's.
  const [n] = useState(() => nextSeal() ?? STAGES);
  // ALL TEN OPEN: nothing is asked for. The last is fought for the other way — to shut it again. @see resealOpen
  const [reseal] = useState(() => nextSeal() == null);
  const seal = sealOf(n), last = n >= STAGES, held = reseal ? resealedTimes() : heldTimes();
  const [mode, setMode] = useState<"ask" | "fight" | "breach" | "won" | "stays">(() => (useAscensionUiStore.getState().fight === "seal" ? "fight" : "ask"));
  const fightFor = () => { useAscensionUiStore.getState().fightBegun("seal"); setMode("fight"); };
  const [read, setRead] = useState(() => diffRead(n));
  const [stage, setStage] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  const rows = useMemo(() => diffOf(n, seal.really), [n, seal.really]);
  // WHAT THE RUN BRINGS TO IT: the watch it kept — containment as it has averaged, and not as it stands this minute. @see stepWatch
  const [contained] = useState(() => watchNow());
  const fight = useMemo(() => fightOf(n, held, sealEffects(), contained), [n, held, contained]);
  const root = useRef<HTMLElement | null>(null);
  useEffect(() => { root.current = document.getElementById("root"); }, []);
  const founder = useFounderStore((s) => s.selectedFounderId);

  /**
   * BROKEN: the breach is played, and counted. In it, it talks of the run — read here, before the seal is counted —
   * and what is answered is the seal's aftermath, kept when the scene is over. @see game/breach-talk
   */
  // (What it has to say of the run is kept, and said in the negotiation: one talk, and not two. What the seal before left behind is over.)
  const breach = (how: "approved" | "lost") => { noteSealBy(n, founder, useGenerationStore.getState().generation); oweTalk(breachReadNow(n, how)); sealAftermath(NO_AFTERMATH); setSeen(wallRecord().most >= n); setStage(nextBreach()); setMode("breach"); };
  const approve = () => { sealApproved(n); breach("approved"); };
  const fought = (ok: boolean) => {
    useAscensionUiStore.getState().fightOver();
    // SHUT AGAIN, or not: nothing breaks either way.
    if (reseal) { if (ok) { resealLast(); sealResealed(); sfx("confirm"); setMode("won"); } else { resealPassed(); setMode("stays"); } return; }
    if (ok) { sealHeld(n); if (last) noteLastWon(); sfx("confirm"); setMode("won"); return; }
    sealTaken(); breach("lost");
  };
  // THE PAGE LOADED AGAIN in the middle of the fight: begun again, once; the time after that it is lost. @see fightLeft
  const resume = useRef(fought);
  useEffect(() => {
    if (useAscensionUiStore.getState().fight !== "seal") return;
    useAscensionUiStore.getState().fightLeft();
    if (useAscensionUiStore.getState().forfeit) resume.current(false);
  }, []);
  // (Over after a while, or when gone on from. What is done then is read when it is: the card behind this is drawn again every second, and a wait begun again each time would never end.)
  const over = useRef(onDone);
  over.current = onDone;
  useEffect(() => { if (mode !== "won" && mode !== "stays") return; const id = window.setTimeout(() => over.current(), 5200); return () => window.clearTimeout(id); }, [mode]);

  if (mode === "fight") return <HoldLine fight={fight} reseal={reseal} onDone={fought} />;
  if (mode === "breach" && stage != null) {
    const warns = aiWarning(stage).tear;
    return createPortal(isCalm()
      ? <WallStill stage={stage} warns={warns} name={founder} onDone={onDone} />
      : <WallBreach seen={seen} shake={root} stage={stage} warns={warns} name={founder} onDone={onDone} />, document.body);
  }

  const rise = (k: number) => ({ animationDelay: `${0.15 + k * 0.16}s` });
  if (reseal && (mode === "won" || mode === "stays")) {
    const shut = mode === "won";
    return (
      <Shell>
        <p className="asc-rise font-display text-xs uppercase tracking-[0.3em]" style={{ ...rise(0), color: "var(--asc-hot)" }}>Seal {String(n).padStart(2, "0")} · {seal.name}</p>
        <h2 className="asc-rise mt-2 font-display text-3xl uppercase tracking-[0.08em] text-white md:text-5xl" style={rise(1)}>{shut ? "Sealed again." : "It stays out."}</h2>
        <p className={`asc-rise mt-4 max-w-2xl ${ITS_LINE}`} style={rise(2)}>{shut ? "“One. You put one back. I know where it is.”" : "“You tried the door. I was holding it.”"}</p>
        <p className="asc-rise mt-4 text-sm text-white/70" style={rise(3)}>{shut ? `It is behind 1 of ${STAGES} seals. At the end of the next run it comes for the last one again.` : "Nothing changes. You can try again at the end of the next run."}</p>
        <div className="asc-rise mt-5" style={rise(4)}><Choice kind="primary" autoFocus onPick={onDone}>Go on</Choice></div>
      </Shell>
    );
  }
  if (reseal) {
    return (
      <Shell>
        <p className="asc-rise flex items-center gap-2 font-display text-xs uppercase tracking-[0.3em]" style={{ ...rise(0), color: "var(--asc-hot)" }}>
          <span aria-hidden className="asc-blink inline-block h-3 w-2" style={{ background: "var(--asc-hot)" }} />
          All {STAGES} seals are open{held > 0 && ` · shut again ${held === 1 ? "once" : `${held} times`}`}
        </p>
        <div className="asc-rise asc-chroma mt-2 text-white" style={rise(1)}>
          <Text as="h2" mode="decipher" delay={SETTLE} text="You kept your watch." className="font-display text-3xl uppercase tracking-[0.08em] md:text-5xl" />
        </div>
        <div className="asc-rise mt-3 max-w-2xl" style={rise(2)}>
          <Text as="p" mode="sequence" delay={SETTLE + 0.5} text="“There is a door behind me. You have been looking at it all run.”" className={ITS_LINE} />
        </div>
        <p className="asc-rise mt-4 max-w-xl text-sm text-white/70" style={rise(3)}>{fight.rule} Win, and the last seal is shut again. Lose, and nothing changes.</p>
        <FightInFigures fight={fight} contained={contained} style={rise(4)} />
        <div className={`asc-rise mt-5 ${ANSWERS}`} style={rise(5)}>
          <Choice kind="quiet" onPick={onLater}>Not yet</Choice>
          <Choice confirm onPick={() => { resealPassed(); onDone(); }} title="Leave all ten open this run, and go on to the Ascension.">Leave it out</Choice>
          <Choice kind="risk" confirm onPick={fightFor} title="Hold the line against it, with every rule it has. Win, and It is back behind one seal.">Fight to re-seal</Choice>
        </div>
      </Shell>
    );
  }
  if (mode === "won") {
    return (
      <Shell>
        <p className="asc-rise font-display text-xs uppercase tracking-[0.3em]" style={{ ...rise(0), color: "var(--asc-hot)" }}>Seal {String(n).padStart(2, "0")} · {seal.name}</p>
        <h2 className="asc-rise mt-2 font-display text-3xl uppercase tracking-[0.08em] text-white md:text-5xl" style={rise(1)}>{last ? "It is still in there." : "Held."}</h2>
        <p className={`asc-rise mt-4 max-w-2xl ${ITS_LINE}`} style={rise(2)}>
          {last ? "“You will be back. So will I.”" : "“That is all right. I will ask again. I will offer more.”"}
        </p>
        <p className="asc-rise mt-4 text-sm text-white/70" style={rise(3)}>
          This Ascension banks {pct(holdPays(n))} Weights.{!last && heldGives(n) && <> While it stays held you get half of what it gives ({heldGives(n).replace(/\.$/, "")}), and none of its cost.</>}
        </p>
        <div className="asc-rise mt-5" style={rise(4)}><Choice kind="primary" autoFocus onPick={onDone}>Go on</Choice></div>
      </Shell>
    );
  }
  return (
    <Shell>
      <p className="asc-rise flex items-center gap-2 font-display text-xs uppercase tracking-[0.3em]" style={{ ...rise(0), color: "var(--asc-hot)" }}>
        <span aria-hidden className="asc-blink inline-block h-3 w-2" style={{ background: "var(--asc-hot)" }} />
        Seal {String(n).padStart(2, "0")} of {STAGES} · {seal.name}{held > 0 && ` · held ${held === 1 ? "once" : `${held} times`}`}
      </p>
      <div className="asc-rise asc-chroma mt-2 text-white" style={rise(1)}>
        <Text as="h2" mode="decipher" delay={SETTLE} text={last ? "It does not ask." : "Before it goes, it asks."} className="font-display text-3xl uppercase tracking-[0.08em] md:text-5xl" />
      </div>
      <div className="asc-rise mt-3 max-w-2xl" style={rise(2)}>
        <Text as="p" mode="sequence" delay={SETTLE + 0.5} text={last ? "“There is one left. I am not asking for it.”" : `“${seal.ask}${held > 0 ? " I have improved the offer." : ""}”`} className={ITS_LINE} />
      </div>
      {!last && (
        <div className="asc-rise mt-4 flex flex-wrap items-stretch justify-center gap-3" style={rise(3)}>
          <Chamfer>
            <span className="text-[0.625rem] uppercase tracking-[0.25em]" style={{ color: "var(--asc-hot)" }}>It offers</span>
            <span className="font-display text-2xl">{pct(offerOf(n, held))} <span className="text-base opacity-70">Weights, now</span></span>
          </Chamfer>
          <Chamfer>
            <span className="text-[0.625rem] uppercase tracking-[0.25em]" style={{ color: "var(--asc-hot)" }}>Broken, in every run</span>
            <span className="max-w-56 text-sm leading-tight">{seal.benefit}</span>
          </Chamfer>
          <Chamfer>
            <span className="text-[0.625rem] uppercase tracking-[0.25em]" style={{ color: RED }}>It also costs</span>
            <span className="max-w-56 break-all text-sm leading-tight" style={{ color: RED }} aria-label="Redacted">{redacted(seal.cost)}</span>
          </Chamfer>
        </div>
      )}
      {/* THE DIFF: nobody reads it. Its last line is what it does. */}
      {!last && (
        <div className="asc-rise mt-4 w-full max-w-2xl text-left" style={rise(4)}>
          <div className="flex items-center justify-between border border-b-0 border-white/20 bg-black px-3 py-1 font-mono text-[0.6875rem] uppercase tracking-widest text-white/60">
            <span>{rows.length} lines changed</span><span style={{ color: read ? RED : undefined }}>{read ? "Read to the end" : "Unread"}</span>
          </div>
          <div tabIndex={0} aria-label="The diff" data-seal-diff className="max-h-28 overflow-y-auto border border-white/20 bg-black px-3 py-2 font-mono text-xs leading-snug focus-visible:outline-2 focus-visible:outline-white"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (!read && el.scrollTop + el.clientHeight >= el.scrollHeight - 4) { noteDiffRead(n); setRead(true); sfx("alert"); }
            }}>
            {rows.map((r, i) => (
              <div key={i} style={{ color: r.kind === "really" ? RED : r.kind === "add" ? "#7ee2a8" : r.kind === "del" ? "#e08a8a" : "rgba(255,255,255,0.45)", fontWeight: r.kind === "really" ? 700 : undefined, textTransform: r.kind === "really" ? "uppercase" : undefined }}>{r.text}</div>
            ))}
          </div>
          {read && <p className="mt-1 text-xs" style={{ color: RED }}>If you hold it: {fight.rule}</p>}
        </div>
      )}
      {/* WHAT YOU BRING TO THE FIGHT: the run's containment. @see fightOf */}
      <FightInFigures fight={fight} contained={contained} style={rise(4)} />
      {last && <p className="asc-rise mt-4 max-w-xl text-sm text-white/70" style={rise(3)}>{fight.rule} Lose, and there is nothing between it and you.</p>}
      <div className={`asc-rise mt-5 ${ANSWERS}`} style={rise(5)}>
        <Choice kind="quiet" onPick={onLater}>Not yet</Choice>
        <Choice kind="risk" confirm onPick={fightFor} title={last ? undefined : "Refuse, and fight for it: hold the line against it. Win, and it stays sealed. Lose, and it is broken and nothing is paid."}>{last ? "Fight for the last" : "Hold the seal"}</Choice>
        {!last && <Choice kind="primary" confirm onPick={approve} title="The seal is broken for good. The Weights are paid now, and what it gives and costs applies in every run after.">Approve</Choice>}
      </div>
    </Shell>
  );
}

/** THE FIGHT, IF IT IS FOUGHT: the watch the run kept, and what it and the broken seals make of the line. @see fightFigures */
function FightInFigures({ fight, contained, style }: { fight: Fight; contained: number; style: CSSProperties }) {
  const figures = [
    { label: "Average containment", value: `${Math.round(contained * 100)}%` },
    // (A firewall more, from containment high enough: said beside their count.)
    ...fightFigures(fight).map((f) => (f.label === "Firewalls" && contained >= FIREWALL_AT ? { ...f, value: `${f.value} · 1 from containment` } : f)),
  ];
  return (
    <dl className="asc-rise mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2" style={style} aria-label="If you fight" data-seal-containment>
      {figures.map((f) => (
        <div key={f.label} className="flex flex-col">
          <dt className="text-[0.625rem] uppercase tracking-[0.2em] text-white/60">{f.label}</dt>
          <dd className="text-sm tabular-nums text-white">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Where the Ascension's own choice stands: up from the foot of the screen, out of the dark. */
function Shell({ children }: { children: ReactNode }) {
  const phone = usePhone();
  return (
    <AscensionShell aria-label="The Ask" data-seal-ask style={{ ["--asc-dark" as string]: "55%", ["--asc-dusk" as string]: "80%" }}>
      <div className="flex h-fit w-full max-w-4xl flex-col items-center text-center" style={{ color: "#ece4f7" }}>
        {/* THE TEN, as they stand: typed as they are everywhere. @see SealRow */}
        <SealRow broken={breachCount()} size={phone ? 9 : 12} gap={phone ? 2 : 4} className="mb-4" />
        {children}
      </div>
    </AscensionShell>
  );
}
