/**
 * World v2 — THE MAIN BEFORE IT IS LAID: a card while the Pipe tool has a
 * main in hand, dragged or laid by clicks, saying the whole of what it will
 * cost — its pump and what that costs to run included — what each end is,
 * and what it brings against what the building needs, or why it won't,
 * before it is laid. The pump is chosen here, not offered afterwards; a main
 * already down that cannot lift its water is still offered one from its own
 * card. @see mainStroke, acceptPump, plans/pipe-network.md
 */
import { coolingKept } from "../../game/pollution";
import { twMerge } from "tailwind-merge";

import { Button, Card, IconButton } from "../../ui/console";

import { pipeCost } from "../../game/build-cost";
import { agentsCooled } from "../../game/mains";
import { formatCurrency } from "../../utils/money-utils";
import { mainWet, useWorldStore } from "../../state/world.store";
import { suggestionsKept } from "../pipes/suggest";
import { closeLooked } from "./hand";
import { Key } from "./dock";

import { boreCost, buildCost } from "../../game/build-cost";
import { useTicking } from "../../hooks/use-ticking";
import { MAIN_BORE, MAIN_END, MAIN_SEWER, SEWER_BORE, SEWER_FIT, idx, inBounds, type Grid } from "../grid";
import { sewerStretchAt, stretchAt, type Stretch } from "../pipes/stretch";
import { connectPointsKept } from "../pipes/connect-points";
import { strokeSource } from "../pipes/targets";
import { onlyBegun } from "../pipes/verdict";
import { slopPortAt } from "../sewers/tool";
import type { Stroke } from "../edit/tools";
import { PIPE_CARD } from "./pipe-hand";
import { WorksLine } from "./pipe-order";
import { structureDef } from "../structures/def";
import { findMains, hasMain, mainProfile, mainReportAt, planMain, previewSewer, type MainReport } from "../water/mains";
import { sewerProfile } from "../pipes/profile";
import { PipeProfileStrip } from "./pipe-profile";
import { mainStroke } from "../water/main-stroke";
import { pipeKindOf, strokeRoute } from "../pipes/stroke-route";
import { allowanceOf, isDrinker, pumpUpkeep } from "../../game/cooling";
import { SUSTAIN_SECONDS, waterLeft, waterReader } from "../ai/cooling-ai";
import { tankFor } from "../projects/cooling";
import { formatDuration } from "../../utils/time-utils";
import { useGeneratorStore } from "../../state/generators.store";
import { sayOf } from "../water/main-says";
import { lateralsOf, sewerReportsFor } from "../sewers/flow";
import { planNode, planStormDrain } from "../sewers/lay";
import { LATERAL_REACH, hasSewer, solveSewers } from "../sewers/solve";
import type { SewerState } from "../pipes/report";
import { Manual } from "../../ui/manual";
import { useAiDriving } from "../../hooks/use-ai-driving";

/** The plural's "s" for a count: one tile, two tiles. */
const ess = (n: number) => (n === 1 ? "" : "s");

const CARD = PIPE_CARD;

/** The thing a run was begun at, for its card: a building by name, or water. */
function begunAt(g: Grid, s: Stroke, wet: (x: number, y: number) => boolean): string | null {
  const id = strokeSource(g, s), c = s.pins?.[0] ?? s.anchor;
  if (id !== null) { const def = g.structures.get(id)?.def ?? ""; return `From the ${def === "lattice" ? "Lattice" : structureDef(def)?.name ?? "building"}`; }
  if (inBounds(g, c.x, c.y) && s.tool === "sewer" && g.sewerFit[idx(g, c.x, c.y)] === SEWER_FIT.node) return "From a manhole";
  if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inBounds(g, c.x + dx, c.y + dy) && wet(c.x + dx, c.y + dy))) return "From the water";
  return null;
}

