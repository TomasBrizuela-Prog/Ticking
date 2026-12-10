import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

@Component({
  selector: 'app-forbidden',
  imports: [Button, EmptyState, RouterLink],
  template: `
    <section class="page" aria-label="Sin permiso">
      <app-empty-state
        heading="No tenés acceso a esta página"
        text="Tu cuenta no tiene permiso para verla. Si creés que es un error, pedile acceso a un administrador."
      >
        <a appButton routerLink="/">Volver al inicio</a>
      </app-empty-state>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Forbidden {}
