import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from '../../shared/button/button';
import { Price } from '../../shared/price/price';
import { NightView } from './scene/night/night-venue-view';
import { SectorSummary } from './sector-summaries';

/** The section a stadium buyer is on: what it costs, what is left and what to do with it. */
@Component({
  selector: 'app-section-card',
  imports: [Button, Price],
  templateUrl: './section-card.html',
  styleUrl: './section-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionCard {
  readonly sector = input.required<SectorSummary>();
  readonly availability = input.required<string>();
  readonly view = input.required<NightView>();
  /** Whether the 2D map is showing, which has no camera. */
  readonly flat = input(false);
  readonly quantity = input.required<number>();

  readonly back = output<void>();
  readonly viewChange = output<NightView>();
  readonly standingChosen = output<void>();
}
