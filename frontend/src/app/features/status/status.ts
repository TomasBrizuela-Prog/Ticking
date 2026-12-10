import { Component, computed, inject } from '@angular/core';
import { HealthService } from '../../core/health/health.service';
import { Button } from '../../shared/button/button';

type BackendState = 'checking' | 'up' | 'down';

const STATE_LABELS: Record<BackendState, string> = {
  checking: 'Consultando…',
  up: 'En línea',
  down: 'No disponible',
};

@Component({
  imports: [Button],
  selector: 'app-status',
  styleUrl: './status.scss',
  templateUrl: './status.html',
})
export class Status {
  private readonly health = inject(HealthService).createHealthResource();

  protected readonly state = computed<BackendState>(() => {
    if (this.health.isLoading()) {
      return 'checking';
    }
    // value() throws while the resource is in error, so hasValue() must be checked first.
    return this.health.hasValue() && this.health.value().status === 'UP' ? 'up' : 'down';
  });

  protected readonly stateLabel = computed(() => STATE_LABELS[this.state()]);

  protected retry(): void {
    this.health.reload();
  }
}
