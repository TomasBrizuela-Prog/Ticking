import { computed, effect, Signal, signal } from '@angular/core';

export interface Countdown {
  /** Whole seconds left, or null when there is no deadline. */
  secondsLeft: Signal<number | null>;
  /** m:ss */
  label: Signal<string>;
  lastMinute: Signal<boolean>;
  expired: Signal<boolean>;
}

export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function secondsUntil(deadline: number): number {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

/** Ticks every second towards a deadline in epoch milliseconds. Needs an injection context. */
export function createCountdown(deadline: Signal<number | null>): Countdown {
  const secondsLeft = signal<number | null>(null);

  effect((onCleanup) => {
    const target = deadline();
    if (target === null) {
      secondsLeft.set(null);
      return;
    }
    secondsLeft.set(secondsUntil(target));
    const timer = setInterval(() => secondsLeft.set(secondsUntil(target)), 1000);
    onCleanup(() => clearInterval(timer));
  });

  return {
    secondsLeft: secondsLeft.asReadonly(),
    label: computed(() => formatCountdown(secondsLeft() ?? 0)),
    lastMinute: computed(() => {
      const left = secondsLeft();
      return left !== null && left <= 60;
    }),
    expired: computed(() => secondsLeft() === 0),
  };
}
