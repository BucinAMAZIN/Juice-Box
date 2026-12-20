import type { Sport } from "../core/potd";

export type PickKind = "potd" | "lean" | "alt" | "ticket" | "streak";
export type NhlMarket = "sog" | "points" | "goals" | "assists";
/** Basketball markets. "pra" is points + rebounds + assists, "pr" points + rebounds, and so on. */
export type NbaMarket = "points" | "rebounds" | "assists" | "threes" | "pr" | "pa" | "ra" | "pra";
/** Football markets. "rushRecYds" is rushing plus receiving yards. */
export type NflMarket = "passYds" | "rushYds" | "recYds" | "receptions" | "rushRecYds";
/** Football touchdown markets: passing touchdowns, and anytime touchdown scorer (rushing + receiving, line 0.5). */
export type NflTdMarket = "passTds" | "tds";
/**
 * Prop types added Dec 20 on Jasen's word ("We should allow all props"): every Hard Rock player prop Linemate prices that a
 * free box score can grade. NBA steals, steals + blocks ("stocks") and double-double ("dd"); NFL rushing attempts, passing
 * attempts and completions, interceptions thrown, kicking points, field goals and extra points made; NHL goalie saves.
 */
export type NbaExtraMarket = "steals" | "stocks" | "dd";
export type NflExtraMarket = "rushAtt" | "passAtt" | "passCmp" | "ints" | "kickPts" | "fgm" | "xpm";
export type NhlExtraMarket = "saves";
export type ExtraMarket = NbaExtraMarket | NflExtraMarket | NhlExtraMarket;
export type PickMarket = NhlMarket | NbaMarket | NflMarket | NflTdMarket | ExtraMarket;
export type PickOutcome = "win" | "loss" | "push";

/** A pick the engine hands out. Frozen when written to the day file. */
export interface HandedPick {
  id: string;
  createdAt: string;
  gameStart: string;
  gameId: number;
  sport: Sport;
  kind: PickKind;
  player: string;
  team: string;
  opponent: string;
  market: PickMarket;
  /** Half-point line, for example 3.5. The pick is always the over, which is the same as "4+". */
  line: number;
  side: "over";
  modelProb: number;
  /** Worst American price worth taking. At a shorter price the bet has no edge by the model. */
  limitOdds: number;
  /** Projected count the probability came from. */
  mean: number;
  ticketId?: string;
  /** Best price Linemate listed for this exact line when the pick was made, and the book offering it. */
  price?: number;
  book?: string;
  /** Model probability minus the price's implied probability. */
  edge?: number;
  /** Streak picks only: straight games the player has gone over this line, the team name, and the Hard Rock link. */
  streak?: number;
  /** On Fire picks: hits over the last 3, 5, 10 and 20 games on this line, from our own game logs (keys "3", "5", "10", "20"). */
  hot?: Record<string, { games: number; hits: number }>;
  teamName?: string;
  url?: string;
  sid?: string;
  /** Streak picks: at home, alternate line, head-to-head and home/away records, and the average over the streak. */
  home?: boolean;
  alt?: boolean;
  h2h?: { games: number; hits: number };
  split?: { games: number; hits: number };
  avg?: number;
  /** Streak picks: season average for this stat when saved, and why the row is being watched for a break. Record only. */
  seasonAvg?: number;
  watch?: "nhl" | "hot";
  /** Streak picks: Hard Rock's under price at the same line when the pick was listed. Record only. */
  underPrice?: number;
  note: string;
}

export interface HandedTicket {
  id: string;
  legIds: string[];
  /** Product of the leg probabilities. */
  jointProb: number;
  /** Take the ticket only if the book pays at least this price. */
  minAmerican: number;
  /** Combined price from the listed leg prices, when every leg had one. */
  priced?: number;
  note: string;
}

export interface DayFile {
  date: string;
  generatedAt: string;
  modelVersion: string;
  picks: HandedPick[];
  tickets: HandedTicket[];
  /** Why there is no play of the day or no picks, in plain words. */
  notes: string[];
}

export interface GradedPick {
  pickId: string;
  actual: number;
  outcome: PickOutcome;
  /** Profit in units at the limit price, as a stand-in for the price you took. */
  profitAtLimit: number;
}

export interface DayGrades {
  date: string;
  gradedAt: string;
  grades: GradedPick[];
}
