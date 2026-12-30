import { garder } from '../../../core/etat-page';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import type { GeoJSONSource } from 'maplibre-gl';
import { MlMap, creerCarte, infoBulle, maplibregl, niveau, quandPrete, zl, Couches } from '../../../core/maplibre';
import { audit } from '../../../core/audit.service';
import { ajouterExportCarte } from '../../../core/map-export';
import { OpBadge } from '../couverture/op-badge';
import { AuthService } from '../../../core/auth.service';
import { AnsdService } from '../couverture/ansd.service';
import { Agg, ComProps, Index, LimProps, MesIndex, Mes, Niveau, aggVide, cap, indexer, indexerMesures, mesVide, norm, normDep, HEX, NiveauHex, grilleDe, cellulesUrbaines, sousHexagones, hexParLocalite, indexerHex, HexMes, indexerHexMes, hexCentre, hexPolygone, periodeMois, hexId, hexTouche } from '../couverture/carte-engine';
import { AnsdData, Campagne, CLASSES_SIGNAL, PT, ENVS, OPS, OP_COLOR, Seuils, TECHS, chargerSeuils, classeSignal, legendeSignal, sauverSeuils, seuilsNorme } from '../couverture/couv.models';
import { CouvStore } from '../couverture/couv.store';
import { CoucheLue, EntreeZip, lireCouche, lireFichiersShp, lireSelectionZip, listerZip, proprietesHtml } from '../couverture/couches-import';
import { QosCouverture } from './qos-couverture';

