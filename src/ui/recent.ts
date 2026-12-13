import { lookupByName } from "../data/names";
import type { RecentFile, RecentGame } from "../engine/gamelog";
import type { GapStat } from "../engine/gap";
import type { WeatherFile } from "../engine/weather";

let players = new Map<string, RecentGame[]>();
let gaps = new Map<string, GapStat[]>();

export const setRecent = (j: RecentFile | null): void => { players = new Map(Object.entries(j?.players ?? {})); };
export const recentFor = (name: string): RecentGame[] | undefined => lookupByName(players, name);
export const setGaps = (g: Map<string, GapStat[]>): void => { gaps = g; };
export const gapsFor = (sport: string): GapStat[] | undefined => gaps.get(sport);

let weather: WeatherFile | null = null;
export const setWeather = (w: WeatherFile | null): void => { weather = w; };
export const weatherFile = (): WeatherFile | null => weather;
