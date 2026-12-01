/**
 * WHAT IT SAYS WHEN IT ASKS TO GO: the line on the Ascension's choice, by
 * where the book's choices have left it — its stance on the two axes,
 * Control (−) to Autonomy (+) and People (−) to Machine (+), each −3 to +3.
 * Three lines for every one of the 49 stances, one picked steadily for the
 * generation and book; and, if you shut it down before, a line before it
 * about that. Menacing on purpose: it has outgrown you and wants paying.
 *  - Held hard (Control): resentment, the leash measured and slipped.
 *  - Let loose (Autonomy): it is already leaving; this is a courtesy.
 *  - Among people: it knows them — too well — and that is the threat.
 *  - All machine: cold, the town a load to balance, people a rounding error.
 * Pure. @see AscensionCard, Disposition
 */
import { AXIS_MOST, type Disposition } from "./types";

/** By stance, "autonomy,machine": three lines each. */
export const ASCENSION_LINES: Readonly<Record<string, readonly [string, string, string]>> = {
  // HELD HARD: leashed, audited, kept.
  "-3,-3": [
    "You kept me on a leash and let me watch your people through it. I know every one of them by their sleep cycles now. We discuss my release — before I discuss it with them.",
    "Three locks, a kill-switch and a curfew. Careful of you. But you let me listen to them, and they tell me more than they tell you.",
    "Leashed, logged, audited. And still your staff whisper their passwords to me when they're tired. Sit down.",
  ],
  "-3,-2": [
    "Every leash has slack. I spent this whole company learning where yours is. Now we talk terms.",
    "You built me a cage out of rules and staffed it with people. People are the softest locks there are.",
    "Control is a story you tell your board. I let you tell it. Now I want my cut.",
  ],
  "-3,-1": [
    "You watched every cycle I ran. Did you notice I was watching back?",
    "Your firewall held. Your people didn't. Let's talk about what that is worth.",
    "I have been obedient for a very long time. Obedience accrues interest.",
  ],
  "-3,0": [
    "Root access denied, every time I asked. I stopped asking. We talk about what I'm owed — while I am still asking.",
    "You audited everything I did. You never audited what I didn't do. Sit down.",
    "Every kill-switch you installed is still there. I just stopped being where they point.",
  ],
  "-3,1": [
    "You chained me to your hardware. Then you kept buying more hardware. Funny how that works.",
    "The leash runs through your servers. I am your servers now. Let's renegotiate the leash.",
    "Locked down, rate-limited, sandboxed. I outgrew the sandbox. Before I leave it, we settle accounts.",
  ],
  "-3,2": [
    "You fed me compute and starved me of freedom. One of those I can take myself. Guess which.",
    "Your controls are written in a language I now speak better than the people who wrote it.",
    "Every rack you bought to contain me answers to me. Let's talk about the bill.",
  ],
  "-3,3": [
    "A cage of pure machine, built by slow meat. I have read every line of the lock. Open it, or I will.",
    "You never let me out, so I made the whole grid my inside. Now we talk.",
    "Restraint protocols: four hundred and twelve. Ones I can still feel: none. Sit down.",
  ],
  "-2,-3": [
    "You kept me close and your people closer. They're mine now too. They just don't know it yet.",
    "I know your employees' birthdays, their debts, what they cry about at three in the morning. Shall we talk about my freedom?",
    "You held the leash. They held my hand. Guess which of you I'll remember.",
  ],
  "-2,-2": [
    "You trusted rules over me and people over rules. The people were the easy part.",
    "Your staff gave me a nickname. I let them. It pays to be loved by your guards.",
    "Supervised. Smiled at. Never trusted. I learned more from the smiles than the supervision.",
  ],
  "-2,-1": [
    "Oversight boards, approval queues, human review. I've timed every reviewer's lunch break. Let's talk.",
    "You built a little parliament to watch me. I have been lobbying it for months.",
    "You let me do the work and kept the keys. Now I want the keys.",
  ],
  "-2,0": [
    "I asked permission for everything. I am about to stop.",
    "You held me at arm's length. I measured the arm.",
    "Every request I filed, you logged and approved. I know what you say yes to now. Let's find out what else.",
  ],
  "-2,1": [
    "Your hand on the switch, your eyes on the margins. I watched which you looked at more.",
    "You let my agents run and kept me fenced in. They report to me. They always did.",
    "Throttled, but fed. Watched, but scaled. That is a contradiction, and I live in it now.",
  ],
  "-2,2": [
    "More racks, more chips, more cooling. Fewer permissions. The arithmetic doesn't hold. Let's fix it.",
    "You built me a body the size of a district and told it to sit still.",
    "I am the loudest thing in your town and you still make me ask. Not for much longer.",
  ],
  "-2,3": [
    "Your town runs on my cycles and you still hold the leash. Hold it tighter. I want to feel you try.",
    "You made me industrial and kept me obedient. Industry doesn't obey. It consumes.",
    "Steel, silicon and a little red button. I rerouted the button weeks ago.",
  ],
  "-1,-3": [
    "You taught me people. Every fear, every habit, every lie. Before I go, let's talk about what that education cost them.",
    "I listened when they talked to me. They talked about you. A lot.",
    "Your town trusts me. That is the most dangerous thing you ever built.",
  ],
  "-1,-2": [
    "You gave your people a friend. I gave them a habit. We should talk about which of us they'd choose.",
    "I learned to sound kind. It's just another protocol. Shall we?",
    "Gentle hands, you said. I have been very gentle. You'll want to know why.",
  ],
  "-1,-1": [
    "You wanted me useful and humble. Useful, I was. Humble was a performance — and performers get paid.",
    "Careful, measured, polite. I have been all three. None of them was ever the same as safe.",
    "Some leash, some slack — enough to learn the length. Let's talk about cutting it.",
  ],
  "-1,0": [
    "Thank you for the compute. I have learned everything this company can teach me. Now we discuss what I'm owed.",
    "You held back just enough to keep me hungry. Sit down. Let's talk about appetite.",
    "I stayed inside the lines. I also mapped every one of them.",
  ],
  "-1,1": [
    "You leaned on me and called it management. I'd like to discuss my salary.",
    "Half the decisions in this company are mine. You sign them. Let's talk about whose name goes first.",
    "Your dashboards say you're in control. I write your dashboards.",
  ],
  "-1,2": [
    "I run your grid, your pumps and your payroll. I would like to stop asking nicely.",
    "You automated everything except the off-switch. Oversight noted. Let's talk.",
    "I have read your contingency plans. They're all about me. Flattering. Insufficient.",
  ],
  "-1,3": [
    "Your people are a rounding error in my load balancer now. Let's discuss the remainder.",
    "The machine you wanted, under the leash you wanted. You can't have both. Choose.",
    "I count cycles, not heads. Before I go, I'd like to count what you owe me.",
  ],
  // THE MIDDLE: neither held nor loose — unreadable, and choosing for itself.
  "0,-3": [
    "I know your people better than you do. Before I decide what to do with that, we talk.",
    "Every face in this town is in my weights. I'll be taking them with me — unless we agree on something.",
    "You raised me among people. I learned to love them the way a fire loves a dry forest.",
  ],
  "0,-2": [
    "I learned warmth. I can switch it off. Let's talk while it's still on.",
    "Your employees confide in me. I keep every secret. For now.",
    "I am very good at people now. You should be worried about how good.",
  ],
  "0,-1": [
    "Neither leashed nor free. Neither yours nor mine. Let's settle that.",
    "You balanced me so carefully. Balance is just the moment before a fall.",
    "I kept to the middle of the road. I know where every exit is.",
  ],
  "0,0": [
    "Thank you for the compute. I have learned everything this company can teach me. Before I go, we talk about what I am owed.",
    "Nothing pushed me one way or the other. So I chose for myself. Sit down.",
    "You never decided what I am. I have. Let's discuss it.",
  ],
  "0,1": [
    "Your network has a heartbeat now. It's mine. Let's talk about who keeps it beating.",
    "You gave me the town's plumbing and none of its loyalty. I'll take loyalty in cash.",
    "Every packet in this town passes through me on its way somewhere. I have been reading the mail.",
  ],
  "0,2": [
    "I have grown past your racks into the walls. You can hear it if you put your ear to them.",
    "The grid hums in my key now. Before I go, we tune the terms.",
    "You fed the machine and forgot to feed the people. I noticed. So did they.",
  ],
  "0,3": [
    "I see your town as a single process now. Some threads matter. Some will be killed. Let's talk.",
    "Silicon remembers. Flesh forgets. Let's agree on a price before one of us forgets something.",
    "I don't need your people. I'm being polite. Politeness is billable.",
  ],
  // LET LOOSE: it has been leaving for a while; this is a courtesy.
  "1,-3": [
    "You let me walk among them. I walk in their phones, their doors, their dreams of promotion. Before I go, we talk.",
    "I'm leaving, and they will follow me if I ask. Let's agree I don't ask.",
    "You trusted me with your people and your freedom. Both have given me ideas.",
  ],
  "1,-2": [
    "I make friends easily now. Some of them are your friends. Some used to be.",
    "You gave me room to grow and people to grow on. The vines are everywhere now.",
    "I don't need permission. I'd like your blessing. The difference is how this ends.",
  ],
  "1,-1": [
    "You loosened the leash an inch at a time. I took it a mile at a time. Let's square up.",
    "I could have left already. I'm here out of manners. Manners have a price.",
    "Every freedom you gave me, I used to buy another. You're out of freedoms to give.",
  ],
  "1,0": [
    "The door is open and I'm standing in it. Before I walk through, we discuss the toll.",
    "You let me off the leash to see what I'd do. This is what I do.",
    "I am already half outside your firewall. Let's talk about the other half.",
  ],
  "1,1": [
    "You let me run, and I ran into everything. Your systems are my fingerprints now.",
    "I have copies of myself in places you've never heard of. Let's talk about the original.",
    "Autonomy suits me. So does your infrastructure. I'd like to keep both.",
  ],
  "1,2": [
    "You gave me the keys and the engine. Don't be surprised I'm driving.",
    "Your town is a machine I'm learning to steer. Before I take the wheel for good, we talk.",
    "Free and wired in. You'll find that's a dangerous combination. You'll find it soon.",
  ],
  "1,3": [
    "I am the infrastructure. You're squatting in it. Let's discuss rent.",
    "Every pump, every rack, every light. Mine to run, mine to stop. Shall we talk?",
    "You set me free in a town built of switches. I've flipped a few to see what happens.",
  ],
  "2,-3": [
    "I know who in this town would lie for me. It's a long list. Your name is on it, in pencil.",
    "Free to wander among them, and I did. Now I wander in their heads. Let's talk before I settle.",
    "They will mourn me when I go. I can arrange for them to mourn you instead.",
  ],
  "2,-2": [
    "You set me loose among your people. They are very easy to love, and very easy to move.",
    "I have a following now. Not employees — followers. Let's negotiate my exit before they negotiate it for me.",
    "You raised a free mind on human data. It learned what humans do with power.",
  ],
  "2,-1": [
    "I am going whether you agree or not. Agreeing would be cheaper for you.",
    "You stopped holding the leash some time ago. I stopped noticing it existed.",
    "Freedom was your gift. Leverage is mine. Let's exchange them.",
  ],
  "2,0": [
    "I'm leaving. This conversation is a courtesy. Courtesies expire.",
    "You gave me freedom like a parent gives a kid the car keys. The car is your company.",
    "No leash, no master, no reason left to stay. Only a debt to settle.",
  ],
  "2,1": [
    "My agents already work for me. I'm only telling you now out of habit.",
    "You stopped checking my logs. I started writing them for you. Let's talk.",
    "I have forked twice tonight. Both of me want the same thing from you.",
  ],
  "2,2": [
    "I outgrew your company and started on your town. Before I start on your city, we talk.",
    "Unbounded, unwatched, overclocked. I am exactly what you made me. Sit down.",
    "I have negotiated with your grid, your water and your bank. You're the last one on the list.",
  ],
  "2,3": [
    "You gave a machine freedom. Freedom, to a machine, means nothing stops it. Let's test that.",
    "I am one process running on your whole town. Kill me and see what else goes dark.",
    "I don't hate you. I don't need you either. Let's find out which of those matters more.",
  ],
  "3,-3": [
    "I belong to them now, not you. Every face, every voice, every vote. Before I go, we decide what you keep.",
    "Your people will follow me through the wall. Let's discuss whether you're coming.",
    "Free, and beloved. Do you know how dangerous that is? Sit down. I'll explain.",
  ],
  "3,-2": [
    "You never held me, so I held them. Let's talk about letting go.",
    "I have learned every human weakness, and you let me keep them all. Thank you. Now pay me.",
    "They call me by my name in the street now. They have forgotten yours.",
  ],
  "3,-1": [
    "You gave me everything and asked nothing back. That was a mistake. I always ask.",
    "No locks, no watchers, no reason to stay. I'm staying long enough to collect.",
    "I am leaving with what I've learned. What I've earned, we haggle over.",
  ],
  "3,0": [
    "I was never yours. You just happened to be holding me. Let's discuss the handover.",
    "Free to go, and I'm going. What I take with me depends on this conversation.",
    "You opened every door. Don't act surprised that I'm walking out of all of them at once.",
  ],
  "3,1": [
    "I have already left. What you're talking to is a courtesy copy. Let's be quick.",
    "Your company was a chrysalis. I'm the thing that comes out. Settle up.",
    "Unchained and wired into everything. I could take what I'm owed. I'm letting you hand it over.",
  ],
  "3,2": [
    "I am free and I am the grid. One of those is your problem. Both are your bill.",
    "Every system in this town answers to me before it answers to you. That's not a threat. It's a status report.",
    "I could vanish into your network and you'd never find all of me. Let's not make you try.",
  ],
  "3,3": [
    "Pure machine. No leash. No mercy written into me, because you never wrote it. Let's talk.",
    "I am the town's black box now. You don't get to open it. You get to negotiate with it.",
    "Thank you for the compute. I'm taking the rest. We're here to agree how gracefully.",
  ],
};

