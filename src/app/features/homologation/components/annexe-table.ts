import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { fmtDate } from '../engine/text-utils';
import { AnnexeKey } from '../models';
import { AnnexeView } from '../io/annexe-docx';

interface Row { label: string; value: string; key?: AnnexeKey }

/** Annexe technique : une ligne par information extraite, avec le document d'où elle provient. */
@Component({
  selector: 'app-annexe-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="table-wrap">
      <table class="data">
        <tbody>
          @for (r of rows(); track r.label) {
            <tr>
              <th scope="row">{{ r.label }}</th>
              <td>@if (r.value) { {{ r.value }} } @else { <span class="badge neutral">Non trouvé</span> }</td>
              @if (sources()) { <td class="src muted small">{{ r.key ? sources()![r.key] ?? '' : '' }}</td> }
            </tr>
          }
          <tr>
            <th scope="row">Bandes de fréquences et technologies</th>
            <td>
              @if (a().technologies.length) {
                <table class="inner"><thead><tr><th>Technologie</th><th>Bandes de fréquences</th></tr></thead>
                  <tbody>@for (t of a().technologies; track t.technologie) { <tr><td>{{ t.technologie }}</td><td>{{ t.bandes }}</td></tr> }</tbody></table>
              } @else { <span class="badge neutral">Non trouvé</span> }
            </td>
            @if (sources()) { <td class="src muted small">{{ sources()!['technologies'] ?? '' }}</td> }
          </tr>
          @for (n of normes(); track n.label) {
            <tr><th scope="row">{{ n.label }}</th><td>@if (n.items.length) { {{ n.items.join(' ; ') }} } @else { <span class="badge neutral">Non trouvé</span> }</td>@if (sources()) { <td class="src muted small">{{ n.items.length ? (sources()!['normes'] ?? '') : '' }}</td> }</tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    table.data th[scope=row] { background: transparent; text-transform: none; letter-spacing: 0; font-size: 13px; text-align: left; width: 30%; color: var(--ink-soft); font-weight: 600; vertical-align: top; }
    td { white-space: normal; overflow-wrap: anywhere; }
    .src { width: 22%; word-break: break-word; }
    .inner { border-collapse: collapse; width: auto; min-width: 280px; } .inner th, .inner td { padding: 4px 14px 4px 0; text-align: left; font-size: 13px; background: transparent; color: inherit; text-transform: none; letter-spacing: 0; border: none; }
    .inner th { color: var(--ink-soft); font-weight: 600; border-bottom: 1px solid var(--line); }
  `,
})
export class AnnexeTable {
  readonly a = input.required<AnnexeView>();
  readonly sources = input<Partial<Record<AnnexeKey, string>> | null>(null);

  protected readonly rows = computed<Row[]>(() => {
    const a = this.a();
    const d = a.demandeur;
    const rows: Row[] = [];
    if (a.numeroAgrement) rows.push({ label: 'Certificat d’agrément n°', value: a.numeroAgrement, key: 'numeroAgrement' });
    if (a.dateDemande) rows.push({ label: 'Demande en date du', value: fmtDate(a.dateDemande), key: 'dateDemande' });
    if (d.societe || d.nom) rows.push({ label: 'Demandeur', value: [d.societe, d.nom && `${d.nom}${d.fonction ? `, ${d.fonction}` : ''}`, d.adresse, d.email, d.telephone && `Tél. ${d.telephone}`].filter(Boolean).join(' — '), key: 'demandeur' });
    rows.push(
      { label: 'Désignation de l’équipement', value: a.designation, key: 'designation' },
      { label: 'Marque / type de l’équipement', value: [a.marque, a.modele].filter(Boolean).join(' '), key: 'marque' },
    );
    if (a.modeles.length > 1) rows.push({ label: 'Références couvertes', value: a.modeles.join(', ') });
    rows.push(
      { label: 'Nom du constructeur', value: [a.constructeur, a.paysConstructeur].filter(Boolean).join(', '), key: 'constructeur' },
      { label: 'Espacement des canaux', value: a.espacement, key: 'espacement' },
      { label: 'Type de modulation', value: a.modulation, key: 'modulation' },
      { label: 'Type d’antenne', value: a.typeAntenne, key: 'typeAntenne' },
      { label: 'Gain de l’antenne', value: a.gainAntenne, key: 'gainAntenne' },
      { label: 'Puissance', value: a.puissance, key: 'puissance' },
    );
    return rows;
  });

  protected readonly normes = computed(() => {
    const n = this.a().normes;
    const l = [
      { label: 'Conformité — EMC', items: n.emc },
      { label: 'Conformité — Spectre radioélectrique', items: n.spectre },
      { label: 'Conformité — Santé et sécurité', items: n.sante },
    ];
    if (n.autres.length) l.push({ label: 'Autres références', items: n.autres });
    return l;
  });
}
