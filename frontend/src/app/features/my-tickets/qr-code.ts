import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { create } from 'qrcode';

/** QR code drawn as SVG so it stays sharp on screen and on paper. */
@Component({
  selector: 'app-qr-code',
  template: `
    <svg
      [attr.viewBox]="'0 0 ' + code().size + ' ' + code().size"
      role="img"
      [attr.aria-label]="label()"
      shape-rendering="crispEdges"
    >
      <path [attr.d]="code().path" />
    </svg>
  `,
  styles: `
    :host {
      display: block;
      width: 176px;
      height: 176px;
    }

    svg {
      display: block;
      width: 100%;
      height: 100%;
    }

    path {
      fill: var(--color-tinta);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrCode {
  readonly value = input.required<string>();
  readonly label = input.required<string>();

  protected readonly code = computed(() => {
    const { size, data } = create(this.value(), { errorCorrectionLevel: 'M' }).modules;
    let path = '';
    for (let index = 0; index < data.length; index++) {
      if (data[index]) {
        path += `M${index % size} ${Math.floor(index / size)}h1v1h-1z`;
      }
    }
    return { size, path };
  });
}
