import { lookupByName } from "../data/names";
import type { RecentFile, RecentGame } from "../engine/gamelog";
import type { GapStat } from "../engine/gap";
import type { WeatherFile } from "../engine/weather";

const stores: Record<string, Map<string, RecentGame[]>> = { nba: new Map(), nhl: new Map(), nfl: new Map() };
let gaps = new Map<string, GapStat[]>();

export const setRecent = (j: RecentFile | null, sport = "nba"): void => { stores[sport] = new Map(Object.entries(j?.players ?? {})); };
export const recentFor = (name: string, sport = "nba"): RecentGame[] | undefined => (stores[sport] ? lookupByName(stores[sport]!, name) : undefined);
export const setGaps = (g: Map<string, GapStat[]>): void => { gaps = g; };
export const gapsFor = (sport: string): GapStat[] | undefined => gaps.get(sport);

let weather: WeatherFile | null = null;
export const setWeather = (w: WeatherFile | null): void => { weather = w; };
export const weatherFile = (): WeatherFile | null => weather;