/** A RUN ONLY JUST BEGUN: what it is, and where from; a connection's reach, and whether there is anything in it. */
export function BegunCard({ stroke }: { stroke: Stroke }) {
  const g = useWorldStore.getState().grid, wet = mainWet(g), kind = pipeKindOf(stroke), start = stroke.pins?.[0] ?? stroke.anchor;
  const from = begunAt(g, stroke, wet), reach = kind === "connection" && slopPortAt(g, start);
  const none = reach && !connectPointsKept(g, "connection", start).some((p) => p.kind === "manhole");
  return (
    <div className={CARD}>
      <p><b>{kind === "main" ? "Water main" : kind === "connection" ? "Connection" : "Sewer"}</b></p>
      {from && <p className="text-fg-muted">{from}</p>}
      {reach && <p className={none ? "text-warn" : "text-fg-muted"}>{none ? `No manhole within ${LATERAL_REACH} tiles: lay a sewer nearer` : `Reaches a manhole within ${LATERAL_REACH} tiles`}</p>}
    </div>
  );
}

export function MainCard() {
  const stroke = useWorldStore((s) => s.stroke);
  const playing = useWorldStore((s) => s.playing);
  // (Gone with the intake it was for. @see acceptPump)
  const offer = useWorldStore((s) => (s.pumpOffer && s.grid.mainEnd[s.pumpOffer.y * s.grid.w + s.pumpOffer.x] === MAIN_END.intake ? s.pumpOffer : null));
  useTicking(1000);
  const accept = useWorldStore((s) => s.acceptPump);
  const dismiss = useWorldStore((s) => s.dismissPumpOffer);
  // Under AI mode the pumps are the pilot's. @see useAiDriving
  const driving = useAiDriving();
  if (!playing || driving) return null;
  if (offer && !stroke) {
    return (
      <div role="status" className={twMerge(CARD, "flex items-center gap-2 border-l-2 border-l-warn")}>
        <span className="text-warn">{offer.why}.</span>
        <Button size="sm" variant="primary" tone="warn" onClick={accept}>Add a pump: {formatCurrency(buildCost("pump")?.toNumber() ?? 0)} + {formatCurrency(pumpUpkeep(useGeneratorStore.getState().getMoneyPerSecond()))}/s</Button>
        <IconButton label="Dismiss" onClick={dismiss}>✕</IconButton>
      </div>
    );
  }
  if (!stroke || stroke.tool !== "pipe") return null;
  const st = useWorldStore.getState();
  const wet = mainWet(st.grid), sewer = !!stroke.sewer;
  if (sewer) {
    const route = strokeRoute(st.grid, stroke, wet, "connection");
    if (!route) return <p className={twMerge(CARD, "text-bad")}>No way through for a sewer: round buildings, off the water</p>;
    const plan = planMain(st.grid, route, wet, false, true);
    if ("refused" in plan) return <p className={twMerge(CARD, "text-bad")}>{plan.refused}</p>;
    // A SEWER: what it drains into what, and what it can carry.
    const look = previewSewer(st.grid, plan.cells);
    return (
      <div className={CARD}>
        <p className="flex justify-between gap-4 tabular-nums"><b>Sewer · {look.fresh} tile{ess(look.fresh)}</b><span>{formatCurrency(pipeCost(look.fresh).toNumber())}</span></p>
        <p className="text-fg-muted">{look.ends.join(" → ")}</p>
        {look.problem ? <p className="text-bad">{look.problem}</p> : <p className="text-good" title={`Carries up to ${look.capacity.toFixed(2)} slop a second`}>Joined up</p>}
      </div>
    );
  }
  // THE WHOLE OF IT, as it will be laid and charged: its pump and what that costs to run included. @see mainStroke
  const m = mainStroke(st.grid, st.getWaterField(), stroke, wet);
  // A RUN ONLY JUST BEGUN is no mistake: what it is, unless routes from there are on offer. @see SuggestCard
  if (onlyBegun(stroke)) return stroke.pins && suggestionsKept(st.grid, st.getWaterField(), stroke.pins[0], wet).some((s) => s.kind === "main") ? null : <BegunCard stroke={stroke} />;
  if (m.refused || !m.look) return <p className={twMerge(CARD, "text-bad")}>{m.refused}</p>;
  const look = m.look, need = m.need, last = lastsFor(st.grid, m);
  const upkeep = pumpUpkeep(useGeneratorStore.getState().getMoneyPerSecond());
  return (
    <div className={CARD}>
      <p className="flex justify-between gap-4 tabular-nums"><b>Water main · {m.fresh} tile{ess(m.fresh)}</b><span>{formatCurrency(m.price.total)}</span></p>
      <WorksLine kind="main" tiles={m.route?.length ?? 0} price={m.price.total} />
      <p className="text-fg-muted">{look.ends.join(" → ")}</p>
      {/* A POND IS NOT A RIVER: how long it would last, amber under an hour. */}
      {last !== null && (
        <p className={last < SUSTAIN_SECONDS ? "text-warn" : "text-fg-muted"} title="How long the water there would last at this rate">
          {last === Infinity ? "Water: does not run out" : `Water: lasts ${formatDuration(Math.max(60, Math.round(last / 60) * 60) * 1000).replace(/ 0s$/, "")}`}
        </p>
      )}
      {look.problem ? <p className={look.needsPump ? "text-warn" : "text-bad"}>{look.problem}</p>
        : need ? (
          <p className="flex items-center gap-2 tabular-nums" title={`≈ ${look.flow.toFixed(2)} a second`}>
            <span className={need.share >= 1 ? "text-good" : "text-warn"}>
              {need.agents > 0 ? `Cools ${need.cooled} of ${need.agents} agent${ess(need.agents)}` : `${Math.round(need.share * 100)}% of what it needs`}
            </span>
            <span className="h-1 min-w-10 flex-1 bg-surface-3 dark:bg-surface-3">
              <span className={twMerge("block h-full", need.share >= 1 ? "bg-good dark:bg-good" : "bg-warn dark:bg-warn")} style={{ width: `${Math.round(need.share * 100)}%` }} />
            </span>
          </p>
        ) : <p className="text-good" title={`≈ ${look.flow.toFixed(2)} a second`}>Cools about {agentsCooled(look.flow)} agent{ess(agentsCooled(look.flow))}</p>}
      {m.wantsPump && (
        <p className="mt-0.5 flex items-center justify-between gap-2 tabular-nums">
          <Button size="sm" variant={m.pump ? "primary" : undefined} onClick={st.toggleStrokePump} title="The water stands too low to reach the building without one">
            {m.pump ? "With a pump" : "No pump"} <Key k="P" />
          </Button>
          {m.pump && <span className="text-fg-muted" title="What the pump costs to run">{formatCurrency(m.price.pump)} + {formatCurrency(upkeep)}/s</span>}
        </p>
      )}
      <PipeProfileStrip profile={m.profile} />
    </div>
  );
}

