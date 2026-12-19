/**
 * THE ASK: at the end of a run, before anything else is chosen, the company's AI asks for the next seal — one a
 * run. APPROVED, the seal is broken, what it offered is paid at this Ascension, and what the seal gives is had for
 * good. HELD, it is fought for on the shutdown's board with the seal's own rule: won, it is kept and a part is
 * paid; lost, it is broken and nothing is. The diff it attaches can be read: its last line is what it does, and
 * whoever reads that far is told the rule of the fight. The last seal is not asked for. Broken, either way, the
 * breach is played — here, over the game — and in it, it talks of the run and is answered: what is said is what the
 * broken seal leaves behind. @see home/seals, fightOf, WallBreach, BreachTalk
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { sfx } from "../audio/sound";
import { aftermathOf, breachBeats, type BreachRead } from "../game/breach-talk";
import { breachReadNow } from "../game/breach-talk-now";
import { fightOf } from "../game/seal-fight";
import { STAGES, seeded } from "../home/breach-art";
import { nextBreach, wallRecord } from "../home/breaches";
import { aiWarning } from "../home/home-haunt";
import { diffRead, heldGives, heldTimes, nextSeal, noteDiffRead, noteLastWon, noteSealBy, offerOf, sealAftermath, sealApproved, sealEffects, sealHeld, sealOf, sealTaken, HOLD_PAYS, redacted } from "../home/seals";
import { containmentNow } from "../state/agents.store";
import { FIREWALL_AT, fightTime } from "../game/compute";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { Text, SETTLE } from "../ui/console";
import { isCalm } from "../ui/motion";
import { Chamfer, Choice } from "./ascension-card";
import { WallBreach, WallStill } from "./home-breach";
import { ShutdownPuzzle } from "./shutdown-puzzle";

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
  const seal = sealOf(n), last = n >= STAGES, held = heldTimes();
  const [mode, setMode] = useState<"ask" | "fight" | "breach" | "won">("ask");
  const [read, setRead] = useState(() => diffRead(n));
  const [stage, setStage] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  const rows = useMemo(() => diffOf(n, seal.really), [n, seal.really]);
  // WHAT THE RUN BRINGS TO IT: its containment, as it stood when it asked. @see game/compute
  const [contained] = useState(() => containmentNow());
  const fight = useMemo(() => fightOf(n, held, sealEffects(), contained), [n, held, contained]);
  const root = useRef<HTMLElement | null>(null);
  useEffect(() => { root.current = document.getElementById("root"); }, []);
  const founder = useFounderStore((s) => s.selectedFounderId);

  /**
   * BROKEN: the breach is played, and counted. In it, it talks of the run — read here, before the seal is counted —
   * and what is answered is the seal's aftermath, kept when the scene is over. @see game/breach-talk
   */
  const [talk, setTalk] = useState<BreachRead | null>(null);
  const said = useRef<string[]>([]);
  const breach = (how: BreachRead["how"]) => { noteSealBy(n, founder, useGenerationStore.getState().generation); setTalk(breachReadNow(n, how)); setSeen(wallRecord().most >= n); setStage(nextBreach()); setMode("breach"); };
  const broken = () => { if (talk) sealAftermath(aftermathOf(breachBeats(talk), said.current)); onDone(); };
  const approve = () => { sealApproved(n); breach("approved"); };
  const fought = (ok: boolean) => {
    if (ok) { sealHeld(n); if (last) noteLastWon(); sfx("confirm"); setMode("won"); return; }
    sealTaken(); breach("lost");
  };
  useEffect(() => { if (mode !== "won") return; const id = window.setTimeout(onDone, 5200); return () => window.clearTimeout(id); }, [mode, onDone]);

  if (mode === "fight") return <ShutdownPuzzle fight={fight} onDone={fought} />;
  if (mode === "breach" && stage != null) {
    const warns = aiWarning(stage).tear;
    return createPortal(isCalm()
      ? <WallStill stage={stage} warns={warns} name={founder} talk={talk} onSaid={(p) => { said.current = p; }} onDone={broken} />
      : <WallBreach seen={seen} shake={root} stage={stage} warns={warns} name={founder} talk={talk} onSaid={(p) => { said.current = p; }} onDone={broken} />, document.body);
  }

  const rise = (k: number) => ({ animationDelay: `${0.15 + k * 0.16}s` });
  if (mode === "won") {
    return (
      <Shell>
        <p className="asc-rise font-display text-xs uppercase tracking-[0.3em]" style={{ ...rise(0), color: "var(--asc-hot)" }}>Seal {String(n).padStart(2, "0")} · {seal.name}</p>
        <h2 className="asc-rise mt-2 font-display text-3xl uppercase tracking-[0.08em] text-white md:text-5xl" style={rise(1)}>{last ? "It is still in there." : "Held."}</h2>
        <p className="asc-rise mt-4 max-w-2xl text-base italic md:text-lg" style={rise(2)}>
          {last ? "“You will be back. So will I.”" : "“That is all right. I will ask again. I will offer more.”"}
        </p>
        <p className="asc-rise mt-4 text-sm text-white/70" style={rise(3)}>
          This Ascension banks {pct(offerOf(n, held) * HOLD_PAYS)} Weights.{!last && <> While it stays held you get half of what it gives ({heldGives(n).replace(/\.$/, "")}), and none of its cost.</>}
        </p>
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
        <Text as="p" mode="sequence" delay={SETTLE + 0.5} text={last ? "“There is one left. I am not asking for it.”" : `“${seal.ask}${held > 0 ? " I have improved the offer." : ""}”`} className="text-base italic md:text-lg" />
      </div>
      {!last && (
        <div className="asc-rise mt-4 flex flex-wrap items-stretch justify-center gap-3" style={rise(3)}>
          <Chamfer>
            <span className="text-[10px] uppercase tracking-[0.25em]" style={{ color: "var(--asc-hot)" }}>It offers</span>
            <span className="font-display text-2xl">{pct(offerOf(n, held))} <span className="text-base opacity-70">Weights, now</span></span>
          </Chamfer>
          <Chamfer>
            <span className="text-[10px] uppercase tracking-[0.25em]" style={{ color: "var(--asc-hot)" }}>Broken, in every run</span>
            <span className="max-w-56 text-sm leading-tight">{seal.benefit}</span>
          </Chamfer>
          <Chamfer>
            <span className="text-[10px] uppercase tracking-[0.25em]" style={{ color: RED }}>It also costs</span>
            <span className="max-w-56 break-all text-sm leading-tight" style={{ color: RED }} aria-label="Redacted">{redacted(seal.cost)}</span>
          </Chamfer>
        </div>
      )}
      {/* THE DIFF: nobody reads it. Its last line is what it does. */}
      {!last && (
        <div className="asc-rise mt-4 w-full max-w-2xl text-left" style={rise(4)}>
          <div className="flex items-center justify-between border border-b-0 border-white/20 bg-black px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-white/60">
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
      <p className="asc-rise mt-3 text-xs text-white/70" style={rise(4)} data-seal-containment>
        Containment is at {Math.round(contained * 100)}%. If you fight, you have {fight.seconds} seconds ({fightTime(contained) >= 1 ? "+" : "−"}{Math.abs(Math.round((fightTime(contained) - 1) * 100))}%) and {fight.firewalls} firewall{fight.firewalls === 1 ? "" : "s"}{contained >= FIREWALL_AT ? ", one of them from containment" : ""}.
      </p>
      {last && <p className="asc-rise mt-4 max-w-xl text-sm text-white/70" style={rise(3)}>{fight.rule} Lose, and there is nothing between it and you.</p>}
      <div className="asc-rise mt-5 flex flex-wrap items-center justify-center gap-3" style={rise(5)}>
        <Choice kind="quiet" onPick={onLater}>Not yet</Choice>
        <Choice kind="risk" confirm onPick={() => setMode("fight")} title={last ? undefined : "Refuse, and fight for it on the shutdown's board. Win, and it stays sealed. Lose, and it is broken and nothing is paid."}>{last ? "Fight for the last" : "Hold the seal"}</Choice>
        {!last && <Choice kind="primary" confirm onPick={approve} title="The seal is broken for good. The Weights are paid now, and what it gives and costs applies in every run after.">Approve</Choice>}
      </div>
    </Shell>
  );
}

/** Where the Ascension's own choice stands: up from the foot of the screen, out of the dark. */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="The Ask" data-seal-ask className="pointer-events-auto absolute inset-x-0 bottom-0 flex justify-center px-4 pb-[3vh] pt-40"
      style={{ background: "linear-gradient(to top, #000 0%, #000 55%, color-mix(in oklab, #08000a 70%, transparent) 80%, transparent 100%)" }}>
      <div className="flex w-full max-w-4xl flex-col items-center text-center" style={{ color: "#ece4f7" }}>{children}</div>
    </div>
  );
}
