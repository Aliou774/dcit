import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IfReleves } from '../components/if-releves';

@Component({
  selector: 'if-lieu',
  imports: [IfReleves],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-head"><div>
        <div class="eyebrow">Analyse du spectre · Lieu signalé</div>
        <h1>Localisation de la source</h1>
      </div></header>
      <if-releves />
    </div>
  `,
})
export class IfLieu {}
