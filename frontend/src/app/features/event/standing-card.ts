import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { Button } from '../../shared/button/button';
import { Price } from '../../shared/price/price';
import { MAX_QUANTITY } from '../seat-selection/seat-selection.store';
import { PriceCell } from './price-board';

const STATUS = { available: 'Disponible', low: 'Quedan pocas', soldOut: 'Agotado' };

/** A standing zone: there is no seat to pick, only how many, and it goes straight to paying. */
@Component({
  selector: 'app-standing-card',
  imports: [Button, Price],
  template: `
    @let zone = cell();
    <div class="name">
      <h3 class="senal">{{ zone.name }}</h3>
      <p>
        <span class="availability-dot" [attr.data-level]="zone.level"></span>
        {{ status() }}. Entrada general, de pie.
      </p>
    </div>
    <app-price class="price" [amount]="zone.price" />
    @if (zone.level !== 'soldOut') {
      <div class="buy">
        <div class="stepper" role="group" [attr.aria-label]="'Entradas de ' + zone.name">
          <button
            type="button"
            aria-label="Una entrada menos"
            [disabled]="quantity() <= 1"
            (click)="quantity.set(quantity() - 1)"
          >
            −
          </button>
          <output class="tabular" aria-live="polite">{{ quantity() }}</output>
          <button
            type="button"
            aria-label="Una entrada más"
            [disabled]="quantity() >= max()"
            (click)="quantity.set(quantity() + 1)"
          >
            +
          </button>
        </div>
        <button
          appButton
          type="button"
          [disabled]="busy()"
          [attr.aria-label]="'Comprar ' + zone.name"
          (click)="buy.emit(quantity())"
        >
          Comprar
        </button>
      </div>
    }
  `,
  styleUrl: './standing-card.scss',
  host: { class: 'hoja' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StandingCard {
  readonly cell = input.required<PriceCell>();
  /** A purchase is being started. */
  readonly busy = input(false);
  /** Tickets one account may buy for a performance. */
  readonly limit = input(MAX_QUANTITY);

  readonly buy = output<number>();

  protected readonly status = computed(() => STATUS[this.cell().level]);
  protected readonly max = computed(() =>
    Math.min(this.limit(), this.cell().available ?? this.limit()),
  );
  /** Goes back to one when the zone changes, for instance with another performance. */
  protected readonly quantity = linkedSignal({
    source: () => this.cell().zoneId,
    computation: () => 1,
  });
}
