/** Each team's main color for the chart bars, keyed by sport then ESPN's short team code. Display only. */
const NBA = "ATL E03A3E BOS 007A33 BKN 444444 CHA 00788C CHI CE1141 CLE 860038 DAL 00538C DEN FEC524 DET C8102E GS 1D428A HOU CE1141 IND FDBB30 LAC C8102E LAL 552583 MEM 5D76A9 MIA 98002E MIL 00471B MIN 236192 NO 85714D NY 006BB6 OKC 007AC1 ORL 0077C0 PHI 006BB6 PHX E56020 POR E03A3E SAC 5A2D81 SA 8A8D8F TOR CE1141 UTAH 4B2E83 WSH 002B5C";
const NHL = "ANA F47A38 BOS FFB81C BUF 003087 CGY C8102E CAR CC0000 CHI CF0A2C COL 6F263D CBJ 002654 DAL 006847 DET CE1126 EDM FF4C00 FLA C8102E LA A2AAAD MIN 154734 MTL AF1E2D NSH FFB81C NJ CE1126 NYI 00539B NYR 0038A8 OTT C52032 PHI F74902 PIT FCB514 SJ 006D75 SEA 99D9D9 STL 002F87 TB 002868 TOR 00205B UTAH 71AFE5 VAN 00205B VGK B4975A WPG 041E42 WSH C8102E";
const NFL = "ARI 97233F ATL A71930 BAL 241773 BUF 00338D CAR 0085CA CHI E64100 CIN FB4F14 CLE FF3C00 DAL 003594 DEN FB4F14 DET 0076B6 GB 203731 HOU 03202F IND 002C5F JAX 006778 KC E31837 LV A5ACAF LAC 0080C6 LAR 003594 MIA 008E97 MIN 4F2683 NE 002244 NO D3BC8D NYG 0B2265 NYJ 125740 PHI 004C54 PIT FFB612 SF AA0000 SEA 69BE28 TB D50A0A TEN 4B92DB WSH 5A1414";
const table = (s: string): Record<string, string> => { const t = s.split(" "); const o: Record<string, string> = {}; for (let i = 0; i < t.length; i += 2) o[t[i]!] = `#${t[i + 1]}`; return o; };
export const TEAM_COLORS: Record<string, Record<string, string>> = { nba: table(NBA), nhl: table(NHL), nfl: table(NFL) };

/** A team's color, or undefined for a code we do not know. */
export const teamColor = (sport: string, code?: string): string | undefined => (code ? TEAM_COLORS[sport]?.[code.toUpperCase()] : undefined);

/** Mix a #rrggbb color with white: a = 1 keeps the color, 0 is white. */
export function tint(hex: string, a: number): string {
  const n = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * a + 255 * (1 - a)).toString(16).padStart(2, "0");
  return `#${n(1)}${n(3)}${n(5)}`;
}
