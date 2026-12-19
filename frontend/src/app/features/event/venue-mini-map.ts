import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MiniMapPlan } from './mini-map-shapes';

/**
 * The venue from above, linked with the price list: pointing at one marks the other. It is a
 * picture for pointer users; the list next to it carries the same information and links.
 */
@Component({
  selector: 'app-venue-mini-map',
  template: `
    <svg [attr.viewBox]="plan().viewBox" aria-hidden="true" (mouseleave)="pointed.emit(null)">
      @let stage = plan().stage;
      <rect
        class="stage"
        [attr.x]="stage.x"
        [attr.y]="stage.y"
        [attr.width]="stage.width"
        [attr.height]="stage.height"
      />
      @for (shape of plan().shapes; track $index) {
        <path
          [attr.d]="shape.d"
          [attr.data-zone]="shape.zoneId"
          [class.line]="shape.strokeWidth !== null"
          [class.active]="shape.zoneId === zoneId()"
          [attr.stroke-width]="shape.strokeWidth"
          (mouseenter)="pointed.emit(shape.zoneId)"
          (click)="chosen.emit(shape.zoneId)"
        />
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
    }

    svg {
      display: block;
      width: 100%;
      max-height: 260px;
    }

    .stage {
      fill: var(--color-grafito);
    }

    path {
      fill: var(--color-niebla);
      stroke: var(--color-yeso);
      vector-effect: non-scaling-stroke;
      cursor: pointer;
      transition:
        fill var(--motion-fast),
        stroke var(--motion-fast);

      &.active {
        fill: var(--color-tinta);
      }

      &.line {
        fill: none;
        stroke: var(--color-niebla);
        vector-effect: none;

        &.active {
          stroke: var(--color-tinta);
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VenueMiniMap {
  readonly plan = input.required<MiniMapPlan>();
  /** The highlighted zone. */
  readonly zoneId = input<string | null>(null);

  readonly pointed = output<string | null>();
  readonly chosen = output<string>();
}
