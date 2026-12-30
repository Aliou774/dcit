import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from './auth.service';
import { HomeCinema, CinemaStat } from './home-cinema';
import { InterfStore } from '../features/interferences/services/interf-store.service';
import { PlainteStore } from '../features/interferences/services/plainte-store.service';
import { QosStore } from '../features/qos/qos.store';

@Component({
  selector: 'app-home',
  imports: [RouterLink, HomeCinema],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-home-cinema [hello]="hello()" [stats]="cinemaStats()" />

    @if (denied) { <p class="denied wrapd" role="alert">Cette rubrique n’est pas accessible avec votre fonction. Contactez un directeur de département si votre profil doit évoluer.</p> }

    <section class="live-wrap" aria-label="Activité en direct">
      <div class="kpis">
        @for (k of kpis(); track k.label) {
          <a class="kpi" [routerLink]="k.link"><span class="kv">{{ k.value }}</span><span class="kl">{{ k.label }}</span><span class="kd" [class.hot]="k.hot">{{ k.hint }}</span></a>
        }
      </div>
      <div class="duo">
        <div class="panel">
          <h2>À traiter maintenant</h2>
          @for (t of todo(); track t.key) {
            <a class="row2" [routerLink]="t.link" [queryParams]="t.q"><i class="dotc" [style.background]="t.color"></i><span class="rt"><b>{{ t.title }}</b><small>{{ t.sub }}</small></span><span class="rc">{{ t.cta }}</span></a>
          } @empty { <p class="muted">Rien en attente : toutes les plaintes sont prises en charge.</p> }
        </div>
        <div class="panel">
          <h2>Activité récente</h2>
          @for (f of feed(); track f.key) {
            <a class="row2" [routerLink]="f.link" [queryParams]="f.q"><i class="dotc" [style.background]="f.color"></i><span class="rt"><b>{{ f.title }}</b><small>{{ f.sub }}</small></span><span class="rw">{{ f.when }}</span></a>
          } @empty { <p class="muted">Aucune activité enregistrée pour le moment.</p> }
        </div>
      </div>
    </section>
  `,
  styles: `
    .denied { background: #fff4e5; color: #5a3a00; border: 1px solid #f0b45b; border-radius: 12px; padding: 10px 14px; font-weight: 600; max-width: 60ch; }
    :host { display: block; }
    .wrapd { margin: 18px 32px 0; }
    .live-wrap { max-width: 1240px; margin: -46px auto 0; padding: 0 32px; position: relative; z-index: 4; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); background: #fff; border-radius: 22px; box-shadow: 0 22px 60px rgba(8, 30, 80, .22); overflow: hidden; }
    .kpi { display: grid; gap: 2px; padding: 22px 26px; text-decoration: none; color: inherit; border-right: 1px solid #e4ecf8; transition: background .2s; }
    .kpi:last-child { border-right: 0; } .kpi:hover { background: #f4f8ff; }
    .kv { font-size: 38px; font-weight: 800; letter-spacing: -.035em; color: var(--navy-800); line-height: 1.1; }
    .kl { font-size: 13.5px; font-weight: 600; color: var(--ink-soft); } .kd { font-size: 12.5px; font-weight: 700; color: #1b8a5a; } .kd.hot { color: #c8323a; }
    .duo { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; margin-top: 20px; }
    .panel { background: rgba(255, 255, 255, .94); border-radius: 20px; padding: 20px 22px 12px; box-shadow: var(--shadow); }
    .panel h2 { font-size: 17px; font-weight: 800; margin: 0 0 8px; letter-spacing: -.01em; }
    .row2 { display: flex; align-items: center; gap: 12px; padding: 11px 6px; border-top: 1px solid #eaf0fa; text-decoration: none; color: inherit; border-radius: 10px; transition: background .15s; }
    .row2:hover { background: #f1f6fd; }
    .dotc { flex: none; width: 10px; height: 10px; border-radius: 50%; }
    .rt { display: flex; flex-direction: column; min-width: 0; flex: 1; } .rt b { font-size: 14px; } .rt small { font-size: 12.5px; color: var(--ink-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rc { font-size: 12.5px; font-weight: 700; color: var(--blue-600); white-space: nowrap; } .rw { font-size: 12px; color: var(--ink-faint); white-space: nowrap; }
    .muted { color: var(--ink-faint); padding: 10px 6px 14px; }
    @media (max-width: 900px) { .live-wrap { padding: 0 16px; margin-top: -30px; } .duo { grid-template-columns: 1fr; } .kpi { border-right: 0; border-bottom: 1px solid #e4ecf8; } .wrapd { margin: 14px 16px 0; } }
    .live-wrap { margin-bottom: 56px; }
  `,
})
export class HomePage {
  protected readonly denied = new URLSearchParams(location.search).get('acces') === 'refuse';
  protected readonly auth = inject(AuthService);

  private readonly plaintes = inject(PlainteStore);
  private readonly pvs = inject(InterfStore);
  private readonly qos = inject(QosStore);
  protected readonly hello = computed(() => (this.auth.cloud ? 'Bonjour ' + (this.auth.user()?.name ?? '') : 'Bienvenue'));

  private readonly counts = computed(() => {
    const now = new Date(), m = now.getMonth(), y = now.getFullYear();
    const pl = this.plaintes.items(), pv = this.pvs.items(), tk = this.qos.items();
    return {
      nouvelles: pl.filter((p) => p.statut === 'NOUVELLE').length,
      enCours: pl.filter((p) => p.statut === 'EN_COURS').length,
      pvMois: pv.filter((d) => { const t = new Date(d.createdAt); return t.getMonth() === m && t.getFullYear() === y; }).length,
      pvTotal: pv.length,
      tickets: tk.filter((t) => t.statut === 'EN_ATTENTE' || t.statut === 'EN_COURS').length,
      resolus: tk.filter((t) => t.statut === 'RESOLU').length,
    };
  });

  protected readonly cinemaStats = computed<(CinemaStat | null)[]>(() => {
    const c = this.counts();
    return [
      { value: String(c.pvMois), label: 'PV établis ce mois-ci' },
      { value: String(c.pvTotal + this.plaintes.items().length), label: 'plaintes et PV enregistrés' },
      null,
      { value: String(c.tickets), label: 'tickets de suivi ouverts' },
    ];
  });

  protected readonly kpis = computed(() => {
    const c = this.counts();
    return [
      { label: 'Plaintes à traiter', value: String(c.nouvelles), hint: c.nouvelles ? 'Prise en charge attendue' : 'Tout est pris en charge', hot: c.nouvelles > 0, link: '/interferences/plainte' },
      { label: 'Plaintes en cours', value: String(c.enCours), hint: 'Interventions en cours', hot: false, link: '/interferences/plainte' },
      { label: 'PV ce mois-ci', value: String(c.pvMois), hint: c.pvTotal + ' PV au total', hot: false, link: '/interferences/registre' },
      { label: 'Tickets QoS ouverts', value: String(c.tickets), hint: c.resolus ? c.resolus + ' à clôturer' : 'Suivi opérateurs', hot: false, link: '/qos/suivi' },
    ];
  });

  protected readonly todo = computed(() => {
    const pl = this.plaintes.items().filter((p) => p.statut === 'NOUVELLE').slice(0, 3).map((p) => ({
      key: 'p' + p.id, title: `Plainte ${p.numero} · ${p.localite}`, sub: `${p.structure} — ${p.description}`, cta: 'Ouvrir', color: '#e5484d', link: '/interferences/plainte', q: { id: p.id } }));
    const tk = this.qos.items().filter((t) => t.statut === 'EN_ATTENTE').slice(0, 2).map((t) => ({
      key: 't' + t.id, title: `Ticket QoS · ${t.pvNumero}`, sub: `${t.raisonSociale} · ${t.zone}`, cta: 'Traiter', color: '#f5b83d', link: '/qos/suivi', q: { ticket: t.id } }));
    return [...pl, ...tk].slice(0, 5);
  });

  protected readonly feed = computed(() => {
    const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : new Date(iso).toLocaleDateString('fr-FR'); };
    const a = this.plaintes.items().map((p) => ({ key: 'p' + p.id, at: p.createdAt, title: `Nouvelle plainte · ${p.localite}`, sub: `${p.structure} · ${p.ownerName}`, color: '#f5b83d', link: '/interferences/plainte', q: { id: p.id } }));
    const b = this.pvs.items().map((d) => ({ key: 'd' + d.id, at: d.createdAt, title: `PV ${d.numero}`, sub: `${d.raisonSociale} · ${d.ownerName}`, color: '#2f7ad0', link: '/interferences/registre', q: { pv: d.id } }));
    return [...a, ...b].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 5).map((e) => ({ ...e, when: ago(e.at) }));
  });
}
