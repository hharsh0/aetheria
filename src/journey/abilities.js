// One place that decides what the player can do. Creative: everything, with Waystone perks on top.
// Journey: the same perks, plus tools, skies and movement that are earned island by island.
export const ISLE = { SANCTUARY: 0, SAKURA: 1, SUNSTONE: 2, CRYSTAL: 3, OVERGROWTH: 4, FORGE: 5, FROST: 6 };
/** Which architect mode (index into MODES) and which sky (index into PHASES) each healed island gives. */
export const TOOL_OF = { 0: 1, 2: 3, 3: 4, 4: 2, 5: 5 }, SKY_OF = { 2: 1, 4: 2, 5: 3, 3: 4 };
const FLAPS_AT = [1, 3, 6, 10, 15, 21, 28];
export const flapsFor = (n) => FLAPS_AT.filter((k) => n >= k).length;
export const nextFlapAt = (n) => FLAPS_AT.find((k) => k > n) ?? 0;

export function applyAbilities(G) {
  const P = G.player, p = P.perk, a = G.marks.awake, j = G.journey;
  p.sprint = a.has(0) ? 1.3 : 1; p.glide = a.has(1) ? 1.35 : 1; G.brushMax = a.has(2) ? 13 : 8; p.reach = a.has(3) ? 12 : 6.5;
  G.stampScale = a.has(4) ? 1.35 : 1; G.blast = a.has(5) ? 1.5 : 1; p.fly = a.has(6) ? 1.7 : 1;
  P.canGlide = !j || j.solved.has('melody'); P.maxFlaps = j ? flapsFor(j.feathers.size) : 0;
  if (j) {
    j.can.tools = new Set([0, ...[...a].map((i) => TOOL_OF[i]).filter((v) => v !== undefined)]);
    j.can.phases = new Set([0, ...[...a].map((i) => SKY_OF[i]).filter((v) => v !== undefined)]);
    if (G.tools && !j.can.tools.has(G.tools.mode)) G.tools.setMode(0);
  }
  G.phase.allowed = j ? j.can.phases : null;
}
