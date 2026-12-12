import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatWhen } from '../../core/data/format-when';
import { Button } from '../../shared/button/button';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { CAMERA_SCANNER, CameraScan } from './camera-scanner';
import { DoorStore, OUTCOME_LABELS } from './door-store';

type CameraState = 'off' | 'starting' | 'on' | 'denied';

@Component({
  selector: 'app-door-page',
  imports: [Button, EmptyState, RouterLink],
  providers: [DoorStore],
  templateUrl: './door-page.html',
  styleUrl: './door-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoorPage {
  protected readonly store = inject(DoorStore);
  protected readonly labels = OUTCOME_LABELS;
  protected readonly when = formatWhen;
  protected readonly camera = signal<CameraState>('off');

  private readonly startScan = inject(CAMERA_SCANNER);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private scan: CameraScan | null = null;
  private destroyed = false;

  constructor() {
    this.store.load();
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.scan?.stop();
    });
  }

  protected async startCamera(): Promise<void> {
    const video = this.video()?.nativeElement;
    if (!video || this.camera() === 'starting') {
      return;
    }
    this.camera.set('starting');
    try {
      const scan = await this.startScan(video, (code) => this.store.scan(code));
      // The page may have been left while the browser asked for permission.
      if (this.destroyed) {
        scan.stop();
        return;
      }
      this.scan = scan;
      this.camera.set('on');
    } catch {
      this.camera.set('denied');
    }
  }

  protected stopCamera(): void {
    this.scan?.stop();
    this.scan = null;
    this.camera.set('off');
  }

  protected submit(input: HTMLInputElement): void {
    this.store.check(input.value);
    input.value = '';
  }
}
