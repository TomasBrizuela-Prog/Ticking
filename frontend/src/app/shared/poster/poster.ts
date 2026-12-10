import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PosterPalette, PosterShape } from '../../core/data/models';
import { PosterShapeArt } from './poster-shape';

/** hero: front pile, ranking: most searched, movie: billboard, thumb: small card. */
export type PosterSize = 'hero' | 'ranking' | 'movie' | 'thumb';

/**
 * Event poster. With an imageUrl it shows the producer's flyer; otherwise it draws a
 * generative poster from the palette and shape.
 */
@Component({
  selector: 'app-poster',
  imports: [PosterShapeArt],
  templateUrl: './poster.html',
  styleUrl: './poster.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': '"poster poster--" + size()',
    '[class.poster--image]': '!!imageUrl()',
    '[style.--poster-bg]': 'palette().bg',
    '[style.--poster-fg]': 'palette().fg',
  },
})
export class Poster {
  readonly name = input.required<string>();
  readonly date = input<string>('');
  readonly venue = input<string>('');
  readonly palette = input.required<PosterPalette>();
  readonly shape = input.required<PosterShape>();
  readonly size = input<PosterSize>('ranking');
  readonly imageUrl = input<string | undefined>(undefined);
}
