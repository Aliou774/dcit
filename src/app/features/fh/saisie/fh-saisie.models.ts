/** Colonnes du fichier Excel de compilation (feuille « FH CONTROLEES »), dans l'ordre. Les trois dernières sont propres à la plateforme. */
export interface SaisieCol { key: keyof SaisieRow; header: string; width: number; type?: 'text' | 'number' | 'date' | 'area' }

/** Une ligne du fichier de compilation = une liaison A → B (le site A est répété sur chaque ligne). */
export interface SaisieRow {
  id: string;
  n: number;
  region: string;
  siteIdA: string;
  nomA: string;
  communeA: string;
  longitude: string;
  latitude: string;
  asml: string;
  siteIdB: string;
  nomB: string;
  communeB: string;
  tx: string;
  rx: string;
  debit: string;
  largeurBande: string;
  equipement: string;
  antenne: string;
  dateControle: string;
  supports: string;
  technologies: string;
  commentaires: string;
  operateur: string;
  agent: string;
  representant: string;
}

export const SAISIE_COLS: SaisieCol[] = [
  { key: 'n', header: 'N°', width: 6 },
  { key: 'region', header: 'Régions', width: 14 },
  { key: 'siteIdA', header: 'Site_ID A', width: 14 },
  { key: 'nomA', header: 'Nom_Site  Emission', width: 22 },
  { key: 'communeA', header: 'Commune', width: 16 },
  { key: 'longitude', header: 'Longitude', width: 14 },
  { key: 'latitude', header: 'Latitude', width: 14 },
  { key: 'asml', header: 'ASML (m)', width: 10, type: 'number' },
  { key: 'siteIdB', header: 'Site_ID B', width: 14 },
  { key: 'nomB', header: 'Nom_Site Réception', width: 22 },
  { key: 'communeB', header: 'Commune', width: 16 },
  { key: 'tx', header: 'Tx (MHz)', width: 11, type: 'number' },
  { key: 'rx', header: 'Rx (MHz)', width: 11, type: 'number' },
  { key: 'debit', header: 'Débit Configuré (s) (Mbit/s)', width: 14, type: 'number' },
  { key: 'largeurBande', header: 'Largeur de Bande (MHz)', width: 12, type: 'number' },
  { key: 'equipement', header: 'Caractéristiques de l’équipement', width: 30, type: 'area' },
  { key: 'antenne', header: 'Caractéristiques de l’Antenne', width: 30, type: 'area' },
  { key: 'dateControle', header: 'Date du Contrôle', width: 14, type: 'date' },
  { key: 'supports', header: 'Supports trasmissions additionnels', width: 20 },
  { key: 'technologies', header: 'Technologies disponibles', width: 16 },
  { key: 'commentaires', header: 'Commentaires', width: 28, type: 'area' },
  { key: 'operateur', header: 'Opérateur', width: 16 },
  { key: 'agent', header: 'Agent ARTP', width: 20 },
  { key: 'representant', header: 'Représentant de l’opérateur', width: 22 },
];

/** Liaison vers un site B (une ligne du tableau « Extrémités » de la fiche). */
export interface LiaisonB {
  id: string;
  siteIdB: string; nomB: string; communeB: string;
  tx: string; rx: string; debit: string; largeurBande: string;
  eqMarque: string; eqModele: string; eqPuissance: string;
  anMarque: string; anModele: string; anHauteur: string; anGain: string; anAzimut: string; anPol: string;
}
export type LiaisonKey = Exclude<keyof LiaisonB, 'id'>;

export type Support = 'FIBRE OPTIQUE' | 'VSAT' | 'BLR';
export const SUPPORTS: Support[] = ['FIBRE OPTIQUE', 'VSAT', 'BLR'];
export const TECHNOS = ['2G', '3G', '4G', '5G'] as const;
export const OPERATEURS = ['YAS', 'ORANGE', 'EXPRESSO', 'SÉNÉGAL NUMÉRIQUE'] as const;

/** Fiche de contrôle : un site A et l'ensemble des sites B auxquels il est relié, avec les signatures. */
export interface Fiche {
  id: string;
  createdAt: string;
  operateur: string;
  region: string;
  dateControle: string;
  lieu: string;
  siteIdA: string; nomA: string; communeA: string; adresse: string;
  longitude: string; latitude: string; asml: string;
  supports: Support[];
  technologies: string[];
  commentaires: string;
  agentNom: string; agentSig: string;
  repNom: string; repSig: string;
  liaisons: LiaisonB[];
}

export const emptyLiaison = (): LiaisonB => ({
  id: crypto.randomUUID(), siteIdB: '', nomB: '', communeB: '', tx: '', rx: '', debit: '', largeurBande: '',
  eqMarque: '', eqModele: '', eqPuissance: '', anMarque: '', anModele: '', anHauteur: '', anGain: '', anAzimut: '', anPol: '',
});

export const emptyFiche = (base?: Partial<Fiche>): Fiche => ({
  id: crypto.randomUUID(), createdAt: '', operateur: base?.operateur ?? '', region: base?.region ?? '',
  dateControle: base?.dateControle ?? '', lieu: base?.lieu ?? '',
  siteIdA: '', nomA: '', communeA: '', adresse: '', longitude: '', latitude: '', asml: '',
  supports: [], technologies: [], commentaires: '',
  agentNom: base?.agentNom ?? '', agentSig: base?.agentSig ?? '', repNom: '', repSig: '',
  liaisons: [emptyLiaison()],
});

