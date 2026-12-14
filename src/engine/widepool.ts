/**
 * The wider NHL pool for the test Daily 3 (Dec 14, the user's pick): every Hard Rock NHL 1+ shot and 1+ point
 * line tonight, not only the players on a streak list. The test's own 35% season-average rule still decides.
 * Test only: the live Daily 3 never reads these.
 */
import { hardRockUrl } from "../data/hardrock";
import { normalizeTeam, hrRungAt, type Offer } from "../data/linemate";
import { easternDate } from "../data/autograde";
import { fullNameKey } from "../data/names";
import type { GameRef } from "./streaks";
import type { HandedPick, PickMarket } from "./types";

export const WIDE_NHL_MARKETS: Record<string, PickMarket> = { SHOTS_ON_GOAL: "sog", POINTS: "points" };
const LINE = 0.5;
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const implied = (a: number): number => (a < 0 ? -a / (-a + 100) : 100 / (a + 100));

/** Tonight's NHL 1+ lines at Hard Rock, as picks, leaving out any the streak list already has. */
export function nhlWidePool(offers: Offer[], games: GameRef[], date: string, now: Date, have: HandedPick[] = []): HandedPick[] {
  const open = games.filter((g) => /^(pre|fut)$/i.test(g.state) && Date.parse(g.startUtc) > now.getTime() && easternDate(g.startUtc) === date);
  const gameFor = (team: string, opp: string): GameRef | undefined =>
    open.find((g) => {
      const a = normalizeTeam(g.away);
      const h = normalizeTeam(g.home);
      return (a === team && h === opp) || (a === opp && h === team);
    });
  const taken = new Set(have.filter((p) => p.sport === "nhl").map((p) => `${fullNameKey(p.player)}|${p.market}|${p.line}`));
  const out = new Map<string, HandedPick>();
  for (const o of offers) {
    const market = WIDE_NHL_MARKETS[o.marketName];
    if (!market || o.side !== "over") continue;
    const hr = hrRungAt(o, LINE);
    if (!hr?.sid) continue;
    if (taken.has(`${fullNameKey(o.fullName)}|${market}|${LINE}`)) continue;
    const game = gameFor(o.team, o.opponent);
    if (!game) continue;
    const id = `${date}-w-nhl-${game.id}-${slug(o.key)}-${market}-${LINE}`;
    if (out.has(id)) continue;
    const streak = o.line === LINE && o.recent && o.recent.games > 0 && o.recent.hits === o.recent.games ? o.recent.games : undefined;
    out.set(id, {
      id,
      createdAt: now.toISOString(),
      gameStart: game.startUtc,
      gameId: game.id,
      sport: "nhl",
      kind: "streak",
      player: o.fullName,
      team: o.team,
      opponent: o.opponent,
      market,
      line: LINE,
      side: "over",
      modelProb: implied(hr.american),
      limitOdds: hr.american,
      mean: LINE,
      price: hr.american,
      book: "Hard Rock",
      sid: hr.sid,
      url: hardRockUrl([hr.sid]),
      ...(streak ? { streak } : {}),
      ...(o.teamName ? { teamName: o.teamName } : {}),
      ...(o.home != null ? { home: o.home } : {}),
      note: "Hard Rock line from the wider NHL pool (not on a streak list).",
    });
  }
  return [...out.values()];
}
