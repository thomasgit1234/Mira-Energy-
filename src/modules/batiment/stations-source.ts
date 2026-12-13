// Stations météo d'OPERAT (référentiel V9.0, onglet 6). SEUL fichier qui connaît ce format. Lecture : serveur uniquement.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "@/lib/csv";

export type Station = { code: string; department: string; name: string; altitudeM: number | null; zone: string };

export const STATIONS_FILE = join("data", "referentiels", "operat", "stations_meteo_OPERAT_v9.0.csv");

export function parseStations(text: string): Station[] {
  const stations = parseCsv(text, ";").map((r) => ({
    code: r.code_station ?? "", department: r.departement ?? "", name: r.nom_station ?? "",
    altitudeM: /^\d+$/.test(r.altitude_m ?? "") ? Number(r.altitude_m) : null, zone: r.zone_climatique ?? "",
  }));
  const bad = stations.find((s) => !/^\d{8}$/.test(s.code));
  if (stations.length === 0 || bad) throw new Error(`Référentiel des stations OPERAT illisible${bad ? ` (code « ${bad.code} »)` : ""}.`);
  return stations;
}

export const readStations = (file = STATIONS_FILE) => parseStations(readFileSync(file, "utf8"));