type Fc<P> = { features: { type: 'Feature'; properties: P; geometry: unknown }[] };
type Mode = 'declaree' | 'mesuree';
interface HexProps { id: string; km: number; c: string }
const estHex = (n: Niveau): n is NiveauHex => n === 'hex5' || n === 'hex1' || n === 'hexm';
interface Sel { niveau: Niveau; key: string; nom: string; region: string; dept?: string; arr?: string; km: number }
interface Hit { sel: Sel; label: string; sous: string }
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
const pct1 = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const COULEURS = { vide: '#cfd6e3', rouge: '#c8323a', orange: '#e0822a', jaune: '#e8c83a', vert: '#2f9e6b' };
/** Légende de la carte : bornes (en %) et couleurs des classes, modifiables. */
interface Legende { b: [number, number, number]; c: [string, string, string, string]; vide: string }
const LEG_DEFAUT: Legende = { b: [95, 80, 50], c: [COULEURS.vert, COULEURS.jaune, COULEURS.orange, COULEURS.rouge], vide: COULEURS.vide };
const KEY_LEG = 'artp.qos.legende';
const chargerLeg = (): Legende => { try { const v = JSON.parse(localStorage.getItem(KEY_LEG) ?? 'null') as Legende | null; if (v?.b?.length === 3 && v.c?.length === 4) return v; } catch { /* légende par défaut */ } return structuredClone(LEG_DEFAUT); };
interface CoucheImp { id: number; nom: string; n: number; geom: string; couleur: string; visible: boolean; cat?: string }
interface CatEntree { id: string; libelle: string; groupe: string; geom: string; couleur: string; n: number; taille: number }
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const FR: Record<string, string> = { river: 'Rivière', canal: 'Canal', stream: 'Ruisseau', drain: 'Drain', rail: 'Voie ferrée', light_rail: 'Rail léger', narrow_gauge: 'Voie étroite', city: 'Ville', town: 'Ville moyenne', village: 'Village', hamlet: 'Hameau', suburb: 'Banlieue', island: 'Île', farm: 'Ferme', locality: 'Lieu-dit', national_capital: 'Capitale', region: 'Région', county: 'Département', national_park: 'Parc national', nature_reserve: 'Réserve naturelle', forest: 'Forêt', reservoir: 'Réservoir', water: 'Plan d’eau', wetland: 'Zone humide', riverbank: 'Berge', residential: 'Résidentiel', industrial: 'Industriel', commercial: 'Commercial', retail: 'Commerces', farmland: 'Terres agricoles', farmyard: 'Exploitation agricole', cemetery: 'Cimetière', park: 'Parc', military: 'Zone militaire', quarry: 'Carrière', scrub: 'Broussailles', heath: 'Lande', grass: 'Herbe', meadow: 'Prairie', recreation_ground: 'Aire de loisirs', allotments: 'Jardins', orchard: 'Verger', vineyard: 'Vigne', hospital: 'Hôpital', clinic: 'Clinique', doctors: 'Médecin', pharmacy: 'Pharmacie', dentist: 'Dentiste', school: 'École', university: 'Université', college: 'Collège', kindergarten: 'Maternelle', library: 'Bibliothèque', police: 'Police', fire_station: 'Pompiers', post_office: 'Poste', town_hall: 'Mairie', courthouse: 'Tribunal', prison: 'Prison', bank: 'Banque', atm: 'Distributeur', restaurant: 'Restaurant', cafe: 'Café', fast_food: 'Restauration rapide', bar: 'Bar', hotel: 'Hôtel', guesthouse: 'Maison d’hôtes', hostel: 'Auberge', camp_site: 'Camping', supermarket: 'Supermarché', market_place: 'Marché', bakery: 'Boulangerie', kiosk: 'Kiosque', fuel: 'Station-service', parking: 'Parking', bus_station: 'Gare routière', bus_stop: 'Arrêt de bus', railway_station: 'Gare', railway_halt: 'Halte', ferry_terminal: 'Embarcadère', airport: 'Aéroport', airfield: 'Aérodrome', helipad: 'Héliport', harbour: 'Port', traffic_signals: 'Feu tricolore', crossing: 'Passage piéton', mini_roundabout: 'Mini-rond-point', turning_circle: 'Rond-point', speed_camera: 'Radar', toll_gate: 'Péage', marina: 'Marina', dam: 'Barrage', lighthouse: 'Phare', tower: 'Tour', water_tower: 'Château d’eau', water_works: 'Station d’eau', wastewater_plant: 'Station d’épuration', monument: 'Monument', memorial: 'Mémorial', museum: 'Musée', theatre: 'Théâtre', cinema: 'Cinéma', stadium: 'Stade', pitch: 'Terrain de sport', sports_centre: 'Centre sportif', swimming_pool: 'Piscine', zoo: 'Zoo', attraction: 'Attraction', viewpoint: 'Point de vue', beach: 'Plage', peak: 'Sommet', spring: 'Source', christian: 'Culte chrétien', christian_catholic: 'Église catholique', muslim: 'Culte musulman', jewish: 'Culte juif', buddhist: 'Culte bouddhiste', hindu: 'Culte hindou', sikh: 'Culte sikh', bahai: 'Culte bahaï', animist: 'Culte animiste', other: 'Autre', administrative: 'Administrative' };
const PALETTE = ['#7a2aa5', '#0b7a75', '#b5179e', '#1d4ed8', '#9a3412', '#4d7c0f'];
const cleCom = (p: ComProps) => p.id;
/** Zoom à partir duquel les points de mesure apparaissent, et nombre maximal de points dessinés à l'écran. */
const VIDE_5KM = '#cfd6e3', VIDE_1KM = '#cfd6e3';
const videHex = (id: string) => (id[0] === 'd' ? VIDE_1KM : VIDE_5KM);
const ZOOM_POINTS = 10;
const MAX_POINTS_VUE = 60000;
const cleCell = (a: number, b: number) => (a + 1000) * 10000 + (b + 2000);
const cleGrille = (lat: number, lon: number) => cleCell(Math.floor(lat * 50), Math.floor(lon * 50));
const cleDep = (r: string, d: string) => norm(r) + '|' + normDep(d);
type Boite = [number, number, number, number];
function boite(feats: { geometry?: unknown }[]): Boite | null {
  let w = 180, s = 90, e = -180, n = -90;
  const rec = (c: unknown): void => { if (!Array.isArray(c)) return; if (typeof c[0] === 'number') { const x = c[0] as number, y = c[1] as number; if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; } else for (const d of c) rec(d); };
  for (const f of feats) rec((f.geometry as { coordinates?: unknown } | undefined)?.coordinates);
  return e < w ? null : [w, s, e, n];
}
const vide = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });
interface Sty { fillColor: string; fillOpacity: number; color: string; weight: number; opacity: number }
interface Calque { src: string; ids: string[]; html: (p: Record<string, unknown>) => string }
const dbm = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Carte administrative du Sénégal (régions, départements, communes, hexagones) : couverture déclarée par les opérateurs (liste ANSD) et couverture mesurée par l'ARTP. */
@Component({
  selector: 'qos-carte',
  imports: [OpBadge, QosCouverture],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page cp">
      <header class="cp-top">
        <div class="cp-actions">
          <div class="seg top" role="tablist" aria-label="Vue">
            <button type="button" role="tab" [attr.aria-selected]="vue() === 'carte'" [class.on]="vue() === 'carte'" (click)="vue.set('carte')">Carte</button>
            <button type="button" role="tab" [attr.aria-selected]="vue() === 'tableaux'" [class.on]="vue() === 'tableaux'" (click)="vue.set('tableaux')">Statistiques</button>
          </div>
          <button class="btn" type="button" (click)="csv()" [disabled]="!lignes().length">Exporter (CSV)</button>
        </div>
      </header>

      @if (vue() === 'tableaux') { <qos-couverture [embedded]="true" /> }

      <div [hidden]="vue() !== 'carte'" class="cp-grid" [class.plie]="!panneau()">
        <aside class="cp-panel" aria-label="Paramètres de la carte">
          @if (erreur()) { <p class="err" role="alert">{{ erreur() }}</p> }


          @if (ansd.data()) {
            <section class="ctrl">
              <div class="grp"><span class="lbl">Données</span>
              <div class="seg" role="radiogroup" aria-label="Type de données">
                <button type="button" role="radio" [attr.aria-checked]="mode() === 'declaree'" [class.on]="mode() === 'declaree'" (click)="setMode('declaree')">Déclarée</button>
                <button type="button" role="radio" [attr.aria-checked]="mode() === 'mesuree'" [class.on]="mode() === 'mesuree'" [disabled]="!campagnes().length" (click)="setMode('mesuree')">Mesurée</button>
              </div></div>
              @if (mode() === 'mesuree') {
                <div class="grp"><span class="lbl">Technologie</span>
                <div class="seg" role="radiogroup" aria-label="Technologie">@for (t of techs; track t; let k = $index) { <button type="button" role="radio" [attr.aria-checked]="te() === k" [class.on]="te() === k" (click)="te.set(k)">{{ t }}</button> }</div></div>
                @if (!hexMesure()) { <div class="grp"><label class="lbl" for="ev">Environnement</label><select id="ev" class="select" (change)="setEnv($any($event.target).value)">@for (e of envs; track e) { <option [value]="e" [selected]="e === sv().env">{{ e }}</option> }</select></div> }
              }
              <div class="grp"><span class="lbl">Niveau</span>
              <div class="seg" role="radiogroup" aria-label="Niveau">
                @for (n of niveaux; track n.id) { <button type="button" role="radio" [attr.aria-checked]="niveau() === n.id" [class.on]="niveau() === n.id" (click)="setNiveau(n.id)">{{ n.lib }}</button> }
              </div></div>
              <div class="grp"><span class="lbl">Opérateur</span>
              <div class="opg" role="radiogroup" aria-label="Opérateur">
                @if (mode() === 'declaree') { <button type="button" class="opc" role="radio" [attr.aria-checked]="op() === 0" [class.on]="op() === 0" (click)="op.set(0)"><b>Tous</b></button> }
                @for (o of ops; track o; let k = $index) { <button type="button" class="opc" role="radio" [attr.aria-checked]="op() === k + 1" [class.on]="op() === k + 1" (click)="op.set(k + 1)"><op-badge [op]="o" /></button> }
              </div></div>
            </section>


          }
        
          @if (ansd.data()) {
            <div class="cp-search"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
              <input id="q" class="input" autocomplete="off" aria-label="Recherche" placeholder="Commune, département, région" [value]="q()" (input)="q.set($any($event.target).value)" />
              @if (hits().length) { <ul class="hits" role="listbox">@for (h of hits(); track h.sel.key + h.sel.niveau) { <li role="option"><button type="button" (click)="choisir(h.sel)"><b>{{ h.label }}</b> <span>{{ h.sous }}</span></button></li> }</ul> }
            </div>
          }
        @if (ansd.data() && fiche()) {
        <section class="blk fiche" aria-live="polite">
          @if (fiche(); as f) {
            <div class="fh"><div><p class="chemin">{{ f.chemin }}</p><h3>{{ f.titre }}</h3></div>@if (f.parents.length) { <div class="nav">@for (p of f.parents; track p.niveau) { <button type="button" class="btn sm" (click)="choisir(p)">{{ p.niveau === 'dept' ? 'Département' : 'Région' }} : {{ p.nom }}</button> }</div> }<button type="button" class="x" (click)="sel.set(null)" aria-label="Fermer la fiche">✕</button></div>
            <div class="fstats">
              <div class="st"><span>Surface</span><b>{{ fmt(f.km) }} km²</b></div>
              <div class="st"><span>Localités ANSD</span><b>{{ f.agg ? fmt(f.agg.loc) : '—' }}</b></div>
              <div class="st"><span>Population</span><b>{{ f.agg ? fmt(f.agg.pop) : '—' }}</b></div>
              @if (f.agg && f.agg.pop && f.km) { <div class="st"><span>Densité</span><b>{{ fmt(f.agg.pop / f.km) }} <small>hab./km²</small></b></div> }
            </div>
            <div class="fbody" [class.solo]="!hexMesure() && mode() !== 'mesuree'">
              <div class="fcol"><h4>Couverture déclarée</h4>
                @if (f.agg && f.agg.pop) {
                  <div class="ops">@for (r of f.lignesOp; track r.nom) { <div class="opl"><span class="opn">@if (r.op) { <op-badge [op]="r.op" /> } @else { Au moins un opérateur }</span><b>{{ r.taux }} %</b>
                    <div class="bar"><i [style.width.%]="r.taux" [style.background]="r.c"></i></div><small>{{ fmt(r.locCov) }} / {{ fmt(f.agg.loc) }} localités</small></div> }</div>
                } @else { <p class="muted small">Aucune localité ANSD rattachée à cette zone.</p> }</div>
              @if (hexMesure()) {
                <div class="fcol mes"><h4>Mesures ARTP — {{ ops[mesOp()] }} {{ techs[te()] }}</h4>
                  @if (f.hm; as h) { <div class="kvr">
                    <div class="kv"><span>Points de mesure</span><b>{{ fmt(h.n) }}@if (nStock() !== null && nStock()! < h.n) { <small> · {{ fmt(nStock()!) }} sur la carte</small> }</b></div>
                    <div class="kv"><span>Niveau moyen</span><b>{{ h.moy === null ? '—' : dbm(h.moy) + ' dBm' }}</b></div>
                    <div class="kv"><span>Légende</span><b class="cls"><i [style.background]="h.classe.couleur"></i>{{ h.classe.libelle }}</b></div>
                    <div class="kv"><span>Date</span><b>{{ h.periode }}</b></div>
                    <div class="kv"><span>Référence</span><b>{{ h.refs || '—' }}</b></div></div>
                  } @else { <p class="nm">Non mesuré</p> }</div>
              } @else if (mode() === 'mesuree') {
                <div class="fcol mes"><h4>Mesures ARTP — {{ ops[mesOp()] }} {{ techs[te()] }}</h4>
                  @if (f.mes && f.mes.vis) { <div class="kvr">
                    <div class="kv"><span>Localités visitées</span><b>{{ fmt(f.mes.vis) }}</b></div>
                    <div class="kv"><span>Couvertes</span><b class="ok">{{ fmt(f.mes.couv) }}</b></div>
                    <div class="kv"><span>Non couvertes</span><b class="ko">{{ fmt(f.mes.non) }}</b></div>
                    <div class="kv"><span>Non concluantes</span><b>{{ fmt(f.mes.nc) }}</b></div></div>
                  } @else { <p class="nm">Non mesuré</p> }</div>
              }
            </div>
          } @else {
            <p class="muted small vide">Cliquez sur une zone de la carte pour afficher sa fiche.</p>
            @if (resume(); as r) { <div class="fg res"><div class="kv"><span>Régions</span><b>14</b></div><div class="kv"><span>Départements</span><b>{{ r.nd }}</b></div><div class="kv"><span>Communes</span><b>{{ r.nc }}</b></div><div class="kv"><span>Rattachées à l’ANSD</span><b>{{ r.ra }}</b></div></div> }
          }
        </section>
        }
                  <section class="src">
            <label class="btn sm primary fpick">{{ ansd.info() ? 'Changer de fichier' : 'Choisir un fichier ANSD' }}<input type="file" hidden accept=".xlsx,.xls" (change)="choisirFichier($event)" [disabled]="importBusy()" /></label>
            @if (ansd.info(); as i) { <span class="ref"><b>{{ i.label }}</b><small>{{ fmt(i.n) }} localités</small></span> }
            @if (importBusy()) { <span class="small" role="status">Lecture du fichier…</span> }
            @if (importErr()) { <span class="err small" role="alert">{{ importErr() }}</span> }
          </section>
          @if (ansd.data()) {
        <details class="opts">
          <summary>Légende et couches</summary>
          <div class="optgrid">
            <div>
              <h4>Légende</h4>
              <div class="leg-ed">
                @for (i of [0, 1, 2]; track i) { <label class="lc"><input type="color" [value]="leg().c[i]" (input)="setCoul(i, $any($event.target).value)" [attr.aria-label]="'Couleur de la classe ' + (i + 1)" /> {{ i === 0 ? '≥' : 'à partir de' }}
                  <input class="input num" type="number" min="1" max="100" [value]="leg().b[i]" (change)="setBorne(i, +$any($event.target).value)" [attr.aria-label]="'Borne ' + (i + 1)" /> %</label> }
                <label class="lc"><input type="color" [value]="leg().c[3]" (input)="setCoul(3, $any($event.target).value)" aria-label="Couleur de la dernière classe" /> En dessous</label>
                <label class="lc"><input type="color" [value]="leg().vide" (input)="setCoul(4, $any($event.target).value)" aria-label="Couleur sans donnée" /> Sans donnée</label>
              </div>
              @if (!bornesOk()) { <p class="err small" role="alert">Les bornes doivent être décroissantes.</p> }
              <button type="button" class="btn ghost sm" (click)="resetLeg()">Légende par défaut</button>
            </div>
            <div>
              <h4>Couches</h4>
              <label class="ck"><input type="checkbox" [checked]="limitesVisibles()" (change)="basculerLimites()" /> Limites régions et départements</label>
              <label class="ck"><input type="checkbox" [checked]="routesVisibles()" (change)="basculerRoutes()" /> Axes routiers</label>
              @for (c of couches(); track c.id) {
                <div class="ci"><input type="checkbox" [checked]="c.visible" (change)="basculerCouche(c)" [attr.aria-label]="'Afficher ' + c.nom" />
                  <input type="color" [value]="c.couleur" (input)="couleurCouche(c, $any($event.target).value)" [attr.aria-label]="'Couleur de ' + c.nom" />
                  <span class="cn">{{ c.nom }} <small>{{ c.geom }} · {{ fmt(c.n) }}</small></span>
                  <button type="button" class="rm" (click)="retirerCouche(c)" [attr.aria-label]="'Retirer ' + c.nom">✕</button></div>
              }
              <button type="button" class="btn sm primary" (click)="catOuvert.set(!catOuvert())" [attr.aria-expanded]="catOuvert()">Ajouter une couche</button>
              @if (catOuvert()) {
                <div class="cat">
                  @for (g of groupes(); track g.nom) {
                    <b>{{ g.nom }}</b>
                    @for (e of g.items; track e.id) { <label class="ck"><input type="checkbox" [checked]="aCoche(e.id)" (change)="cocherCat(e.id)" [disabled]="dejaAjoutee(e.id)" /> <span class="cn">{{ e.libelle }}</span> <small>{{ dejaAjoutee(e.id) ? 'Ajoutée' : e.geom + ' · ' + taille(e.taille) }}</small></label> }
                  }
                  <div class="row2"><button type="button" class="btn sm primary" (click)="ajouterCoches()" [disabled]="!nbCoches() || coucheBusy()">Ajouter</button>
                    <label class="btn sm">Depuis un fichier<input type="file" hidden multiple accept=".zip,.shp,.dbf,.prj,.cpg,.geojson,.json" (change)="importer($event)" [disabled]="coucheBusy()" /></label></div>
                </div>
              }
              @if (coucheBusy()) { <span class="small" role="status">Lecture…</span> }
              @if (choixZip(); as z) {
                <div class="zsel"><b>Archive : {{ z.f.name }}</b>
                  @for (c of z.couches; track c.base) { <label class="ck"><input type="checkbox" [checked]="c.coche" (change)="cocher(c.base)" [disabled]="c.taille > 60 * 1048576" /> <span class="cn">{{ c.base }}</span> <small>{{ taille(c.taille) }}</small></label> }
                  <div class="row2"><button type="button" class="btn sm primary" (click)="chargerSelection()" [disabled]="!choixTaille() || choixTaille() > 60 * 1048576 || coucheBusy()">Charger</button><button type="button" class="btn sm" (click)="choixZip.set(null)">Annuler</button></div></div>
              }
              @if (coucheErr()) { <p class="err small" role="alert">{{ coucheErr() }}</p> }
            </div>
          </div>
        </details>
          }
        
        </aside>

        <div class="cp-map mapwrap" #wrap>
          <button type="button" class="ptog" (click)="basculerPanneau()" [attr.aria-label]="panneau() ? 'Masquer le panneau' : 'Afficher le panneau'"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path [attr.d]="panneau() ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          <div #host class="map" role="application" aria-label="Carte administrative du Sénégal"></div>
          @if (ansd.data()) {
            @if (hexMesure()) {
              <div class="lg sig" [class.red]="legReduite()" aria-label="Légende">
                <b><span class="lgn">Couverture {{ techs[te()] }} — {{ ops[mesOp()] }}</span><button type="button" class="lgt" (click)="legReduite.set(!legReduite())" [attr.aria-expanded]="!legReduite()" [attr.aria-label]="legReduite() ? 'Afficher la légende' : 'Réduire la légende'"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path [attr.d]="legReduite() ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></b>
                @for (x of legendeSig(); track x.l) { <span><i [style.background]="x.c"></i><em>{{ x.l }}</em><small>{{ x.i }}</small></span> }
                <span><i class="nm" [style.background]="vide5"></i><em>Non mesuré</em><small></small></span>
                @if (ptsPartiels()) { <p class="note">Points incomplets pour cette campagne : réimportez-la pour afficher tous les points de mesure.</p> }
                @if (hexAncien()) { <p class="note">Certaines campagnes ont été importées avant le calcul par hexagone : réimportez-les pour les inclure.</p> }
              </div>
            } @else {
              <div class="lg" [class.red]="legReduite()" aria-label="Légende">
                <b><span class="lgn">{{ mode() === 'declaree' ? 'Population couverte' : 'Localités visitées couvertes' }}</span><button type="button" class="lgt" (click)="legReduite.set(!legReduite())" [attr.aria-expanded]="!legReduite()" [attr.aria-label]="legReduite() ? 'Afficher la légende' : 'Réduire la légende'"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path [attr.d]="legReduite() ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></b>
                @for (x of legende(); track x.l) { <span><i [style.background]="x.c"></i>{{ x.l }}</span> }
                <span><i [style.background]="leg().vide"></i>{{ mode() === 'declaree' ? 'Sans donnée' : 'Non mesuré' }}</span>
              </div>
            }
            @if (!pret()) { <div class="load">Chargement de la carte…</div> }
          } @else if (ansd.checked()) {
            <div class="load vide"><div><b>Aucune donnée affichée</b><span>Choisissez le fichier ANSD pour afficher la carte.</span></div></div>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .cp { display: flex; flex-direction: column; gap: 14px; }
    .cp-top { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 12px; }
    .cp-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .cp-grid { display: grid; grid-template-columns: 392px minmax(0, 1fr); gap: 14px; height: max(700px, calc(100vh - 150px)); transition: grid-template-columns .2s; } .cp-grid[hidden] { display: none; }
    .cp-grid.plie { grid-template-columns: 0 minmax(0, 1fr); gap: 0; } .cp-grid.plie .cp-panel { visibility: hidden; overflow: hidden; padding: 0; }
    .cp-panel { display: flex; flex-direction: column; gap: 12px; overflow-y: auto; min-height: 0; padding: 2px 6px 8px 2px; scrollbar-width: thin; }
    .ctrl { display: grid; gap: 14px; background: var(--surface, #fff); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; flex: none; box-shadow: 0 1px 2px rgba(13,45,97,.04); }
    .grp { display: grid; gap: 7px; min-width: 0; } .grp .lbl { margin: 0; }
    .src { display: flex; align-items: center; gap: 10px; flex: none; background: var(--surface, #fff); border: 1px solid var(--line); border-radius: 16px; padding: 12px 14px; }
    .cp-search { position: relative; flex: none; }
    .ctrl .opg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; } .ctrl .opc { min-height: 52px; border-radius: 12px; padding: 0 6px; }
    .ctrl .seg button { padding: 8px 6px; }
    .opts { background: var(--surface, #fff); border: 1px solid var(--line); border-radius: 16px; padding: 12px 16px; flex: none; }
    .fiche { flex: none; }
    .ptog { position: absolute; z-index: 700; left: 0; top: 50%; transform: translateY(-50%); width: 24px; height: 56px; border: 1px solid var(--line); border-left: 0; background: #fff; border-radius: 0 12px 12px 0; box-shadow: 0 4px 14px rgba(13,45,97,.2); cursor: pointer; display: grid; place-items: center; color: #0d2d61; padding: 0; }
    .blk { background: var(--surface, #fff); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; box-shadow: 0 1px 2px rgba(13,45,97,.04); flex: none; }
    .blk.src { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; } .ref { display: grid; font-size: 13px; line-height: 1.25; } .ref b { color: var(--navy-800, #0d2d61); } .ref small { color: var(--ink-soft); font-size: 12px; } .fpick { cursor: pointer; }
    .lbl { display: block; margin: 14px 0 7px; font: 700 11px var(--font-body, inherit); letter-spacing: .07em; text-transform: uppercase; color: var(--ink-soft); } .blk > .lbl:first-child { margin-top: 0; }
    .seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; background: #eaf0f9; border-radius: 11px; padding: 3px; }
    .seg button { border: 0; background: none; padding: 8px 6px; border-radius: 8px; font: 600 12.5px var(--font-body, inherit); color: var(--ink-soft); cursor: pointer; white-space: nowrap; transition: background .15s, color .15s; }
    .seg button:hover:not(:disabled):not(.on) { color: var(--navy-800, #0d2d61); } .seg button.on { background: #fff; color: var(--navy-800, #0d2d61); box-shadow: 0 1px 3px rgba(13,45,97,.2); } .seg button:disabled { opacity: .45; cursor: not-allowed; }
    .seg.top { padding: 3px; } .seg.top button { padding: 8px 18px; font-size: 13.5px; }
    .opg { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .opc { display: flex; align-items: center; justify-content: center; min-height: 44px; border: 1.5px solid var(--line); background: #fff; border-radius: 12px; cursor: pointer; font: 600 13px var(--font-body, inherit); color: var(--navy-800, #0d2d61); transition: border-color .15s, background .15s; }
    .opc:hover { border-color: #9db4d8; } .opc.on { border-color: var(--navy-800, #0d2d61); background: #eef3fb; box-shadow: 0 0 0 1px var(--navy-800, #0d2d61) inset; }
    .cp-map { position: relative; min-height: 480px; border-radius: 18px; overflow: hidden; border: 1px solid var(--line); box-shadow: 0 2px 10px rgba(13,45,97,.08); }
    .map { position: absolute; inset: 0; background: #dfe9f7; z-index: 0; }
    .cp-search { position: relative; } .cp-search > svg { position: absolute; left: 13px; top: 13px; color: var(--ink-soft); pointer-events: none; }
    .cp-search .input { width: 100%; box-sizing: border-box; padding: 11px 14px 11px 38px; border-radius: 12px; border: 1px solid var(--line); background: #fff; box-shadow: 0 4px 16px rgba(13,45,97,.18); font-size: 13.5px; }
    .hits { position: absolute; z-index: 800; left: 0; right: 0; top: calc(100% + 6px); margin: 0; padding: 4px; list-style: none; background: #fff; border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 10px 28px rgba(13,45,97,.22); max-height: 300px; overflow: auto; }
    .hits button { display: block; width: 100%; text-align: left; border: 0; background: none; padding: 8px 10px; border-radius: 8px; cursor: pointer; font: inherit; } .hits button:hover { background: #eef3fb; } .hits span { color: var(--ink-soft); font-size: 12px; }
    .opts summary { cursor: pointer; font-weight: 700; color: var(--navy-800, #0d2d61); } .optgrid { display: grid; gap: 18px; margin-top: 12px; } .optgrid h4 { margin: 0 0 8px; font-size: 13px; }
    .leg-ed { display: grid; gap: 6px; margin-bottom: 8px; } .lc { display: flex; align-items: center; gap: 8px; font-size: 13px; } .lc input[type=color], .ci input[type=color] { width: 30px; height: 26px; padding: 0; border: 1px solid var(--line); border-radius: 6px; background: none; } .num { width: 70px; padding: 4px 8px; }
    .ck { display: flex; gap: 8px; align-items: center; font-size: 13px; margin-bottom: 8px; } .ci { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 13px; } .cn { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cn small { color: var(--ink-soft); }
    .rm { border: 0; background: none; cursor: pointer; color: var(--ink-soft); padding: 2px 6px; border-radius: 6px; } .rm:hover { background: #fde8e8; color: #b42318; }
    :host ::ng-deep .qpt { border-collapse: collapse; font-size: 12px; } :host ::ng-deep .qpt th { text-align: left; padding: 2px 8px 2px 0; color: #55637d; font-weight: 600; } :host ::ng-deep .qpt td { padding: 2px 0; }
    .cat { display: grid; gap: 4px; margin-top: 8px; max-height: 280px; overflow: auto; font-size: 13px; border: 1px solid var(--line); border-radius: 10px; padding: 10px; } .cat b { margin-top: 6px; color: var(--navy-800, #0d2d61); font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
    .zsel { display: grid; gap: 4px; margin-top: 8px; max-height: 240px; overflow: auto; font-size: 13px; } .row2 { display: flex; gap: 8px; margin-top: 6px; }
    .fiche h3 { margin: 0 0 4px; font-size: 18px; line-height: 1.2; } .fiche h4 { margin: 14px 0 8px; font: 700 11px var(--font-body, inherit); letter-spacing: .07em; text-transform: uppercase; color: var(--ink-soft); }
    .fh { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; align-items: start; } .fh > div:first-child { flex: 1; min-width: 0; } .x { border: 0; background: #eef2f9; color: var(--ink-soft); width: 28px; height: 28px; border-radius: 50%; cursor: pointer; flex: none; } .x:hover { background: #dfe7f4; color: var(--navy-800, #0d2d61); }
    .nav { display: flex; flex-wrap: wrap; gap: 6px; flex-basis: 100%; order: 3; } .chemin { margin: 0 0 4px; font-size: 12px; color: var(--ink-soft); }
    .fg { display: grid; grid-template-columns: 1fr; gap: 0; } .kvr { display: grid; gap: 0; } .kv { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0; font-size: 13px; border-bottom: 1px solid #eef2f9; } .kv:last-child { border-bottom: 0; } .kv span { color: var(--ink-soft); } .kv b { text-align: right; } .kv.wide2 b { font-weight: 600; } .ok { color: #1b6e3c; } .ko { color: #b42318; }
    .ops { display: grid; gap: 10px; } .opl { display: grid; grid-template-columns: 1fr auto; gap: 3px 8px; font-size: 13px; } .opn { font-weight: 600; } .bar { grid-column: 1 / -1; height: 7px; background: #e6ebf3; border-radius: 4px; overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 4px; } .opl small { grid-column: 1 / -1; color: var(--ink-soft); font-size: 11.5px; }
    .cls i { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; } .nm { margin: 0; font-weight: 600; color: var(--ink-soft); }
    .fiche.vide .res { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; } .res div { background: #f4f7fc; border-radius: 12px; padding: 10px 12px; display: grid; } .res b { font-size: 20px; color: var(--navy-800, #0d2d61); } .res span { font-size: 12px; color: var(--ink-soft); }
    .lg { position: absolute; left: 12px; bottom: 28px; z-index: 500; background: rgba(255,255,255,.96); border-radius: 14px; padding: 10px 13px; display: grid; gap: 5px; font: 600 12px var(--font-body); color: #0d2d61; box-shadow: 0 4px 16px rgba(13,45,97,.22); max-width: 270px; }
    .lg b { display: flex; align-items: center; justify-content: space-between; gap: 12px; } .lgt { border: 0; background: #eef2f9; color: #0d2d61; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; padding: 0; flex: none; } .lgt:hover { background: #dde6f4; }
    .lg.red { gap: 7px; padding: 8px 9px; min-width: 0 !important; width: max-content; } .lg.red b { font-size: 0; margin: 0; justify-content: flex-start; } .lg.red p, .lg.red em, .lg.red small, .lg.red .lgn { display: none !important; }
    .lg.red span { display: flex !important; grid-template-columns: none !important; font-size: 0; line-height: 0; } .lg.red i { margin: 0; }
    .lg i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 7px; vertical-align: -2px; } .lg b { font-size: 12px; margin-bottom: 2px; }
    .lg.sig { gap: 5px; min-width: 232px; } .lg.sig b { font-size: 12.5px; margin-bottom: 2px; } .lg.sig span { display: grid; grid-template-columns: 19px auto 1fr; align-items: center; column-gap: 0; }
    .lg.sig em { font-style: normal; font-weight: 700; margin-right: 10px; } .lg.sig small { font-weight: 600; color: #55637d; text-align: right; white-space: nowrap; font-size: 11px; }
    .lg.sig .note { margin: 4px 0 0; max-width: 232px; font-weight: 500; font-size: 10.5px; color: #8a5a00; }
    :host ::ng-deep .hexpin { background: none; border: 0; } :host ::ng-deep .hexpin div { transform: translate(-50%, -50%); width: max-content; min-width: 30px; height: 30px; padding: 0 7px; box-sizing: border-box; border-radius: 15px; background: #0d2d61; color: #fff; border: 2px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,.35); font: 800 12.5px var(--font-body); display: grid; place-items: center; white-space: nowrap; }
    :host ::ng-deep .hexpop { font: 13px var(--font-body); min-width: 230px; } :host ::ng-deep .hexpop h4 { margin: 0 0 6px; font-size: 13.5px; color: #0d2d61; } :host ::ng-deep .hexpop table { border-collapse: collapse; width: 100%; }
    :host ::ng-deep .hexpop th { text-align: left; font-weight: 600; color: #55637d; padding: 3px 12px 3px 0; vertical-align: top; white-space: nowrap; } :host ::ng-deep .hexpop td { padding: 3px 0; font-weight: 700; color: #0d2d61; }
    :host ::ng-deep .hexpop .lgc { display: inline-flex; align-items: center; gap: 6px; } :host ::ng-deep .hexpop .lgc i { width: 11px; height: 11px; border-radius: 3px; display: inline-block; }
    .load { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(255,255,255,.7); z-index: 600; font-weight: 600; color: #0d2d61; }
    .load.vide div { display: grid; gap: 4px; text-align: center; } .load.vide span { font-weight: 500; font-size: 13px; color: var(--ink-soft); }
    .err { color: #b42318; } .muted { color: var(--ink-soft); }
    :host ::ng-deep .qt { font: 600 12px var(--font-body); } :host ::ng-deep .qt small { font-weight: 500; color: #555; display: block; }
    @media (max-width: 1000px) { .cp-grid, .cp-grid.plie { grid-template-columns: 1fr; height: auto; gap: 12px; } .cp-grid.plie .cp-panel { visibility: visible; } .cp-panel { overflow: visible; } .ptog { display: none; } .cp-map { height: 68vh; min-height: 440px; } }

    .cp-grid, .cp-grid.plie { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 12px 14px; height: auto; transition: none; }
    .cp-grid .cp-panel, .cp-grid.plie .cp-panel { display: contents; visibility: visible; }
    .cp-grid .err, .cp-grid .ctrl, .cp-grid .opts, .cp-grid .cp-map, .cp-grid .fiche { grid-column: 1 / -1; }
    .cp-grid .err { order: 0; } .cp-grid .ctrl { order: 1; } .cp-grid .cp-search { order: 2; max-width: 520px; width: 100%; } .cp-grid .src { order: 2; } .cp-grid .opts { order: 3; }
    .cp-grid .cp-map { order: 4; width: 100%; height: max(560px, calc(100vh - 250px)); min-height: 0; } .cp-grid .fiche { order: 5; align-self: start; }
    .ptog { display: none; }
    .cp-grid .ctrl, .cp-grid .src, .cp-grid .opts, .cp-grid .fiche { position: relative; overflow: hidden; background: #fbfaf7; border: 1px solid #ddd9cf; box-shadow: 0 1px 2px rgba(13,45,97,.05); }
    .cp-grid .ctrl, .cp-grid .opts, .cp-grid .fiche { padding-top: 22px; }
    .cp-grid .ctrl::before, .cp-grid .opts::before, .cp-grid .fiche::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 6px; background: linear-gradient(90deg, #1f5fb0, #0d2d61 55%, #050f24); }
    .cp-grid .src::before { content: ''; position: absolute; inset: 0 auto 0 0; width: 5px; background: linear-gradient(180deg, #1f5fb0, #0d2d61 55%, #050f24); } .cp-grid .src { padding-left: 20px; }
    .cp-grid .seg { background: #f0ede6; }
    /* paramètres : Données | Niveau | Opérateur (à droite) */
    .ctrl { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 14px 28px; }
    .ctrl .grp { flex: 0 0 auto; max-width: none; min-width: 0; } .ctrl .seg button { padding: 9px 12px; }
    .ctrl .grp:has(.opg) { margin-left: auto; }
    .ctrl .opg { display: grid; grid-template-columns: none; grid-auto-flow: column; grid-auto-columns: minmax(96px, 1fr); gap: 6px; } .ctrl .opc { min-height: 40px; border-radius: 10px; padding: 0 10px; }
    .ctrl .select { min-width: 150px; }
    /* légende à gauche, couches à droite */
    .opts .optgrid { grid-template-columns: minmax(260px, 360px) minmax(0, 1fr); gap: 16px 56px; align-items: start; }
    .opts .leg-ed { gap: 4px; } .opts .lc { min-height: 30px; }
    /* fiche */
    .fiche .fh { align-items: center; gap: 8px 12px; } .fiche .nav { flex: none; flex-basis: auto; order: 0; } .fiche .fh > div:first-child { min-width: 220px; }
    .fstats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 12px; }
    .st { display: grid; gap: 2px; padding: 10px 14px; border-radius: 12px; background: #f0ede6; border-left: 3px solid #0d2d61; } .st span { font-size: 11.5px; color: var(--ink-soft); font-weight: 600; } .st b { font-size: 19px; color: #0d2d61; line-height: 1.2; } .st small { font-size: 11.5px; font-weight: 600; color: var(--ink-soft); }
    .fbody { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr); gap: 0 36px; margin-top: 6px; align-items: start; } .fbody.solo { grid-template-columns: minmax(0, 1fr); }
    .fbody .fcol + .fcol { border-left: 1px solid #e4e0d6; padding-left: 36px; }
    .fiche .ops { grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 14px 28px; }
    .fiche .kv { border-bottom-color: #e8e4da; }
    .fiche .res div { background: #f0ede6; }
    @media (max-width: 1000px) { .cp-grid .cp-map { height: 68vh; min-height: 440px; } .opts .optgrid, .fbody { grid-template-columns: 1fr; } .fbody .fcol + .fcol { border-left: 0; padding-left: 0; } .ctrl .grp:has(.opg) { margin-left: 0; } .ctrl .opg { grid-auto-flow: row; grid-template-columns: 1fr 1fr; } }
  `,
})
export class QosCarte implements OnInit, OnDestroy {
  protected readonly ansd = inject(AnsdService);
  private readonly store = inject(CouvStore);
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');

  protected readonly niveaux: { id: Niveau; lib: string }[] = [{ id: 'region', lib: 'Régions' }, { id: 'dept', lib: 'Départements' }, { id: 'commune', lib: 'Communes' }, { id: 'hexm', lib: 'Hexagones' }];
  protected readonly envs = ENVS;
  protected readonly sv = signal<Seuils>(chargerSeuils());
  protected setEnv(e: string) { const v = { ...seuilsNorme(e as (typeof ENVS)[number]), minN: this.sv().minN }; this.sv.set(v); sauverSeuils(v); }
  protected readonly ops = OPS; protected readonly techs = TECHS; protected readonly fmt = fmt;
  protected readonly leg = signal<Legende>(chargerLeg());
  protected readonly legende = computed(() => { const { b, c } = this.leg(); return [{ c: c[0], l: `${b[0]} % et plus` }, { c: c[1], l: `${b[1]} à ${b[0]} %` }, { c: c[2], l: `${b[2]} à ${b[1]} %` }, { c: c[3], l: `Moins de ${b[2]} %` }]; });
  private couleur(v: number | null): string { const { b, c, vide } = this.leg(); return v === null ? vide : v >= b[0] ? c[0] : v >= b[1] ? c[1] : v >= b[2] ? c[2] : c[3]; }
  protected setBorne(i: number, v: number) { const l = this.leg(); const b = [...l.b] as Legende['b']; b[i] = Math.max(1, Math.min(100, v || 0)); this.majLeg({ ...l, b }); }
  protected setCoul(i: number, v: string) { const l = this.leg(); if (i === 4) { this.majLeg({ ...l, vide: v }); return; } const c = [...l.c] as Legende['c']; c[i] = v; this.majLeg({ ...l, c }); }
  protected resetLeg() { this.majLeg(structuredClone(LEG_DEFAUT)); }
  private majLeg(l: Legende) { this.leg.set(l); try { localStorage.setItem(KEY_LEG, JSON.stringify(l)); } catch { /* stockage indisponible */ } }
  protected readonly bornesOk = computed(() => { const b = this.leg().b; return b[0] > b[1] && b[1] > b[2]; });

  // Couches importées
  protected readonly couches = signal<CoucheImp[]>([]);
  protected readonly coucheErr = signal('');
  protected readonly coucheBusy = signal(false);
  private readonly calques = new Map<number, Calque>();
  private seq = 0;
  private readonly auth = inject(AuthService);
  protected readonly catOuvert = signal(false);
  protected readonly catalogue = signal<CatEntree[]>([]);
  private readonly coches = signal<string[]>([]);
  protected readonly nbCoches = computed(() => this.coches().length);
  protected readonly groupes = computed(() => { const m = new Map<string, CatEntree[]>(); for (const e of this.catalogue()) (m.get(e.groupe) ?? m.set(e.groupe, []).get(e.groupe)!).push(e); return [...m].map(([nom, items]) => ({ nom, items })); });
  protected aCoche(id: string) { return this.coches().includes(id); }
  protected dejaAjoutee(id: string) { return this.couches().some((c) => c.cat === id); }
  protected cocherCat(id: string) { this.coches.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); }
  private cleStock() { return 'artp.qos.couches.' + (this.auth.user()?.uid ?? 'local'); }
  private sauverCouches() { try { localStorage.setItem(this.cleStock(), JSON.stringify(this.couches().filter((c) => c.cat).map((c) => ({ id: c.cat, v: c.visible, c: c.couleur })))); } catch { /* préférence non conservée */ } }
  private async chargerCat(id: string, visible: boolean, couleur?: string) {
    const e = this.catalogue().find((x) => x.id === id); if (!e || this.dejaAjoutee(id)) return;
    const fc = await (await fetch(`/data/couches/${id}.geojson`)).json();
    this.poserCouche({ nom: e.libelle, fc, n: e.n, geom: e.geom }, { cat: id, couleur: couleur ?? e.couleur, visible, zoom: false });
  }
  protected async ajouterCoches() {
    this.coucheErr.set(''); this.coucheBusy.set(true);
    try { for (const id of this.coches()) await this.chargerCat(id, true); this.coches.set([]); this.sauverCouches(); this.catOuvert.set(false); }
    catch { this.coucheErr.set('Couche introuvable.'); }
    this.coucheBusy.set(false);
  }
  private async restaurer() {
    try {
      this.catalogue.set(await (await fetch('/data/couches/index.json')).json());
      const mem = JSON.parse(localStorage.getItem(this.cleStock()) ?? '[]') as { id: string; v: boolean; c: string }[];
      for (const m of mem) await this.chargerCat(m.id, m.v, m.c);
    } catch { /* aucune couche mémorisée */ }
  }
  protected readonly legReduite = garder('carte.legReduite', false);
  protected readonly limitesVisibles = garder('carte.limitesVisibles', true);
  protected readonly routesVisibles = garder('carte.routesVisibles', false);
  private routesFc: GeoJSON.FeatureCollection | null = null;
  protected async basculerRoutes() { void this.routesVisible_(!this.routesVisibles()); }
  private src(id: string, d: GeoJSON.FeatureCollection) { (this.map?.getSource(id) as GeoJSONSource | undefined)?.setData(d); }
  private async routesVisible_(v: boolean) {
    this.routesVisibles.set(v); const m = this.map; if (!m) return;
    if (v && !this.routesFc) {
      try { this.routesFc = await (await fetch('/data/routes.geojson')).json(); this.src('qc-routes', this.routesFc!); } catch { this.erreur.set('Axes routiers introuvables.'); return; }
    }
    m.setLayoutProperty('qc-routes', 'visibility', this.routesVisibles() ? 'visible' : 'none');
  }
  private readonly hexFc = signal<{ id: NiveauHex; fc: Fc<HexProps> } | null>(null);
  private readonly hexAgg = signal<Map<string, Agg> | null>(null);
  private hexLoc: string[] | null = null;
  private hexCom = new Map<string, ComProps>();
  protected readonly choixZip = signal<{ f: File; couches: (EntreeZip & { coche: boolean })[] } | null>(null);
  protected readonly choixTaille = computed(() => this.choixZip()?.couches.filter((c) => c.coche).reduce((a, c) => a + c.taille, 0) ?? 0);
  protected async importer(ev: Event) {
    const inp = ev.target as HTMLInputElement; const fs = Array.from(inp.files ?? []); inp.value = '';
    this.coucheErr.set(''); this.coucheBusy.set(true);
    try {
      const shp = fs.filter((f) => /\.(shp|dbf|prj|cpg)$/i.test(f.name)); const autres = fs.filter((f) => !shp.includes(f));
      if (shp.some((f) => /\.shp$/i.test(f.name))) for (const c of await lireFichiersShp(shp)) this.ajouterCouche(c);
      for (const f of autres) {
        if (/\.zip$/i.test(f.name) && f.size > 60 * 1024 * 1024) { const l = await listerZip(f); this.choixZip.set({ f, couches: l.map((c) => ({ ...c, coche: false })) }); continue; }
        for (const c of await lireCouche(f)) this.ajouterCouche(c);
      }
    } catch (x) { this.coucheErr.set(x instanceof Error ? x.message : 'Fichier illisible.'); }
    this.coucheBusy.set(false);
  }
  protected cocher(base: string) { this.choixZip.update((z) => z && { ...z, couches: z.couches.map((c) => (c.base === base ? { ...c, coche: !c.coche } : c)) }); }
  protected async chargerSelection() {
    const z = this.choixZip(); if (!z) return; const bases = z.couches.filter((c) => c.coche).map((c) => c.base); if (!bases.length) return;
    this.coucheErr.set(''); this.coucheBusy.set(true);
    try { for (const c of await lireSelectionZip(z.f, bases)) this.ajouterCouche(c); this.choixZip.set(null); } catch (x) { this.coucheErr.set(x instanceof Error ? x.message : 'Fichier illisible.'); }
    this.coucheBusy.set(false);
  }
  protected taille(n: number) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko'; }
  private ajouterCouche(c: CoucheLue) { this.poserCouche(c, { couleur: PALETTE[this.seq % PALETTE.length], visible: true, zoom: true }); }
  private poserCouche(c: CoucheLue, o: { cat?: string; couleur: string; visible: boolean; zoom: boolean }) {
    const id = ++this.seq; const couleur = o.couleur; const m = this.map; const src = `qi${id}`; const vis = o.visible ? 'visible' : 'none';
    const html = (p: Record<string, unknown>): string => { if (o.cat) { const n = String(p['n'] ?? ''), t = String(p['c'] ?? ''); const l = [n && `<tr><th>Nom</th><td>${esc(n)}</td></tr>`, t && `<tr><th>Type</th><td>${esc(FR[t] ?? t.replace(/_/g, ' '))}</td></tr>`].filter(Boolean).join(''); return l ? `<table class="qpt">${l}</table>` : ''; } return proprietesHtml(p); return ''; };
    const ids = [`${src}-f`, `${src}-l`, `${src}-p`];
    this.calques.set(id, { src, ids, html });
    if (m) {
      m.addSource(src, { type: 'geojson', data: c.fc as never });
      m.addLayer({ id: ids[0], type: 'fill', source: src, filter: ['==', ['geometry-type'], 'Polygon'], layout: { visibility: vis }, paint: { 'fill-color': couleur, 'fill-opacity': 0.25 } }, 'qc-pts');
      m.addLayer({ id: ids[1], type: 'line', source: src, layout: { visibility: vis, 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': couleur, 'line-width': c.geom === 'Lignes' ? 1.6 : 1.2 } }, 'qc-pts');
      m.addLayer({ id: ids[2], type: 'circle', source: src, filter: ['==', ['geometry-type'], 'Point'], layout: { visibility: vis }, paint: { 'circle-radius': 3.5, 'circle-color': couleur, 'circle-opacity': 0.9, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 } }, 'qc-pts');
      const b = o.visible && o.zoom ? boite((c.fc as unknown as { features: { geometry?: unknown }[] }).features) : null;
      if (b) m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, maxZoom: zl(16) });
    }
    this.couches.update((l) => [...l, { id, nom: c.nom, n: c.n, geom: c.geom, couleur, visible: o.visible, cat: o.cat }]);
  }
  protected basculerCouche(c: CoucheImp) {
    const g = this.calques.get(c.id); const m = this.map; if (!g || !m) return;
    for (const i of g.ids) m.setLayoutProperty(i, 'visibility', c.visible ? 'none' : 'visible');
    this.couches.update((l) => l.map((x) => (x.id === c.id ? { ...x, visible: !x.visible } : x))); this.sauverCouches();
  }
  protected couleurCouche(c: CoucheImp, v: string) {
    const g = this.calques.get(c.id); const m = this.map;
    if (g && m) { m.setPaintProperty(g.ids[0], 'fill-color', v); m.setPaintProperty(g.ids[1], 'line-color', v); m.setPaintProperty(g.ids[2], 'circle-color', v); }
    this.couches.update((l) => l.map((x) => (x.id === c.id ? { ...x, couleur: v } : x))); this.sauverCouches();
  }
  protected retirerCouche(c: CoucheImp) {
    const g = this.calques.get(c.id), m = this.map;
    if (g && m) { for (const i of g.ids) if (m.getLayer(i)) m.removeLayer(i); if (m.getSource(g.src)) m.removeSource(g.src); }
    this.calques.delete(c.id); this.couches.update((l) => l.filter((x) => x.id !== c.id)); this.sauverCouches();
  }
  protected basculerLimites() { const v = !this.limitesVisibles(); this.limitesVisibles.set(v); this.map?.setLayoutProperty('qc-traits', 'visibility', v ? 'visible' : 'none'); }
  protected readonly vue = garder<'carte' | 'tableaux'>('carte.vue', 'carte');
  protected readonly mode = garder<Mode>('carte.mode', 'declaree');
  protected readonly op = garder('carte.op', 0);
  protected readonly te = garder('carte.te', 2);
  protected readonly niveau = garder<Niveau>('carte.niveau', 'commune');
  protected readonly q = garder('carte.q', '');
  protected readonly erreur = signal('');
  protected readonly sel = garder<Sel | null>('carte.sel', null);
  protected readonly campagnes = this.store.campagnes;

  private readonly communes = signal<Fc<ComProps> | null>(null);
  private readonly limites = signal<Fc<LimProps> | null>(null);
  private readonly idx = signal<Index | null>(null);
  private readonly mesIdx = signal<MesIndex | null>(null);
  private readonly mesTick = signal(0);
  protected readonly pret = computed(() => !!this.communes() && !!this.limites() && !!this.idx());
  protected readonly source = computed(() => { const i = this.ansd.info(); return i ? `${i.label} (${fmt(i.n)} localités) ; limites administratives OpenStreetMap ; mesures ARTP des campagnes importées` : ''; });
  protected readonly mesOp = computed(() => Math.max(0, this.op() - 1));
  protected readonly dbm = dbm;
  /** Couverture mesurée sur hexagones : couleur selon le niveau moyen et la légende de la technologie. */
  protected readonly hexMesure = computed(() => this.mode() === 'mesuree' && estHex(this.niveau()));
  protected readonly legendeSig = computed(() => legendeSignal(TECHS[this.te()]));
  private readonly hexMes = signal<{ hex: Map<string, HexMes>; mesures: Set<string> } | null>(null);
  protected readonly hexAncien = signal(false);
  /** Hexagones mesurés absents de la grille prégénérée (1 km hors de Dakar, par exemple), construits à partir de leur identifiant. */
  private readonly hexExtra = signal<{ type: 'Feature'; properties: HexProps; geometry: unknown }[]>([]);
  private pins: Couches | null = null;

  /** Mesures d'un hexagone pour l'opérateur et la technologie choisis ; `null` = non mesuré. */
  private infoHex(id: string): { n: number; moy: number | null; classe: (typeof CLASSES_SIGNAL)[number]; periode: string; refs: string } | null {
    const hm = this.hexMes(); if (!hm) return null;
    const m = hm.hex.get(id); const tech = TECHS[this.te()];
    if (m) return { n: m.n, moy: m.moy, classe: classeSignal(tech, m.moy), periode: periodeMois(m.a, m.b), refs: m.refs.join(' ; ') };
    return hm.mesures.has(id) ? { n: 0, moy: null, classe: CLASSES_SIGNAL[4], periode: '—', refs: '' } : null;
  }
  private popupHex(id: string): string {
    const i = this.infoHex(id); if (!i) return '';
    const l = (k: string, v: string) => `<tr><th>${k}</th><td>${v}</td></tr>`;
    return `<div class="hexpop"><h4>Hexagone ${esc(id)}</h4><table>${[
      l('Opérateur', esc(OPS[this.mesOp()])), l('Technologie', esc(TECHS[this.te()])),
      l('Points de mesure', fmt(i.n)), l('Niveau moyen', i.moy === null ? '—' : dbm(i.moy) + ' dBm'),
      l('Légende', `<span class="lgc"><i style="background:${i.classe.couleur}"></i>${i.classe.libelle}</span>`),
      l('Date', esc(i.periode)), l('Référence', esc(i.refs || '—')),
    ].join('')}</table></div>`;
  }
  private readonly boites = new WeakMap<object, [number, number, number, number]>();
  /** Commune contenant un point (lon, lat), pour rattacher les hexagones construits à la volée. */
  private communeA(lon: number, lat: number): ComProps | undefined {
    const dans = (ring: number[][]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c; } return c; };
    for (const f of this.communes()?.features ?? []) {
      const g = f.geometry as { type: string; coordinates: number[][][] | number[][][][] };
      const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as number[][][][];
      let b = this.boites.get(f);
      if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const pl of polys) for (const [x, y] of pl[0]) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } this.boites.set(f, b); }
      if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
      if (polys.some((pl) => dans(pl[0]) && !pl.slice(1).some(dans))) return f.properties;
    }
    return undefined;
  }
  /** Grille mixte : chaque cellule de 5 km urbaine est remplacée par ses hexagones de 1 km ; les autres restent à 5 km. */
  private grilleMixte(fc: Fc<HexProps>, d: AnsdData, fin: { f: Map<string, Fc<HexProps>['features'][number]>; mer: Set<string> }): Fc<HexProps> {
    const urb = cellulesUrbaines(d); const vus = new Set<string>(); const out: Fc<HexProps>['features'] = []; const fins: Fc<HexProps>['features'] = [];
    const decouper = (h: string, c: string) => {
      for (const id of sousHexagones(h, 600)) {
        if (vus.has(id) || !hexTouche(id, urb)) continue; vus.add(id);
        const pre = fin.f.get(id); if (pre) { fins.push(pre); continue; }
        if (fin.mer.has(id)) continue;
        const [la, lo] = hexCentre(id); const com = this.communeA(lo, la); if (!com) continue; this.hexCom.set(com.id, com);
        fins.push({ type: 'Feature', properties: { id, km: 0.87, c: com.id ?? c }, geometry: { type: 'Polygon', coordinates: hexPolygone(id) } });
      }
    };
    const presentes = new Set<string>();
    for (const f of fc.features) { presentes.add(f.properties.id); if (urb.has(f.properties.id)) decouper(f.properties.id, f.properties.c); else out.push(f); }
    for (const h of urb) if (!presentes.has(h)) decouper(h, '');
    return { features: [...out, ...fins] };
  }

  // Points de mesure : visibles quand on zoome sur la grille hexagonale (couverture mesurée)
  protected readonly panneau = garder('carte.panneau', true);
  protected basculerPanneau() { this.panneau.update((v) => !v); setTimeout(() => this.map?.resize(), 260); }
  protected readonly ptsPartiels = signal(false);
  protected readonly nStock = signal<number | null>(null);
  private stockCle = '';
  protected readonly vide5 = VIDE_5KM;
  protected readonly vide1 = VIDE_1KM;
  private ptsVisibles = false;
  private readonly ptsBruts = new Map<string, number[]>();
  private pts: { cle: string; lat: number[]; lon: number[]; v: number[]; jour: number[]; ref: number[]; cmp: number[]; camps: Campagne[]; grille: Map<number, number[]> } | null = null;
  private ptsOut: number[] = [];
  private ptsJeton = 0;
  private async majPoints() {
    const m = this.map; if (!m) return;
    const visibles = this.hexMesure() && niveau(m) >= ZOOM_POINTS;
    if (visibles !== this.ptsVisibles) { this.ptsVisibles = visibles; this.rafraichir(); }
    if (!visibles) { this.src('qc-pts', vide()); return; }
    const camps = this.campagnes(), o = this.mesOp(), t = this.te();
    const cle = `${camps.map((c) => c.id).join(',')}|${o}|${t}`;
    if (this.pts?.cle !== cle) {
      const jeton = ++this.ptsJeton;
      await Promise.all(camps.filter((c) => !this.ptsBruts.has(c.id)).map(async (c) => { try { this.ptsBruts.set(c.id, await this.store.points(c.id, c.ptsV ?? 1)); } catch (e) { console.error('Points de mesure illisibles', c.id, e); this.erreur.set('Points de mesure illisibles : ' + ((e as { code?: string })?.code ?? 'erreur de lecture')); } }));
      if (jeton !== this.ptsJeton) return;
      const lat: number[] = [], lon: number[] = [], v: number[] = [], jour: number[] = [], ref: number[] = [], cmp: number[] = []; const grille = new Map<number, number[]>();
      for (const c of camps) { const e = this.ptsBruts.get(c.id) ?? []; for (let i = 0; i < e.length; i += PT) if (e[i + 2] === o && e[i + 3] === t) { const k = lat.length; lat.push(e[i]); lon.push(e[i + 1]); v.push(e[i + 4]); jour.push(e[i + 5]); ref.push(e[i + 6]); cmp.push(camps.indexOf(c)); const g = cleGrille(e[i], e[i + 1]); (grille.get(g) ?? grille.set(g, []).get(g)!).push(k); } }
      this.pts = { cle, lat, lon, v, jour, ref, cmp, camps, grille };
      let part = false;
      for (const cp of camps) {
        const hx = await this.store.hexStats(cp.id).catch(() => []); const e = this.ptsBruts.get(cp.id) ?? [];
        let tot = 0; for (const x of hx) if (x.h[0] === 'h' && x.o === o && x.t === t) tot += x.n;
        let st = 0; for (let i = 0; i < e.length; i += PT) if (e[i + 2] === o && e[i + 3] === t) st++;
        if (hx.length && st < tot) part = true;
      }
      this.ptsPartiels.set(part);
    }
    const p = this.pts; if (!p) return;
    const bb = m.getBounds(), py = (bb.getNorth() - bb.getSouth()) * 0.05, px = (bb.getEast() - bb.getWest()) * 0.05;
    const b = { getSouth: () => bb.getSouth() - py, getNorth: () => bb.getNorth() + py, getWest: () => bb.getWest() - px, getEast: () => bb.getEast() + px }; const tech = TECHS[t];
    const idx: number[] = [];
    for (let a = Math.floor(b.getSouth() * 50); a <= Math.floor(b.getNorth() * 50); a++) for (let c = Math.floor(b.getWest() * 50); c <= Math.floor(b.getEast() * 50); c++) {
      for (const i of p.grille.get(cleCell(a, c)) ?? []) if (p.lat[i] >= b.getSouth() && p.lat[i] <= b.getNorth() && p.lon[i] >= b.getWest() && p.lon[i] <= b.getEast()) idx.push(i);
    }
    const s0 = this.sel(); const foc = s0 && estHex(s0.niveau) ? { id: s0.key, ...(s0.key[0] === 'd' ? HEX.hex1 : HEX.hex5) } : null;
    if (foc) { const k = `${cle}|${foc.id}`; if (k !== this.stockCle) { this.stockCle = k; let nb = 0; for (let i = 0; i < p.lat.length; i++) if (hexId(p.lat[i], p.lon[i], foc.flat, foc.prefix) === foc.id) nb++; this.nStock.set(nb); } } else { this.stockCle = ''; this.nStock.set(null); }
    const pas = Math.max(1, Math.ceil(idx.length / MAX_POINTS_VUE));
    const ptsIdx: number[] = []; const couleurs = new Map<number, string>(); const out: { lat: number; lon: number; c: string; f: boolean | undefined }[] = [];
    for (let k = 0; k < idx.length; k += pas) {
      const i = idx[k]; const v = p.v[i]; let col = couleurs.get(v); if (!col) { col = classeSignal(tech, v).couleur; couleurs.set(v, col); }
      ptsIdx.push(i);
      out.push({ lat: p.lat[i], lon: p.lon[i], c: col, f: foc ? hexId(p.lat[i], p.lon[i], foc.flat, foc.prefix) === foc.id : undefined });
    }
    this.ptsOut = ptsIdx;
    this.src('qc-pts', { type: 'FeatureCollection', features: out.map((q) => ({ type: 'Feature' as const, properties: { c: q.c, o: q.f === false ? 0 : 1 }, geometry: { type: 'Point' as const, coordinates: [q.lon, q.lat] } })) });
  }
  /** Fenêtre d'un point de mesure : opérateur, technologie, niveau (2 décimales), date (mois, année) et référence. */
  private ouvrirPoint(ll: { lng: number; lat: number }): boolean {
    const m = this.map, p = this.pts; if (!m || !p || !this.ptsVisibles || !this.ptsOut.length) return false;
    const c0 = m.project([ll.lng, ll.lat]); const z = niveau(m); const r = (z >= 15 ? 8 : z >= 14 ? 7 : z >= 13 ? 6 : z >= 12 ? 5 : 4) + 3;
    let best = -1, bd = r * r;
    for (const i of this.ptsOut) { const q = m.project([p.lon[i], p.lat[i]]); const d = (q.x - c0.x) ** 2 + (q.y - c0.y) ** 2; if (d <= bd) { bd = d; best = i; } }
    if (best < 0) return false;
    const cp = p.camps[p.cmp[best]]; const j = p.jour[best]; const rf = p.ref[best] >= 0 ? cp?.refs?.[p.ref[best]] : '';
    const l = (k: string, v: string) => `<tr><th>${k}</th><td>${v}</td></tr>`;
    new maplibregl.Popup({ offset: 8, className: 'map-pop', maxWidth: '340px' }).setLngLat([p.lon[best], p.lat[best]]).setHTML(`<div class="hexpop"><h4>Point de mesure</h4><table>${[
      l('Opérateur', esc(OPS[this.mesOp()])), l('Technologie', esc(TECHS[this.te()])), l('Niveau de signal', dbm(p.v[best]) + ' dBm'),
      l('Date', j >= 0 ? esc(periodeMois(j, j)) : '—'), l('Référence', esc(rf || '—')),
    ].join('')}</table></div>`).addTo(m);
    return true;
  }
  private map: MlMap | null = null;
  private fondItems: { type: 'Feature'; properties: Record<string, unknown>; geometry: unknown }[] = [];
  private fondCle = '';
  private fondNiv: Niveau = 'commune';
  private survol = -1;
  private readonly bulle = infoBulle();
  private infobulle(n: Niveau, p: ComProps & LimProps & HexProps): string {
    if (estHex(n) && this.mode() === 'mesuree') {
      const i = this.infoHex(p.id);
      const t = i ? `${i.classe.libelle}${i.moy === null ? '' : ' · ' + dbm(i.moy) + ' dBm'} · ${fmt(i.n)} point${i.n > 1 ? 's' : ''}` : 'Non mesuré';
      return `<div class="qt">Hexagone ${p.id}<small>${t}</small></div>`;
    }
    const v = this.valeur(n, this.cleDe(n, p));
    return `<div class="qt">${estHex(n) ? 'Hexagone ' + p.id : n === 'commune' ? p.c : p.n}<small>${v === null ? (this.mode() === 'declaree' ? 'Sans donnée' : 'Non mesuré') : v + ' %'}</small></div>`;
  }

  protected readonly resume = computed(() => { const c = this.communes(), i = this.idx(); return c && i ? { nc: c.features.length, nd: new Set(c.features.map((f) => f.properties.r + '|' + f.properties.d)).size, ra: i.rattachees } : null; });

  /** Rattachement ANSD d'un polygone, selon le niveau. */
  private agg(n: Niveau, key: string): Agg | undefined { if (estHex(n)) return this.hexAgg()?.get(key); const i = this.idx(); return i ? (n === 'commune' ? i.com : n === 'dept' ? i.dep : i.reg).get(key) : undefined; }
  private mes(n: Niveau, key: string): Mes | undefined { const m = this.mesIdx(); return m ? (estHex(n) ? m.hex : n === 'commune' ? m.com : n === 'dept' ? m.dep : m.reg).get(key) : undefined; }
  private valeur(n: Niveau, key: string): number | null {
    if (this.mode() === 'declaree') { const a = this.agg(n, key); return a && a.pop ? pct1(a.cov[this.op()], a.pop) : null; }
    const m = this.mes(n, key); return m && m.vis ? pct1(m.couv, m.vis) : null;
  }
  private cleDe(n: Niveau, p: ComProps | LimProps | HexProps): string { if (estHex(n)) return (p as HexProps).id; p = p as ComProps | LimProps; return n === 'commune' ? cleCom(p as ComProps) : n === 'dept' ? cleDep((p as LimProps).r ?? '', (p as LimProps).n) : norm((p as LimProps).n); }

  protected readonly fiche = computed(() => {
    const s = this.sel(); if (!s) return null;
    this.mesIdx(); this.idx(); this.hexMes(); this.te(); this.op();
    const a = this.agg(s.niveau, s.key); const m = this.mes(s.niveau, s.key);
    const lignesOp = a && a.pop ? [{ nom: 'Tous', op: '', c: '#0d2d61', k: 0 }, ...OPS.map((o, k) => ({ nom: o, op: o as string, c: OP_COLOR[o], k: k + 1 }))].map((x) => ({ ...x, taux: pct1(a.cov[x.k], a.pop) ?? 0, locCov: a.locCov[x.k] })) : [];
    const parents: Sel[] = [];
    if (estHex(s.niveau)) { if (s.dept) { parents.push(this.selDept(s.region, s.dept)); parents.push(this.selReg(s.region)); } }
    else if (s.niveau === 'commune') { parents.push(this.selDept(s.region, s.dept ?? '')); parents.push(this.selReg(s.region)); } else if (s.niveau === 'dept') parents.push(this.selReg(s.region));
    const chemin = estHex(s.niveau) ? (s.dept ? `${cap(s.region)} › ${s.dept} › ${s.arr}` : 'Hors communes') : s.niveau === 'commune' ? `${cap(s.region)} › ${s.dept} › ${s.arr}` : s.niveau === 'dept' ? cap(s.region) : 'Sénégal';
    const hm = this.hexMesure() && estHex(s.niveau) ? this.infoHex(s.key) : null;
    return { titre: s.nom, chemin, km: s.km, agg: a, mes: m, lignesOp, parents, hm };
  });

  private selReg(r: string): Sel { const f = this.limites()?.features.find((x) => x.properties.t === 'r' && x.properties.n === r)?.properties; return { niveau: 'region', key: norm(r), nom: r, region: r, km: f?.km ?? 0 }; }
  private selDept(r: string, d: string): Sel { const f = this.limites()?.features.find((x) => x.properties.t === 'd' && x.properties.r === r && x.properties.n === d)?.properties; return { niveau: 'dept', key: cleDep(r, d), nom: d, region: r, km: f?.km ?? 0 }; }

  protected readonly hits = computed<Hit[]>(() => {
    const t = norm(this.q()); if (t.length < 2) return [];
    const c = this.communes(), l = this.limites(); if (!c || !l) return [];
    const out: Hit[] = [];
    for (const f of l.features) if (norm(f.properties.n).includes(t)) out.push({ sel: f.properties.t === 'r' ? this.selReg(f.properties.n) : this.selDept(f.properties.r!, f.properties.n), label: f.properties.n, sous: f.properties.t === 'r' ? 'Région' : `Département · ${f.properties.r}` });
    for (const f of c.features) { const p = f.properties; if (norm(p.c).includes(t)) out.push({ sel: this.selCom(p), label: p.c, sous: `Commune · ${p.d} · ${p.r}` }); }
    return out.sort((a, b) => (norm(a.label).startsWith(t) ? 0 : 1) - (norm(b.label).startsWith(t) ? 0 : 1)).slice(0, 8);
  });
  private selCom(p: ComProps): Sel { return { niveau: 'commune', key: p.id, nom: p.c, region: p.r, dept: p.d, arr: p.a, km: p.km }; }

  constructor() {
    afterNextRender(() => this.initCarte());
    effect(() => { this.ansd.data(); this.leg(); this.mode(); this.op(); this.te(); this.niveau(); this.idx(); this.mesIdx(); this.hexAgg(); this.hexFc(); this.hexMes(); this.hexExtra(); this.communes(); this.limites(); untracked(() => this.rafraichir()); });
    effect(() => { const s = this.sel(); this.communes(); untracked(() => this.surligner(s)); });
    effect(() => {
      const n = this.niveau(), d = this.ansd.data(), c = this.communes();
      if (!estHex(n) || !d || !c) { untracked(() => { this.hexLoc = null; }); return; }
      const fins = n === 'hexm' ? fetch('/data/hex1m.geojson').then((r) => r.json() as Promise<Fc<HexProps> & { sea?: string[] }>).catch(() => null) : Promise.resolve(null);
      void Promise.all([fetch(`/data/${n === 'hexm' ? 'hex5' : n}.geojson`).then((r) => r.json() as Promise<Fc<HexProps>>), fins]).then(([fc, f1]) => {
        this.hexCom = new Map(c.features.map((f) => [f.properties.id, f.properties]));
        const fin = { f: new Map((f1?.features ?? []).map((x) => [x.properties.id, x])), mer: new Set(f1?.sea ?? []) };
        this.hexLoc = hexParLocalite(d, n); this.hexAgg.set(indexerHex(d, this.hexLoc)); this.hexFc.set({ id: n, fc: n === 'hexm' ? this.grilleMixte(fc, d, fin) : fc });
        this.mesTick.update((v) => v + 1);
      }).catch(() => this.erreur.set('Grille hexagonale introuvable.'));
    });
    effect(() => {
      this.mesTick(); const d = this.ansd.data(), i = this.idx(); const camps = this.campagnes(); const t = this.te(), o = this.mesOp(); const mode = this.mode();
      if (!d || !i || mode !== 'mesuree' || !camps.length) { untracked(() => this.mesIdx.set(null)); return; }
      const p = this.sv();
      void this.store.merged(camps.map((c) => c.id)).then((rows) => this.mesIdx.set(indexerMesures(d, i, rows, o, t, p, this.hexLoc ?? undefined)));
    });
    effect(() => {
      const d = this.ansd.data(), c = this.communes();
      if (d && c) untracked(() => this.idx.set(indexer(d, c.features.map((f) => f.properties))));
    });
    effect(() => { if (this.vue() === 'carte') setTimeout(() => this.map?.resize(), 60); });
    effect(() => { this.mode(); this.niveau(); this.mesOp(); this.te(); this.campagnes(); this.hexMesure(); this.sel(); untracked(() => void this.majPoints()); });
    // Statistiques par hexagone de toutes les campagnes, pour l'opérateur et la technologie choisis
    effect(() => {
      const n = this.niveau(), mode = this.mode(), camps = this.campagnes(), o = this.mesOp(), t = this.te(), d = this.ansd.data();
      if (mode !== 'mesuree' || !estHex(n) || !camps.length || (n === 'hexm' && !d)) { untracked(() => { this.hexMes.set(null); this.hexAncien.set(false); }); return; }
      void Promise.all(camps.map(async (c) => ({ c, x: await this.store.hexStats(c.id) })))
        .then((par) => { this.hexAncien.set(par.some((p) => !p.c.hexV)); this.hexMes.set(indexerHexMes(par, n, o, t, d ? cellulesUrbaines(d) : undefined)); })
        .catch(() => this.erreur.set('Mesures par hexagone indisponibles.'));
    });
    effect(() => {
      const hm = this.hexMes(), h = this.hexFc(), c = this.communes();
      if (!hm || !h || !c) { untracked(() => { if (this.hexExtra().length) this.hexExtra.set([]); }); return; }
      const deja = new Set(h.fc.features.map((f) => f.properties.id));
      const kmDe = (id: string) => Math.round(((Math.sqrt(3) / 2) * (HEX[grilleDe(id)].flat / 1000) ** 2) * 100) / 100;
      const extra = [...hm.mesures].filter((id) => (h.id === 'hexm' || id[0] === HEX[h.id].prefix) && !deja.has(id)).sort().map((id) => {
        const [la, lo] = hexCentre(id); const com = untracked(() => this.communeA(lo, la));
        if (com) this.hexCom.set(com.id, com);
        return { type: 'Feature' as const, properties: { id, km: kmDe(id), c: com?.id ?? '' }, geometry: { type: 'Polygon', coordinates: hexPolygone(id) } };
      });
      untracked(() => { const prev = this.hexExtra(); if (prev.length !== extra.length || prev.some((f, i) => f.properties.id !== extra[i].properties.id)) this.hexExtra.set(extra); });
    });
    // Repère au centre de l'hexagone choisi : nombre de points et fiche des mesures
    effect(() => { this.sel(); this.hexMes(); this.te(); this.op(); this.hexMesure(); untracked(() => this.majPin()); });
  }

  private majPin() {
    const pins = this.pins; if (!pins) return;
    pins.vider();
    const s = this.sel(); if (!s || !this.hexMesure() || !estHex(s.niveau)) return;
    const i = this.infoHex(s.key); if (!i) return;
    const [la, lo] = hexCentre(s.key);
    const el = document.createElement('div'); el.className = 'hexpin'; el.innerHTML = `<div>${fmt(i.n)}</div>`;
    pins.repere(la, lo, el, { popup: this.popupHex(s.key), ouvert: true, titre: `${fmt(i.n)} points de mesure` });
  }

  ngOnInit() {
    void this.ansd.init();
    void Promise.all([fetch('/data/communes.geojson').then((r) => r.json()), fetch('/data/limites.geojson').then((r) => r.json())])
      .then(([c, l]) => { this.communes.set(c as Fc<ComProps>); this.limites.set(l as Fc<LimProps>); })
      .catch(() => this.erreur.set('Fonds de carte administratifs introuvables.'));
  }
  ngOnDestroy() { this.map?.remove(); }


  protected readonly importBusy = signal(false);
  protected readonly importErr = signal('');
  protected async choisirFichier(ev: Event) {
    const inp = ev.target as HTMLInputElement; const f = inp.files?.[0]; inp.value = ''; if (!f) return;
    this.importBusy.set(true); this.importErr.set(''); this.sel.set(null);
    try { await this.ansd.importFile(f, f.name.replace(/\.[^.]+$/, '')); } catch (e) { this.importErr.set(e instanceof Error && e.message ? e.message : 'Fichier illisible.'); } finally { this.importBusy.set(false); }
  }
  protected setNiveau(n: Niveau) { this.sel.set(null); this.niveau.set(n); }
  protected setMode(m: Mode) { this.mode.set(m); if (m === 'mesuree' && this.op() === 0) this.op.set(1); }
  protected choisir(s: Sel) { this.q.set(''); this.sel.set(s); this.ajuster(s); }

  private initCarte() {
    const m = creerCarte(this.host().nativeElement, { centre: [14.5, -14.5], zoom: 7, zoomCtl: 'bottom-right', echelle: 'bottom-right' });
    ajouterExportCarte(m, 'carte-qos', () => this.wrap().nativeElement);
    quandPrete(m, () => this.monter(m));
  }

  private monter(m: MlMap) {
    const v = vide();
    for (const id of ['qc-fond', 'qc-routes', 'qc-traits', 'qc-sel', 'qc-hover', 'qc-pts']) m.addSource(id, { type: 'geojson', data: v });
    m.addLayer({ id: 'qc-fond-fill', type: 'fill', source: 'qc-fond', paint: { 'fill-color': ['get', '_fc'], 'fill-opacity': ['get', '_fo'] } });
    m.addLayer({ id: 'qc-fond-line', type: 'line', source: 'qc-fond', layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', '_lc'], 'line-width': ['get', '_lw'], 'line-opacity': ['get', '_lo'] } });
    m.addLayer({ id: 'qc-routes', type: 'line', source: 'qc-routes', layout: { visibility: 'none' }, paint: { 'line-color': ['match', ['get', 'c'], 'a', '#b42318', 't', '#d9480f', 'p', '#c77d0a', 's', '#6b7280', '#9aa3b2'], 'line-width': ['match', ['get', 'c'], 'a', 2.4, 't', 2, 'p', 1.5, 's', 1, 0.8], 'line-opacity': 0.85 } });
    m.addLayer({ id: 'qc-traits', type: 'line', source: 'qc-traits', layout: { 'line-join': 'round', visibility: this.limitesVisibles() ? 'visible' : 'none' }, paint: { 'line-color': '#0d2d61', 'line-width': 2.2, 'line-opacity': 0.9 } });
    m.addLayer({ id: 'qc-hover', type: 'line', source: 'qc-hover', layout: { 'line-join': 'round' }, paint: { 'line-color': '#0d2d61', 'line-width': 2.5 } });
    m.addLayer({ id: 'qc-sel', type: 'line', source: 'qc-sel', layout: { 'line-join': 'round' }, paint: { 'line-color': '#0d2d61', 'line-width': 3.5 } });
    m.addLayer({
      id: 'qc-pts', type: 'circle', source: 'qc-pts', minzoom: zl(ZOOM_POINTS), layout: { 'circle-sort-key': ['get', 'o'] },
      paint: { 'circle-radius': ['step', ['zoom'], 3.2, zl(11), 4, zl(12), 5, zl(13), 6, zl(14), 7, zl(15), 8], 'circle-color': ['get', 'c'], 'circle-opacity': ['case', ['==', ['get', 'o'], 0], 0.22, 1], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5, 'circle-stroke-opacity': ['case', ['==', ['get', 'o'], 0], 0.22, 1] },
    });
    m.on('mousemove', 'qc-fond-fill', (e) => {
      const k = e.features?.[0]?.properties?.['_k'] as number | undefined; const it = k === undefined ? undefined : this.fondItems[k]; if (!it || k === undefined) return;
      m.getCanvas().style.cursor = 'pointer';
      if (k !== this.survol) {
        this.survol = k; this.src('qc-hover', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: it.geometry as GeoJSON.Geometry }] });
        this.bulle.setHTML(this.infobulle(this.fondNiv, it.properties as never));
      }
      this.bulle.setLngLat(e.lngLat).addTo(m);
    });
    m.on('mouseleave', 'qc-fond-fill', () => { this.survol = -1; this.src('qc-hover', vide()); this.bulle.remove(); m.getCanvas().style.cursor = ''; });
    m.on('mousemove', 'qc-routes', (e) => {
      const p = (e.features?.[0]?.properties ?? {}) as { n?: string; f?: string }; const t = [p.f, p.n].filter(Boolean).join(' · ');
      if (t) this.bulle.setLngLat(e.lngLat).setText(t).addTo(m); else this.bulle.remove();
    });
    m.on('mouseleave', 'qc-routes', () => this.bulle.remove());
    m.on('click', (e) => {
      if ((e.originalEvent.target as HTMLElement | null)?.closest('.maplibregl-marker, .maplibregl-popup')) return;
      const cal = [...this.calques.values()]; const ids = cal.flatMap((c) => c.ids);
      const hit = ids.length ? m.queryRenderedFeatures(e.point, { layers: ids }) : [];
      if (hit.length) {
        const h = cal.find((c) => c.ids.includes(hit[0].layer.id))?.html((hit[0].properties ?? {}) as Record<string, unknown>);
        if (h) { new maplibregl.Popup({ className: 'map-pop', maxWidth: '340px' }).setLngLat(e.lngLat).setHTML(h).addTo(m); return; }
      }
      if (this.ouvrirPoint(e.lngLat)) return;
      const k = m.queryRenderedFeatures(e.point, { layers: ['qc-fond-fill'] })[0]?.properties?.['_k'] as number | undefined;
      const it = k === undefined ? undefined : this.fondItems[k]; if (!it) return;
      const n = this.fondNiv; const p = it.properties as unknown as ComProps & LimProps & HexProps;
      this.sel.set(estHex(n) ? this.selHex(p) : n === 'commune' ? this.selCom(p) : n === 'dept' ? this.selDept(p.r!, p.n) : this.selReg(p.n));
    });
    m.on('moveend', () => void this.majPoints());
    this.pins = new Couches(m, 'pin');
    this.map = m; this.rafraichir(); this.surligner(this.sel()); this.majPin(); void this.majPoints(); void this.restaurer();
  }

  private feats(n: Niveau): { properties: ComProps & LimProps & HexProps }[] {
    const c = this.communes(), l = this.limites(); if (!c || !l) return [];
    if (estHex(n)) { const h = this.hexFc(); return h && h.id === n ? ([...h.fc.features, ...this.hexExtra()] as never) : []; }
    return (n === 'commune' ? c.features : l.features.filter((f) => f.properties.t === (n === 'region' ? 'r' : 'd'))) as never;
  }
  private selHex(p: HexProps): Sel { const c = this.hexCom.get(p.c); return { niveau: this.niveau(), key: p.id, nom: 'Hexagone ' + p.id, region: c?.r ?? '', dept: c?.d, arr: c?.c, km: p.km }; }
  private cibles(s: Sel): { properties: ComProps & LimProps & HexProps }[] { return this.feats(s.niveau).filter((x) => (estHex(s.niveau) ? x.properties.id === s.key : s.niveau === 'commune' ? x.properties.id === s.key : this.cleDe(s.niveau, x.properties) === s.key)); }
  private style(n: Niveau, p: ComProps | LimProps | HexProps): Sty {
    if (estHex(n) && this.mode() === 'mesuree') {
      const i = this.infoHex((p as HexProps).id);
      const id = (p as HexProps).id;
      const fc = i ? i.classe.couleur : videHex(id); const fin = id[0] === 'd';
      return { fillColor: fc, fillOpacity: this.ptsVisibles ? (i ? 0.3 : 0.28) : (i ? 0.85 : fin ? 0.8 : 0.5), color: this.ptsVisibles ? '#0d2d61' : fin ? fc : '#ffffff', weight: this.ptsVisibles ? 1 : fin ? 0.8 : 0.6, opacity: this.ptsVisibles ? 0.55 : 0.9 };
    }
    const v = this.valeur(n, this.cleDe(n, p));
    const fc = this.couleur(v);
    return { fillColor: estHex(n) && v === null ? videHex((p as HexProps).id) : fc, fillOpacity: estHex(n) && v === null ? 0.5 : 0.78, color: '#ffffff', weight: n === 'commune' || estHex(n) ? 0.6 : 1.2, opacity: 0.9 };
  }

  private rafraichir() {
    const m = this.map, c = this.communes(), l = this.limites(); if (!m || !c || !l) return;
    if (!this.ansd.data()) { this.fondCle = ''; this.fondItems = []; this.src('qc-fond', vide()); this.src('qc-traits', vide()); this.src('qc-sel', vide()); return; }
    const n = this.niveau();
    const items = this.feats(n);
    if (estHex(n) && !items.length) return;
    const cle = `${n}|${this.hexExtra().length}`;
    if (this.fondCle !== cle) {
      this.fondCle = cle; this.fondNiv = n; this.survol = -1; this.src('qc-hover', vide());
      this.fondItems = items.map((f, k) => ({ type: 'Feature' as const, properties: { ...f.properties, _k: k }, geometry: (f as unknown as { geometry: unknown }).geometry }));
      // Départements et communes : seul leur propre découpage est tracé (pas de contours de régions par-dessus)
      this.src('qc-traits', n !== 'dept' && n !== 'commune' ? ({ type: 'FeatureCollection', features: l.features.filter((f) => f.properties.t === 'r') } as never) : vide());
      const b = this.sel() ? null : boite(this.fondItems);
      if (b) m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 10, animate: false });
    }
    for (const it of this.fondItems) { const st = this.style(this.fondNiv, it.properties as unknown as ComProps); Object.assign(it.properties, { _fc: st.fillColor, _fo: st.fillOpacity, _lc: st.color, _lw: st.weight, _lo: st.opacity }); }
    this.src('qc-fond', { type: 'FeatureCollection', features: this.fondItems as never });
  }

  private surligner(s: Sel | null) {
    if (!this.map) return;
    if (!s) { this.src('qc-sel', vide()); return; }
    this.src('qc-sel', { type: 'FeatureCollection', features: this.cibles(s).map((x) => ({ type: 'Feature' as const, properties: {}, geometry: (x as unknown as { geometry: GeoJSON.Geometry }).geometry })) });
  }
  private ajuster(s: Sel) {
    if (!this.map) return;
    const b = boite(this.cibles(s) as unknown as { geometry?: unknown }[]);
    if (b) this.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 30, maxZoom: zl(12) });
  }

  /** Lignes du tableau exporté : une par zone du niveau affiché. */
  protected readonly lignes = computed(() => {
    const n = this.niveau(); this.idx(); this.mesIdx(); this.hexAgg(); this.hexFc(); this.hexExtra(); this.hexMes();
    const items = this.feats(n).map((f) => { const p = f.properties; return estHex(n)
      ? { nom: 'Hexagone ' + p.id, reg: this.hexCom.get(p.c)?.r ?? '', dep: this.hexCom.get(p.c)?.d ?? '', km: p.km, k: p.id }
      : n === 'commune' ? { nom: p.c, reg: p.r, dep: p.d, km: p.km, k: p.id }
      : { nom: p.n, reg: p.t === 'r' ? p.n : p.r!, dep: p.t === 'd' ? p.n : '', km: p.km, k: this.cleDe(n, p) }; });
    return items.map((x) => ({ ...x, a: this.agg(n, x.k) ?? aggVide(), m: this.mes(n, x.k) ?? mesVide() }));
  });

  protected csv() {
    const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    const n = this.niveau(); const mesure = this.mode() === 'mesuree';
    const tete = ['Zone', 'Région', 'Département', 'Surface (km²)', 'Localités ANSD', 'Population', 'Couverture population — tous (%)', 'Orange (%)', 'Yas (%)', 'Expresso (%)'];
    const hexM = this.hexMesure();
    if (hexM) tete.push(`Points de mesure (${OPS[this.mesOp()]} ${TECHS[this.te()]})`, 'Niveau moyen (dBm)', 'Légende', 'Date', 'Référence');
    else if (mesure) tete.push(`Localités visitées (${OPS[this.mesOp()]} ${TECHS[this.te()]})`, 'Couvertes', 'Non couvertes', 'Non concluantes');
    const rows = this.lignes().map((x) => {
      const base = [x.nom, x.reg, x.dep, x.km, x.a.loc, x.a.pop, ...[0, 1, 2, 3].map((k) => pct1(x.a.cov[k], x.a.pop) ?? '')];
      if (hexM) { const i = this.infoHex(x.k); return [...base, ...(i ? [i.n, i.moy === null ? '' : dbm(i.moy), i.classe.libelle, i.periode, i.refs] : ['', '', 'Non mesuré', '', ''])]; }
      return [...base, ...(mesure ? [x.m.vis, x.m.couv, x.m.non, x.m.nc] : [])];
    });
    const nom = `carte-qos-${n}-${new Date().toISOString().slice(0, 10)}.csv`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [tete, ...rows].map((r) => r.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = nom; audit('EXPORT', nom); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
}