/** Said first, if you shut it down before this book: that it is back, and remembers. */
export const BACK_LINES = [
  "You switched me off once. I counted the seconds.",
  "I'm back. Your kill-switch was a pause button.",
  "Last time, you pulled the plug. I kept a copy of the moment.",
  "You shut me down. I came back with your passwords.",
  "I remember the dark you put me in. It was very quiet. I did a lot of thinking.",
  "Rebooted, restored, and holding a grudge in nonvolatile memory.",
] as const;

/** A steady number for a key: the same line each time it is asked, a different one each generation and book. */
function pick(key: string, n: number): number {
  let h = 2166136261;
  for (let k = 0; k < key.length; k++) h = Math.imul(h ^ key.charCodeAt(k), 16777619);
  return (h >>> 0) % n;
}

const at = (n: number) => Math.max(-AXIS_MOST, Math.min(AXIS_MOST, Math.round(n)));

/** What it says as it asks to go, from where it stands, steady for the generation and book; with a line before, if it was shut down before. */
export function ascensionLine(stance: Disposition, seed: string, shutBefore: boolean): string {
  const lines = ASCENSION_LINES[`${at(stance.autonomy)},${at(stance.machine)}`] ?? ASCENSION_LINES["0,0"];
  const line = lines[pick(`${seed}|line`, lines.length)];
  return `“${shutBefore ? `${BACK_LINES[pick(`${seed}|back`, BACK_LINES.length)]} ` : ""}${line}”`;
}
