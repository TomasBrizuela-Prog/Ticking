import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface ChartPoint {
  label: string;
  value: number;
}

const WIDTH = 560;
const HEIGHT = 160;
const GAP = 8;

/** Column chart in plain SVG. A hidden table carries the same data for screen readers. */
@Component({
  selector: 'app-bar-chart',
  template: `
    <svg [attr.viewBox]="viewBox" aria-hidden="true">
      @for (bar of bars(); track bar.label) {
        <rect
          [attr.x]="bar.x"
          [attr.y]="bar.y"
          [attr.width]="bar.width"
          [attr.height]="bar.height"
          rx="3"
        >
          <title>{{ bar.label }}: {{ bar.value }}</title>
        </rect>
        <text [attr.x]="bar.x + bar.width / 2" [attr.y]="labelY" text-anchor="middle">
          {{ bar.label }}
        </text>
      }
    </svg>
    <table class="visually-hidden">
      <caption>
        {{
          caption()
        }}
      </caption>
      @for (point of points(); track point.label) {
        <tr>
          <th scope="row">{{ point.label }}</th>
          <td>{{ point.value }}</td>
        </tr>
      }
    </table>
  `,
  styles: `
    :host {
      display: block;
    }

    svg {
      width: 100%;
      height: auto;
    }

    rect {
      fill: var(--color-tinta);
    }

    text {
      fill: var(--color-grafito);
      font-size: 12px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BarChart {
  readonly points = input.required<ChartPoint[]>();
  readonly caption = input.required<string>();

  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT + 20}`;
  protected readonly labelY = HEIGHT + 16;

  protected readonly bars = computed(() => {
    const points = this.points();
    const max = Math.max(1, ...points.map((point) => point.value));
    const slot = WIDTH / Math.max(1, points.length);
    return points.map((point, index) => {
      const height = (point.value / max) * HEIGHT;
      return { ...point, x: index * slot + GAP / 2, y: HEIGHT - height, width: slot - GAP, height };
    });
  });
}