const TONE = { good: "text-good", warn: "text-warn", bad: "text-bad", idle: "text-fg-muted" };

/** HOW LONG the water a stroke draws from would last it, worked out again every couple of seconds: a river, for ever. Null with no intake of its own. @see waterLeft */
let lasts: { key: string; at: number; secs: number | null } | null = null;
function lastsFor(g: Grid, m: ReturnType<typeof mainStroke>): number | null {
  const from = m.cells.find((c) => c.end === MAIN_END.intake || c.end === MAIN_END.pump);
  if (!from || !m.look || m.look.flow <= 0) return null;
  const more = Math.min(m.look.flow, tankFor(m.look.building)?.demand || Infinity);
  const key = `${from.x},${from.y}|${more.toFixed(2)}|${g.rev}`, now = Date.now();
  if (lasts?.key !== key || now - lasts.at > 2000) {
    const r = waterReader(g), left = waterLeft(g, r.wet, r.depth, more, true);
    const all = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => left(from.x + dx, from.y + dy)).filter((s): s is number => s !== null);
    lasts = { key, at: now, secs: all.length ? Math.max(...all) : null };
  }
  return lasts.secs;
}

/**
 * WHAT A LAID MAIN COOLS, in the terms it was laid by: the agents of what it feeds, and how many more it could. By its
 * share of the water wanted, for what has thirst and no agents. @see MainNeed
 */
function coolsLine(g: Grid, r: MainReport): { text: string; short: boolean } | null {
  let agents = 0, dry = 0, demand = 0;
  for (const id of new Set(r.outlets.map((o) => o.building))) {
    const s = g.structures.get(id), t = s && tankFor(id);
    if (!s || !t || !isDrinker(s.def)) continue;
    agents += t.agents; dry += allowanceOf(s.def); demand += t.demand;
  }
  if (r.capacity <= 0) return agents ? { text: `Cools 0 of ${agents} agent${ess(agents)}`, short: true } : null;
  if (!agents) return demand > 0 ? { text: `${Math.round(Math.min(1, r.capacity / demand) * 100)}% of what it needs`, short: r.capacity < demand } : null;
  const could = agentsCooled(r.capacity) + dry;
  return { text: `Cools ${Math.min(agents, could)} of ${agents} agent${ess(agents)}${could > agents ? ` · room for ${could - agents} more` : ""}`, short: could < agents };
}

