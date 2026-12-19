import { bandAt } from '../data/band-plan';
import { Demantelement, EQUIP_SHORT, EquipType, OPERATEURS, RAISON_LABEL, totalEquipements, typesOf } from '../models';

export interface StatFilter { from: string; to: string; operateur: string; type: string; zone: string }
export const NO_FILTER: StatFilter = { from: '', to: '', operateur: '', type: '', zone: '' };

export function applyFilter(list: Demantelement[], f: StatFilter): Demantelement[] {
  return list.filter((d) =>
    (!f.from || d.faitLe >= f.from) && (!f.to || d.faitLe <= f.to) && (!f.zone || d.zone === f.zone) &&
    (!f.operateur || d.operateurs.includes(f.operateur)) && (!f.type || d.equipements.some((e) => typesOf(e).includes(f.type as EquipType))));
}

export interface Count { name: string; value: number }
export interface Stats {
  pv: number;
  equipements: number;
  zones: number;
  operateurs: number;
  eteints: number;
  actifs: number;
  derniere: string;
  parMois: { ym: string; pv: number; equip: number }[];
  parZone: { name: string; pv: number; equip: number }[];
  parType: Count[];
  parOperateur: Count[];
  parRaison: Count[];
  parSecteur: Count[];
  parJour: Count[];
  parBande: Count[];
  recidives: { name: string; n: number }[];
  puissanceMoyW: number | null;
  hauteurMoy: number | null;
  moyenneMois: number;
}

const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const inc = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const top = (m: Map<string, number>): Count[] => [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
const toW = (v: number, u: string) => (u === 'W' ? v : u === 'mW' ? v / 1000 : Math.pow(10, (v - 30) / 10));

export const ym = (iso: string) => iso.slice(0, 7);
export function monthLabel(s: string): string {
  const [y, m] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' }).replace('.', '');
}

export function computeStats(list: Demantelement[]): Stats {
  const zone = new Map<string, { pv: number; equip: number }>();
  const mois = new Map<string, { pv: number; equip: number }>();
  const type = new Map<string, number>();
  const op = new Map<string, number>();
  const rs = new Map<string, number>();
  const sec = new Map<string, number>();
  const jour = new Map<string, number>(JOURS.map((j) => [j, 0]));
  const bande = new Map<string, number>();
  const soc = new Map<string, number>();
  const socName = new Map<string, string>();
  let actifs = 0;
  let eteints = 0;
  let pSum = 0;
  let pN = 0;
  let hSum = 0;
  let hN = 0;
  for (const d of list) {
    const n = totalEquipements(d);
    const z = zone.get(d.zone || 'Zone non renseignée') ?? { pv: 0, equip: 0 };
    z.pv++; z.equip += n; zone.set(d.zone || 'Zone non renseignée', z);
    const mm = mois.get(ym(d.faitLe)) ?? { pv: 0, equip: 0 };
    mm.pv++; mm.equip += n; mois.set(ym(d.faitLe), mm);
    d.operateurs.forEach((o) => inc(op, o));
    if (d.operateurAutre.trim()) inc(op, d.operateurAutre.trim());
    d.raisons.forEach((r) => inc(rs, RAISON_LABEL[r]));
    inc(sec, d.secteur || 'Non renseigné');
    const wd = new Date(d.faitLe + 'T12:00:00Z').getUTCDay();
    if (!Number.isNaN(wd)) inc(jour, JOURS[wd]);
    if (d.raisonSociale.trim()) { const k = d.raisonSociale.trim().replace(/\s+/g, ' '); const key = k.toLowerCase(); if (!socName.has(key)) socName.set(key, k); inc(soc, key); }
    for (const e of d.equipements) {
      for (const t of typesOf(e)) inc(type, EQUIP_SHORT[t], e.nombre || 1);
      if (e.statut === 'ACTIF') actifs += e.nombre || 1; else eteints += e.nombre || 1;
      if (e.puissance !== null) { pSum += toW(e.puissance, e.puissanceUnit); pN++; }
      if (e.hauteur !== null) { hSum += e.hauteur; hN++; }
      for (const f of e.freqMHz) inc(bande, bandAt(f)?.name ?? 'Hors plan de référence');
    }
  }
  const months = [...mois.keys()].sort();
  const parMois: Stats['parMois'] = [];
  if (months.length) {
    let [y, m] = months[0].split('-').map(Number);
    const [ey, em] = months[months.length - 1].split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      parMois.push({ ym: k, ...(mois.get(k) ?? { pv: 0, equip: 0 }) });
      m++; if (m > 12) { m = 1; y++; }
    }
  }
  const ops = new Set<string>();
  list.forEach((d) => { d.operateurs.forEach((o) => ops.add(o)); if (d.operateurAutre.trim()) ops.add(d.operateurAutre.trim()); });
  return {
    pv: list.length, equipements: list.reduce((s, d) => s + totalEquipements(d), 0), zones: new Set(list.map((d) => d.zone).filter(Boolean)).size, operateurs: ops.size, eteints, actifs,
    derniere: list.map((d) => d.faitLe).sort().pop() ?? '', parMois,
    parZone: [...zone.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.pv - a.pv || b.equip - a.equip),
    parType: top(type), parOperateur: top(op).sort((a, b) => b.value - a.value || OPERATEURS.indexOf(a.name as never) - OPERATEURS.indexOf(b.name as never)), parRaison: top(rs), parSecteur: top(sec),
    parJour: [...jour.entries()].map(([name, value]) => ({ name, value })), parBande: top(bande),
    recidives: [...soc.entries()].filter(([, n]) => n >= 2).map(([name, n]) => ({ name: socName.get(name) ?? name, n })).sort((a, b) => b.n - a.n),
    puissanceMoyW: pN ? pSum / pN : null, hauteurMoy: hN ? hSum / hN : null, moyenneMois: parMois.length ? list.length / parMois.length : 0,
  };
}