export const liaisonBlank = (l: LiaisonB) => !(l.siteIdB || l.nomB || l.tx || l.rx || l.debit || l.largeurBande || l.eqMarque || l.eqModele || l.eqPuissance || l.anMarque || l.anModele || l.anHauteur || l.anAzimut);
export const ficheBlank = (f: Fiche) => !(f.siteIdA || f.nomA || f.longitude || f.latitude || f.commentaires) && f.liaisons.every(liaisonBlank);
/** Une fiche enregistrable désigne au moins un site A. */
export const ficheValide = (f: Fiche) => !!(f.siteIdA.trim() || f.nomA.trim());

// ---- Conversions fiche <-> lignes du fichier de compilation ----------------------------------

const equipText = (l: LiaisonB) => `Marque: ${l.eqMarque}\nModèle: ${l.eqModele}\nP(dBm) :${l.eqPuissance}`;
const antText = (l: LiaisonB) => `Marque: ${l.anMarque}\nModèle: ${l.anModele}\n${l.anGain ? `Gain(dBi): ${l.anGain}\n` : ''}Hauteur(m): ${l.anHauteur}\nAzimut(°): ${l.anAzimut}\nPOL: ${l.anPol}`;

function field(text: string, label: RegExp): string {
  for (const ln of text.split(/\r?\n/)) {
    const m = new RegExp(`^\\s*${label.source}\\s*:?\\s*(.*)$`, 'i').exec(ln);
    if (m) return m[1].replace(/^\/+$/, '').trim();
  }
  return '';
}

/** Lignes d'un fichier de compilation : le site A est répété ; le N° n'est renseigné qu'à la première fréquence d'une liaison. */
export function fichesToRows(fiches: Fiche[]): SaisieRow[] {
  const out: SaisieRow[] = [];
  let n = 0;
  for (const f of fiches) {
    let prev = '';
    for (const l of f.liaisons.filter((x) => !liaisonBlank(x))) {
      const key = `${l.siteIdB}|${l.nomB}`;
      const cont = key === prev && !!prev;
      prev = key;
      if (!cont) n++;
      out.push({
        id: crypto.randomUUID(), n: cont ? 0 : n, region: f.region, siteIdA: f.siteIdA, nomA: f.nomA, communeA: f.communeA,
        longitude: f.longitude, latitude: f.latitude, asml: f.asml, siteIdB: l.siteIdB, nomB: l.nomB, communeB: l.communeB,
        tx: l.tx, rx: l.rx, debit: l.debit, largeurBande: l.largeurBande, equipement: equipText(l), antenne: antText(l),
        dateControle: f.dateControle, supports: f.supports.join('/'), technologies: f.technologies.join('/'), commentaires: f.commentaires,
        operateur: f.operateur, agent: f.agentNom, representant: f.repNom,
      });
    }
  }
  return out;
}

/** Regroupe les lignes (fichier importé, anciennes saisies) par site A : une fiche par site, une liaison par ligne. */
export function rowsToFiches(rows: SaisieRow[], operateurDefaut = ''): Fiche[] {
  const map = new Map<string, Fiche>();
  for (const r of rows) {
    const k = `${r.siteIdA.trim()}|${r.nomA.trim()}`.toLowerCase();
    let f = map.get(k);
    if (!f) {
      const s = r.supports.toLowerCase();
      f = {
        ...emptyFiche(), id: crypto.randomUUID(), createdAt: new Date().toISOString(), operateur: r.operateur || operateurDefaut, region: r.region,
        dateControle: r.dateControle, siteIdA: r.siteIdA, nomA: r.nomA, communeA: r.communeA, longitude: r.longitude, latitude: r.latitude, asml: r.asml,
        supports: [s.includes('fibre') ? 'FIBRE OPTIQUE' : '', s.includes('vsat') ? 'VSAT' : '', s.includes('blr') ? 'BLR' : ''].filter(Boolean) as Support[],
        technologies: TECHNOS.filter((t) => r.technologies.toUpperCase().includes(t)), commentaires: r.commentaires,
        agentNom: r.agent, repNom: r.representant, liaisons: [],
      };
      map.set(k, f);
    }
    const eq = r.equipement, an = r.antenne;
    f.liaisons.push({
      id: crypto.randomUUID(), siteIdB: r.siteIdB, nomB: r.nomB, communeB: r.communeB, tx: r.tx, rx: r.rx, debit: r.debit, largeurBande: r.largeurBande,
      eqMarque: field(eq, /marque/), eqModele: field(eq, /mod[eè]le/), eqPuissance: field(eq, /p\s*\(dbm\)/),
      anMarque: field(an, /marque/), anModele: field(an, /mod[eè]le/), anHauteur: field(an, /hauteur(?:\s*\(m\))?/), anGain: field(an, /gain(?:\s*\(dbi\))?/),
      anAzimut: field(an, /azimut(?:\s*\(°\))?/), anPol: field(an, /pol/),
    });
  }
  return [...map.values()];
}

/** Nombre de liaisons distinctes (couples A-B) d'un ensemble de fiches. */
export const countLiaisons = (fiches: Fiche[]) => fiches.reduce((n, f) => n + new Set(f.liaisons.filter((l) => !liaisonBlank(l)).map((l) => `${l.siteIdB}|${l.nomB}`)).size, 0);