/** The stretch a card is about, or null for the whole network: the one clicked, while the scope is a stretch and the network is more than that one. */
function partOf(g: Grid, at: { x: number; y: number }, scope: "stretch" | "network", whole: number): Stretch | null {
  if (scope !== "stretch") return null;
  const part = stretchAt(g, idx(g, at.x, at.y));
  return part && part.cells.length < whole ? part : null;
}

/**
 * A MAIN, LOOKED AT: clicked with the Look tool, what it is doing and why —
 * its state in plain words, what it carries and cools, each end —
 * with the pump it needs, if it does, and a way to delete it. @see mainReportAt
 */
export function MainInfo() {
  useTicking(500);
  const looked = useWorldStore((s) => s.lookedAt);
  const playing = useWorldStore((s) => s.playing);
  const tool = useWorldStore((s) => s.tool);
  const scope = useWorldStore((s) => s.pipeScope);
  if (!playing || !looked) return null;
  const st = useWorldStore.getState(), g = st.grid;
  if (!inBounds(g, looked.x, looked.y) || !hasMain(g, idx(g, looked.x, looked.y))) return null;
  // LOOKED AT, or clicked with its own tool in hand: a water main's with Pipe, a connection's with Sewer.
  const slop = (g.main[idx(g, looked.x, looked.y)] & MAIN_SEWER) !== 0;
  if (tool !== "inspect" && tool !== (slop ? "sewer" : "pipe")) return null;
  const r = mainReportAt(g, looked.x, looked.y);
  if (!r) return null;
  const net = findMains(g).list[findMains(g).of[idx(g, looked.x, looked.y)]];
  // THE STRETCH CLICKED, or — clicked again — the whole of it. A main that is one stretch is just the main. @see stretchAt
  const part = partOf(g, looked, scope, net?.cells.length ?? 0);
  if (r.sewer) return <SewerInfo r={r} at={looked} part={part} onClose={closeLooked} />;
  const say = sayOf(r), cools = coolsLine(g, r);
  const intake = net?.intakes.find((i) => g.mainEnd[i] === MAIN_END.intake);
  // WIDENING IT: twice the water through the same run, paid for the tiles not yet widened. @see boreCost
  const narrow = part ? part.narrow : net ? net.cells.filter((i) => !(g.main[i] & MAIN_BORE)).length : 0;
  const names = r.outlets.filter((o) => o.building >= 0).map((o) => {
    const s = g.structures.get(o.building);
    return s?.def === "lattice" ? "the Lattice" : structureDef(s?.def ?? "")?.name ?? "a building";
  });
  // A MAIN LOOKED AT, beside it: a card toned by what it is doing. @see Anchored
  return (
    <Card tone={say.tone} onClose={closeLooked} className="w-80" wiki="water-mains" title={part ? <span title="Click it again for the whole main">Stretch · {part.cells.length} of {r.length} tile{ess(r.length)}</span> : <>{r.bore > 1 ? "Wide water main" : "Water main"} · {r.length} tile{ess(r.length)}</>}>
      <p className={TONE[say.tone]}>{say.text}</p>
      <p className="tabular-nums">
        <span title={`${r.flow.toFixed(2)} a second of the ${r.capacity.toFixed(2)} it could carry`}>
          {cools ? <span className={cools.short ? "text-warn" : undefined}>{cools.text}</span> : `Could cool ${agentsCooled(r.capacity)} agent${ess(agentsCooled(r.capacity))}`}
        </span>
      </p>
      <p className="text-fg-muted">
        {r.intakes.length ? r.intakes.map((k) => `${k.pump ? "Pump" : "Intake"}${k.surface === null ? " (dry)" : k.fouled >= 0.05 ? ` (${Math.round(k.fouled * 100)}% fouled: cools ${Math.round(coolingKept(r.fouled ?? k.fouled) * 100)}%)` : ""}`).join(", ") : "No intake"}
        {" → "}{names.length ? names.join(", ") : "nothing"}
      </p>
      <Manual>
      <div className="mt-0.5 flex flex-wrap gap-1">
        {r.state === "no-head" && intake !== undefined && (
          <Button size="sm" onClick={() => st.offerPump({ x: intake % g.w, y: (intake / g.w) | 0, why: say.text })}>Add a pump…</Button>
        )}
        {narrow > 0 && (
          <Button size="sm" confirm={`Widen it for ${formatCurrency(boreCost(narrow).toNumber())}? Press again`} onClick={() => st.widenMainAt(looked, !!part)} title="Twice the water through the same run">Widen: {formatCurrency(boreCost(narrow).toNumber())}</Button>
        )}
        {part && <Button size="sm" confirm="Move it? Press again" onClick={() => st.moveStretchAt(looked)} title="Take up this stretch and lay it again from its other end">Move</Button>}
        <Button size="sm" variant="danger" confirm="Demolish it? Press again" onClick={() => st.deleteMainAt(looked, !!part)}>Demolish</Button>
      </div>
      </Manual>
      <PipeProfileStrip profile={mainProfile(g, st.getWaterField(), idx(g, looked.x, looked.y))} />
    </Card>
  );
}

