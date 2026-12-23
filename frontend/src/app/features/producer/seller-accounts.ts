import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { SellerAccount } from '../../core/backoffice/backoffice.models';
import { PRODUCER_REPOSITORY } from '../../core/backoffice/backoffice.repositories';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';

const STATUS_LABELS: Record<SellerAccount['status'], string> = {
  connected: 'Conectada',
  broken: 'Hay que volver a conectarla',
  not_connected: 'Sin conectar',
};

/** Where each organization connects the Mercado Pago account it is paid in. */
@Component({
  selector: 'app-seller-accounts',
  imports: [Button, EmptyState],
  template: `
    <div class="page">
      <h1 class="page-title">Cobros</h1>
      <p class="muted-text">
        Cada venta se acredita en la cuenta de Mercado Pago de la productora. Ticking solo se queda
        con el cargo por servicio.
      </p>
      @if (message()) {
        <p class="notice" role="status">{{ message() }}</p>
      }
      @if (accounts(); as list) {
        @for (account of list; track account.organizationId) {
          <section class="panel" [attr.aria-label]="account.organizationName">
            <div class="page-head">
              <h2 class="panel-title">{{ account.organizationName }}</h2>
              <span class="badge" [class.is-alert]="account.status === 'broken'">
                {{ labels[account.status] }}
              </span>
            </div>
            @if (account.status !== 'not_connected') {
              <p class="muted-text">
                Cuenta de Mercado Pago {{ account.mpUserId }}, conectada el
                {{ day(account.connectedAt) }}.
              </p>
            } @else if (account.accountRequired) {
              <p class="muted-text">Sin una cuenta conectada no se puede publicar ni vender.</p>
            } @else {
              <p class="muted-text">Los pagos son simulados: podés publicar sin conectar una.</p>
            }
            <div class="actions-row">
              <button appButton type="button" (click)="connect(account)">
                {{ account.status === 'not_connected' ? 'Conectar' : 'Volver a conectar' }}
                Mercado Pago
              </button>
              @if (account.status !== 'not_connected') {
                @if (confirming() === account.organizationId) {
                  <span class="muted-text">
                    No vas a poder vender ni reembolsar hasta conectarla de nuevo.
                  </span>
                  <button type="button" class="link-button" (click)="disconnect(account)">
                    Sí, desconectar
                  </button>
                  <button type="button" class="link-button" (click)="confirming.set('')">No</button>
                } @else {
                  <button
                    type="button"
                    class="link-button"
                    (click)="confirming.set(account.organizationId)"
                  >
                    Desconectar
                  </button>
                }
              }
            </div>
          </section>
        } @empty {
          <app-empty-state
            heading="No pertenecés a ninguna productora"
            text="Solo quienes integran una productora pueden conectar su cuenta."
          />
        }
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SellerAccounts implements OnInit {
  private readonly repository = inject(PRODUCER_REPOSITORY);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);

  protected readonly labels = STATUS_LABELS;
  protected readonly accounts = signal<SellerAccount[] | null>(null);
  protected readonly confirming = signal('');
  protected readonly message = signal('');

  /** Also where Mercado Pago sends the browser back, with a code and the state. */
  ngOnInit(): void {
    const query = this.route.snapshot.queryParamMap;
    const code = query.get('code');
    const state = query.get('state');
    if (!code || !state) {
      this.load();
      return;
    }
    // The code works once, so it leaves the address bar. Navigating would replace this component.
    this.location.replaceState('/producer/payments');
    this.repository.completeConnection(code, state).subscribe({
      next: (account) => {
        this.message.set(`Conectamos la cuenta de ${account.organizationName}.`);
        this.load();
      },
      error: () => {
        this.message.set('No pudimos conectar la cuenta. Probá conectarla de nuevo.');
        this.load();
      },
    });
  }

  protected day(instant: string | null): string {
    return instant ? new Date(instant).toLocaleDateString('es-AR') : '';
  }

  protected connect(account: SellerAccount): void {
    this.repository.connectSeller(account.organizationId).subscribe({
      next: (url) => this.document.location.assign(url),
      error: () => this.message.set('La conexión con Mercado Pago todavía no está disponible.'),
    });
  }

  protected disconnect(account: SellerAccount): void {
    this.confirming.set('');
    this.repository.disconnectSeller(account.organizationId).subscribe({
      next: () => {
        this.message.set(`Desconectamos la cuenta de ${account.organizationName}.`);
        this.load();
      },
      error: (error: unknown) =>
        this.message.set(
          error instanceof HttpErrorResponse && error.status === 409
            ? 'No podés desconectarla mientras haya pagos o reembolsos en curso. Probá de nuevo cuando se resuelvan.'
            : 'No pudimos desconectarla. Probá de nuevo.',
        ),
    });
  }

  private load(): void {
    this.repository.getSellerAccounts().subscribe((accounts) => this.accounts.set(accounts));
  }
}
