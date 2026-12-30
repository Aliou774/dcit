import { Demantelement, RAISON_LABEL, Raison, totalEquipements } from '../models';
import { distKm, nearestZone, zoneCentre } from './geo';
import { Stats, computeStats, ym } from './stats';

/**
 * Prévisions fondées sur l'historique des démantèlements enregistrés (modèles statistiques, exécutés dans le navigateur) :
 *  - tendance mensuelle : lissage exponentiel de Holt (niveau + pente) avec intervalle d'incertitude ;
 *  - risque par zone : activité récente pondérée (demi-vie 90 jours), évolution sur 90 jours et densité des zones voisines ;
 *  - points chauds : estimation de densité par noyau gaussien (KDE) sur une grille d'environ 550 m ;
 *  - mois atypiques : écart robuste (médiane / MAD).
 * Plus l'historique est riche, plus les prévisions sont fiables ; un indicateur de confiance l'affiche.
 */
export interface ForecastPoint { ym: string; value: number; low: number; high: number }
export interface ZoneRisk {
  zone: string;
  score: number;
  niveau: 'Critique' | 'Élevé' | 'Modéré' | 'Faible';
  total: number;
  recent: number;
  precedent: number;
  tendance: 'hausse' | 'baisse' | 'stable' | 'nouvelle';
  prochain30: number;
  lat: number | null;
  lon: number | null;
  raison: string;
}
export interface Hotspot { lat: number; lon: number; radiusM: number; score: number; zone: string; connu: boolean; poids: number }
export interface Prediction {
  confiance: 'Très faible' | 'Faible' | 'Moyenne' | 'Bonne';
  nbPv: number;
  suffisant: boolean;
  forecast: ForecastPoint[];
  historique: { ym: string; value: number }[];
  methode: string;
  zones: ZoneRisk[];
  hotspots: Hotspot[];
  mois_atypiques: { ym: string; value: number }[];
  recommandations: string[];
  prochainMois: number;
}

const DAY = 86400000;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const nextYm = (s: string, k: number) => { let [y, m] = s.split('-').map(Number); m += k; while (m > 12) { m -= 12; y++; } return `${y}-${String(m).padStart(2, '0')}`; };

function holt(y: number[], h: number): { f: number[]; sd: number } {
  if (y.length < 4) { const m = y.reduce((s, v) => s + v, 0) / Math.max(1, y.length); return { f: new Array(h).fill(m), sd: Math.sqrt(Math.max(m, 0.5)) }; }
  const a = 0.5;
  const b = 0.25;
  let l = y[0];
  let t = (y[Math.min(3, y.length - 1)] - y[0]) / Math.min(3, y.length - 1);
  const err: number[] = [];
  for (let i = 1; i < y.length; i++) {
    const fc = l + t;
    err.push(y[i] - fc);
    const ln = a * y[i] + (1 - a) * (l + t);
    t = b * (ln - l) + (1 - b) * t;
    l = ln;
  }
  const sd = Math.sqrt(err.reduce((s, e) => s + e * e, 0) / Math.max(1, err.length));
  return { f: Array.from({ length: h }, (_, i) => Math.max(0, l + (i + 1) * t * 0.8)), sd };
}