/** A SEWER, LOOKED AT: whether it is joined up, the workplaces it drains and where to, and a way to widen or delete it. */
function SewerInfo({ r, at, part, onClose }: { r: MainReport; at: { x: number; y: number }; part: Stretch | null; onClose: () => void }) {
  const st = useWorldStore.getState(), g = st.grid;
  const lateral = r.sewer!.node !== undefined;
  const say = sayOf(r);
  const net = findMains(g).list[findMains(g).of[idx(g, at.x, at.y)]];
  const narrow = part ? part.narrow : net ? net.cells.filter((i) => !(g.main[i] & MAIN_BORE)).length : 0;
  const nameOf = (id: number) => structureDef(g.structures.get(id)?.def ?? "")?.name ?? "a building";
  const from = r.sewer!.sources.map(nameOf);
  const to = lateral ? ["a manhole"] : [...r.outlets.map((o) => nameOf(o.building)), ...r.sewer!.outfalls.map(() => "the water")];
  return (
    <Card tone={say.tone} onClose={onClose} className="w-80" wiki="sewers" title={part ? <span title="Click it again for the whole of it">Stretch · {part.cells.length} of {r.length} tile{ess(r.length)}</span> : <>{r.bore > 1 ? "Wide " : ""}{lateral ? (r.bore > 1 ? "connection" : "Connection") : r.bore > 1 ? "sewer" : "Sewer"} · {r.length} tile{ess(r.length)}</>}>
      <p className={TONE[say.tone]}>{say.text}</p>
      <p className="tabular-nums" title={`Carries up to ${r.capacity.toFixed(2)} slop a second`}>Drains {from.length} workplace{from.length === 1 ? "" : "s"}</p>
      <p className="text-fg-muted">{from.length ? from.join(", ") : "No workplace"}{" → "}{to.length ? to.join(", ") : "nothing"}</p>
      <Manual>
      <div className="mt-0.5 flex flex-wrap gap-1">
        {narrow > 0 && (
          <Button size="sm" confirm={`Widen it for ${formatCurrency(boreCost(narrow).toNumber())}? Press again`} onClick={() => st.widenMainAt(at, !!part)} title="Twice the slop through the same run">Widen: {formatCurrency(boreCost(narrow).toNumber())}</Button>
        )}
        {part && <Button size="sm" confirm="Move it? Press again" onClick={() => st.moveStretchAt(at)} title="Take up this stretch and lay it again from its other end">Move</Button>}
        <Button size="sm" variant="danger" confirm="Demolish it? Press again" onClick={() => st.deleteMainAt(at, !!part)}>Demolish</Button>
      </div>
      </Manual>
    </Card>
  );
}

/** A trunk's state, said plainly. @see SewerState */
const TRUNK_SAYS: Record<SewerState, { text: string; tone: "good" | "warn" | "bad" | "idle" }> = {
  flowing: { text: "Carrying slop to its exit", tone: "good" },
  idle: { text: "Nothing in it", tone: "idle" },
  "no-exit": { text: "No exit yet: it must pour into water or feed a processor", tone: "warn" },
  surcharged: { text: "More than it carries: coming up at a manhole", tone: "bad" },
  "backed-up": { text: "Backed up: its slop is coming up at a manhole", tone: "bad" },
  unpaid: { text: "Its lift station has stopped: not enough money to run it", tone: "bad" },
  frozen: { text: "Frozen: slop is backing up", tone: "bad" },
};

