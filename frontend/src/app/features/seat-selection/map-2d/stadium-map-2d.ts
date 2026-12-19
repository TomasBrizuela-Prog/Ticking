import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { VenueLayout } from '../../../core/venue/venue-layout';
import { formatPrice } from '../../../shared/price/format-price';
import { sectorOutline } from '../scene/night/stadium-frames';
import { SectorSummary } from '../sector-summaries';
import { SeatStatus } from '../seat-selection.store';
import { SeatMap2d } from './seat-map-2d';
import { sectionGridLayout } from './section-grid';

const PADDING = 6;

/** The flat view of a stadium: a map of its sections, then the grid of the chosen one. */
@Component({
  selector: 'app-stadium-map-2d',
  imports: [SeatMap2d],
  templateUrl: './stadium-map-2d.html',
  styleUrl: './stadium-map-2d.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StadiumMap2d {
  readonly layout = input.required<VenueLayout>();
  readonly summaries = input.required<readonly SectorSummary[]>();
  readonly sectorId = input<string | null>(null);
  readonly seatStatuses = input.required<ReadonlyMap<string, SeatStatus>>();
  readonly prices = input.required<ReadonlyMap<string, number>>();

  readonly sectorSelected = output<string>();
  readonly seatToggled = output<string>();

  /** The seat grid of the chosen section; the standing field has none. */
  protected readonly grid = computed(() => {
    const id = this.sectorId();
    const sector = this.layout().sectors.find((candidate) => candidate.id === id);
    return sector && !sector.standing ? sectionGridLayout(this.layout(), sector.id) : null;
  });

  private readonly outlines = computed(() => {
    const spec = this.layout().stadium!;
    return new Map(
      spec.sectors.map((sector) => [
        sector.id,
        sectorOutline(spec, sector.id, 4)
          .map((point) => `${point.x.toFixed(1)},${point.z.toFixed(1)}`)
          .join(' '),
      ]),
    );
  });

  protected readonly sections = computed(() => {
    const outlines = this.outlines();
    return this.summaries().map((summary) => ({
      id: summary.id,
      points: outlines.get(summary.id) ?? null,
      open: summary.available > 0,
      label: `${summary.name}, ${
        summary.available > 0
          ? `${summary.available} libres, desde ${formatPrice(summary.price ?? 0)}`
          : 'sin lugar'
      }`,
    }));
  });

  protected readonly viewBox = computed(() => {
    const spec = this.layout().stadium!;
    const reach = Math.max(...spec.tiers.map((tier) => tier.offset + tier.rowDepth * 36));
    const x = spec.footprint.radiusX + reach + PADDING;
    const z = spec.footprint.radiusZ + reach + PADDING;
    return `${-x} ${-z} ${x * 2} ${z * 2}`;
  });

  protected choose(event: Event, sectorId: string): void {
    event.preventDefault();
    this.sectorSelected.emit(sectorId);
  }
}
