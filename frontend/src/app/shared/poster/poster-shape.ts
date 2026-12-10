import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PosterShape } from '../../core/data/models';

/** Decorative shape of a generative poster. The parent must be positioned and clip overflow. */
@Component({
  selector: 'app-poster-shape',
  template: '',
  styleUrl: './poster-shape.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[class]': '"shape shape--" + shape()',
    '[style.--shape-color]': 'color()',
  },
})
export class PosterShapeArt {
  readonly shape = input.required<PosterShape>();
  readonly color = input.required<string>();
}