/**
 * A TRUNK, LOOKED AT — or clicked with the Sewer tool in hand: what it is
 * doing, how many workplaces drain into it, and a manhole to be had where it
 * was clicked. @see sewerReportsFor, planNode
 */
export function TrunkInfo() {
  useTicking(500);
  const looked = useWorldStore((s) => s.lookedAt);
  const playing = useWorldStore((s) => s.playing);
  const tool = useWorldStore((s) => s.tool);
  const scope = useWorldStore((s) => s.pipeScope);
  useWorldStore((s) => s.revision);
  if (!playing || !looked || (tool !== "inspect" && tool !== "sewer")) return null;
  const st = useWorldStore.getState(), g = st.grid;
  if (!inBounds(g, looked.x, looked.y)) return null;
  const i = idx(g, looked.x, looked.y);
  // A connection lying over it is the nearer thing: its card, not this one.
  if (!hasSewer(g, i) || hasMain(g, i)) return null;
  const solve = solveSewers(g), net = solve.nets[solve.of[i]];
  if (!net) return null;
  const r = sewerReportsFor(g).get(net.id);
  const say = TRUNK_SAYS[r?.state ?? (net.exits.length ? "idle" : "no-exit")];
  const wide = net.cells.every((c) => (g.sewer[c] & SEWER_BORE) !== 0);
  const drains = new Set(lateralsOf(g).filter((l) => l.node !== null && solve.of[l.node] === net.id).flatMap((l) => l.sources)).size;
  const lifts = r?.trunk.lifts.length ?? 0;
  const manhole = !("refused" in planNode(g, looked));
  const storm = !("refused" in planStormDrain(g, looked));
  // THE STRETCH CLICKED, or — clicked again — the whole of it. @see sewerStretchAt
  const stretch = scope === "stretch" ? sewerStretchAt(g, i) : null, part = stretch && stretch.cells.length < net.cells.length ? stretch : null;
  const narrow = part ? part.narrow : net.cells.filter((c) => !(g.sewer[c] & SEWER_BORE)).length;
  return (
    <Card tone={say.tone === "idle" ? "console" : say.tone} onClose={closeLooked} className="w-80" wiki="sewers" title={part ? <span title="Click it again for the whole sewer">Stretch · {part.cells.length} of {net.cells.length} tile{ess(net.cells.length)}</span> : <>{wide ? "Wide sewer" : "Sewer"} · {net.cells.length} tile{ess(net.cells.length)}</>}>
      <p className={TONE[say.tone]}>{say.text}</p>
      <p className="tabular-nums" title={r ? `${r.flow.toFixed(2)} slop a second of the ${r.capacity.toFixed(2)} it carries` : undefined}>
        Drains {drains} workplace{drains === 1 ? "" : "s"}{lifts > 0 && <> · {lifts} lift station{lifts === 1 ? "" : "s"}</>}
      </p>
        <Manual>
        <div className="mt-0.5 flex flex-wrap gap-1">
          {manhole && <Button size="sm" onClick={() => st.addManholeAt(looked)} title="Where a workplace's connection comes down into it">Add a manhole here: free</Button>}
          {narrow > 0 && <Button size="sm" confirm={`Widen it for ${formatCurrency(boreCost(narrow).toNumber())}? Press again`} onClick={() => st.widenSewerAt(looked, !!part)} title="Twice the slop through the same sewer">Widen: {formatCurrency(boreCost(narrow).toNumber())}</Button>}
          {storm && <Button size="sm" onClick={() => st.addStormDrainAt(looked)} title="A grate: water standing in the street here goes down it, as much as the sewer can take">Add a storm drain here: free</Button>}
          {part && <Button size="sm" confirm="Move it? Press again" onClick={() => st.moveSewerAt(looked)} title="Take up this stretch and lay it again from its other end">Move</Button>}
          <Button size="sm" variant="danger" confirm="Demolish it? Press again" onClick={() => st.deleteSewerAt(looked, !!part)}>Demolish</Button>
        </div>
        </Manual>
      <PipeProfileStrip profile={sewerProfile(g, solve, g.sewerFit, i)} />
    </Card>
  );
}