export function predict(list: Demantelement[], today = new Date()): Prediction {
  const st: Stats = computeStats(list);
  const n = list.length;
  const confiance = n < 5 ? 'Très faible' : n < 15 ? 'Faible' : n < 40 ? 'Moyenne' : 'Bonne';
  const hist = st.parMois.map((m) => ({ ym: m.ym, value: m.equip }));
  const nowYm = today.toISOString().slice(0, 7);
  // compléter jusqu'au mois courant
  if (hist.length) { let k = hist[hist.length - 1].ym; while (k < nowYm) { k = nextYm(k, 1); hist.push({ ym: k, value: 0 }); } }
  const { f, sd } = holt(hist.map((h) => h.value), 3);
  const last = hist.length ? hist[hist.length - 1].ym : nowYm;
  const forecast: ForecastPoint[] = f.map((v, i) => ({ ym: nextYm(last, i + 1), value: Math.round(v * 10) / 10, low: Math.max(0, Math.round((v - 1.28 * sd) * 10) / 10), high: Math.round((v + 1.28 * sd) * 10) / 10 }));

  // mois atypiques
  const vals = hist.map((h) => h.value);
  const med = median(vals);
  const mad = median(vals.map((v) => Math.abs(v - med))) * 1.4826 || 1;
  const atyp = hist.length >= 5 ? hist.filter((h) => (h.value - med) / mad > 2.5) : [];

  // risque par zone
  const t0 = today.getTime();
  const byZone = new Map<string, Demantelement[]>();
  for (const d of list) (byZone.get(d.zone || 'Zone non renseignée') ?? byZone.set(d.zone || 'Zone non renseignée', []).get(d.zone || 'Zone non renseignée')!).push(d);
  const pos = (z: string, items: Demantelement[]): [number | null, number | null] => {
    const g = items.filter((d) => d.lat !== null && d.lon !== null);
    if (g.length) return [g.reduce((s, d) => s + (d.lat as number), 0) / g.length, g.reduce((s, d) => s + (d.lon as number), 0) / g.length];
    const c = zoneCentre(z);
    return c ? [c[0], c[1]] : [null, null];
  };
  const raw: (ZoneRisk & { r: number })[] = [];
  for (const [zone, items] of byZone) {
    let w = 0;
    let rec = 0;
    let prev = 0;
    let total = 0;
    for (const d of items) {
      const e = totalEquipements(d);
      const age = (t0 - new Date(d.faitLe + 'T12:00:00Z').getTime()) / DAY;
      w += e * Math.pow(0.5, Math.max(0, age) / 90);
      total += e;
      if (age <= 90) rec += e; else if (age <= 180) prev += e;
    }
    const [la, lo] = pos(zone, items);
    let dens = 0;
    if (la !== null && lo !== null) {
      for (const d of list) {
        if (d.lat === null || d.lon === null || (d.zone || 'Zone non renseignée') === zone) continue;
        const k = distKm(la, lo, d.lat, d.lon);
        if (k < 3) dens += totalEquipements(d) * Math.exp(-(k * k) / (2 * 1.2 * 1.2)) * 0.5;
      }
    }
    const tendance: ZoneRisk['tendance'] = prev === 0 && rec > 0 && total === rec ? 'nouvelle' : rec > prev * 1.25 + 0.5 ? 'hausse' : rec < prev * 0.75 - 0.5 ? 'baisse' : 'stable';
    const r = w + 0.6 * dens + (tendance === 'hausse' ? 0.8 * Math.max(1, rec) : 0);
    const reasons = new Map<string, number>();
    items.forEach((d) => d.raisons.forEach((x) => reasons.set(x, (reasons.get(x) ?? 0) + 1)));
    const topR = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    raw.push({ zone, score: 0, niveau: 'Faible', total, recent: rec, precedent: prev, tendance, prochain30: 0, lat: la, lon: lo, raison: topR ? `Cause principale : ${RAISON_LABEL[topR as Raison] ?? topR}` : '', r });
  }
  const maxR = Math.max(1e-9, ...raw.map((z) => z.r));
  const sumR = raw.reduce((s, z) => s + z.r, 0) || 1;
  const nextMonth = forecast[0]?.value ?? 0;
  const zones = raw
    .map((z) => {
      const score = Math.round((z.r / maxR) * 100);
      const { r: _r, ...rest } = z;
      void _r;
      return { ...rest, score, niveau: (score >= 75 ? 'Critique' : score >= 50 ? 'Élevé' : score >= 25 ? 'Modéré' : 'Faible') as ZoneRisk['niveau'], prochain30: Math.round((nextMonth * z.r) / sumR * 10) / 10 };
    })
    .sort((a, b) => b.score - a.score);

  // points chauds (KDE)
  const pts = list.filter((d) => d.lat !== null && d.lon !== null);
  const hotspots: Hotspot[] = [];
  if (pts.length >= 3) {
    const lats = pts.map((d) => d.lat as number);
    const lons = pts.map((d) => d.lon as number);
    const pad = 0.02;
    const step = 0.005;
    const cells: { lat: number; lon: number; v: number }[] = [];
    for (let la = Math.min(...lats) - pad; la <= Math.max(...lats) + pad; la += step) {
      for (let lo = Math.min(...lons) - pad; lo <= Math.max(...lons) + pad; lo += step) {
        let v = 0;
        for (const d of pts) {
          const k = distKm(la, lo, d.lat as number, d.lon as number);
          if (k > 4) continue;
          const age = (t0 - new Date(d.faitLe + 'T12:00:00Z').getTime()) / DAY;
          v += totalEquipements(d) * Math.exp(-(k * k) / (2 * 1.1 * 1.1)) * Math.pow(0.5, Math.max(0, age) / 180);
        }
        if (v > 0) cells.push({ lat: la, lon: lo, v });
      }
    }
    cells.sort((a, b) => b.v - a.v);
    const vmax = cells[0]?.v ?? 1;
    for (const c of cells) {
      if (c.v < 0.3 * vmax || hotspots.length >= 8) break;
      if (hotspots.some((h) => distKm(h.lat, h.lon, c.lat, c.lon) < 1.6)) continue;
      const near = pts.reduce((s, d) => s + (distKm(c.lat, c.lon, d.lat as number, d.lon as number) < 1.2 ? totalEquipements(d) : 0), 0);
      const connu = pts.some((d) => distKm(c.lat, c.lon, d.lat as number, d.lon as number) < 0.35);
      hotspots.push({ lat: c.lat, lon: c.lon, radiusM: 450 + Math.round((c.v / vmax) * 650), score: Math.round((c.v / vmax) * 100), zone: nearestZone(c.lat, c.lon)?.name ?? '', connu, poids: near });
    }
  }

  // recommandations
  const rec: string[] = [];
  const tz = zones[0];
  if (tz) rec.push(`Zone prioritaire : ${tz.zone} (indice de risque ${tz.score}/100, ${tz.total} équipement(s) démantelé(s), tendance ${tz.tendance}). Programmer des patrouilles de détection dans ce secteur.`);
  const hausse = zones.filter((z) => z.tendance === 'hausse' || z.tendance === 'nouvelle').slice(0, 3);
  if (hausse.length) rec.push(`Zones en progression sur les 90 derniers jours : ${hausse.map((z) => z.zone).join(', ')}. Les renforcer avant qu'elles ne deviennent des foyers durables.`);
  const ext = hotspots.filter((h) => !h.connu).slice(0, 3);
  if (ext.length) rec.push(`Extension probable autour de ${[...new Set(ext.map((h) => h.zone))].join(', ')} : aucun démantèlement n'y est enregistré, mais la densité des zones voisines y est élevée. À inspecter en priorité.`);
  if (st.parRaison[0]?.name.startsWith('Défaut')) rec.push(`La cause la plus citée est « ${st.parRaison[0].name} » (${st.parRaison[0].value} fois) : signaler aux opérateurs concernés les bâtiments à couverture insuffisante, car la demande de répéteurs illicites naît d'un manque de couverture.`);
  if (st.parSecteur[0] && st.parSecteur[0].name !== 'Non renseigné') rec.push(`Le secteur « ${st.parSecteur[0].name} » concentre le plus de cas : cibler une campagne de sensibilisation sur ces établissements.`);
  if (st.recidives.length) rec.push(`${st.recidives.length} utilisateur(s) apparaissent plusieurs fois (${st.recidives.slice(0, 2).map((r) => r.name).join(', ')}) : prévoir un contrôle de suivi.`);
  if (atyp.length) rec.push(`Mois atypique(s) : ${atyp.map((a) => a.ym).join(', ')} (activité nettement supérieure à la normale). Vérifier s'il s'agit d'une opération groupée ou d'un événement ponctuel.`);
  if (confiance === 'Très faible' || confiance === 'Faible') rec.push(`L'historique est encore court (${n} PV) : les prévisions sont indicatives et s'affineront à mesure que de nouveaux PV seront enregistrés.`);

  return { confiance, nbPv: n, suffisant: n >= 3, forecast, historique: hist, methode: 'Lissage exponentiel de Holt, indice de risque par zone et estimation de densité (KDE)', zones, hotspots, mois_atypiques: atyp, recommandations: rec, prochainMois: nextMonth };
}
export { ym };
