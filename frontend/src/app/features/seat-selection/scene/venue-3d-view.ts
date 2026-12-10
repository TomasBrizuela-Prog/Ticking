import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PerspectiveCamera, Raycaster, Vector2, WebGLRenderer } from 'three';
import { Seat, VenueLayout } from '../../../core/venue/venue-layout';
import { prefersReducedMotion } from '../../../shared/motion/prefers-reduced-motion';
import { formatPrice } from '../../../shared/price/format-price';
import { SeatStatus } from '../seat-selection.store';
import {
  CameraPose,
  easeOut,
  GENERAL_ORBIT,
  generalPose,
  mixPoses,
  Orbit,
  POLAR_LIMITS,
  seatPose,
  ZOOM_LIMITS,
} from './camera-poses';
import { readScenePalette } from './scene-palette';
import { buildVenueScene, VenueScene } from './venue-scene-builder';

export type CameraMode = 'general' | 'seat';

interface Tooltip {
  x: number;
  y: number;
  title: string;
  detail: string;
}

interface Engine {
  renderer: WebGLRenderer;
  camera: PerspectiveCamera;
  venue: VenueScene;
}

const ROTATION_STEP = Math.PI / 6;
const TRANSITION_MS = 1400;
const ROTATION_MS = 600;
const MAX_PIXEL_RATIO = 2;
/** Pointer movement, in pixels, under which a press counts as a click. */
const CLICK_TOLERANCE = 6;

// Intro timeline in seconds, matching the curtain animation.
const FLY_DELAY = 0.5;
const FLY_DURATION = 1.8;
const RISE_DELAY = 1.1;
const RISE_STAGGER = 0.09;
const RISE_DURATION = 0.9;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The venue in 3D. It renders on demand: a frame is drawn only when something changes or
 * while an animation is running.
 */
@Component({
  selector: 'app-venue-3d-view',
  templateUrl: './venue-3d-view.html',
  styleUrl: './venue-3d-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Venue3dView {
  readonly layout = input.required<VenueLayout>();
  readonly seatStatuses = input.required<ReadonlyMap<string, SeatStatus>>();
  readonly prices = input.required<ReadonlyMap<string, number>>();
  readonly mode = input<CameraMode>('general');
  /** Seat the "from my seat" camera sits in. */
  readonly viewSeatId = input<string | null>(null);
  readonly description = input.required<string>();
  /** Whether to play the entrance animation the first time. */
  readonly intro = input(true);

  readonly seatToggled = output<string>();
  readonly unavailable = output<void>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly tooltip = signal<Tooltip | null>(null);
  /** Changing the number recreates the curtain element and replays its animation. */
  protected readonly curtainRun = signal(0);

  private readonly engine = signal<Engine | null>(null);
  /** What the camera was last asked to show; null until the intro has played. */
  private shot: string | null = null;
  private orbit: Orbit = { ...GENERAL_ORBIT };
  private yaw = 0;
  private pose: CameraPose | null = null;
  private renderFrame = 0;
  private animationFrame = 0;
  private finishAnimation: (() => void) | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragDistance = 0;
  private readonly raycaster = new Raycaster();
  private resizeObserver: ResizeObserver | null = null;
  /** The layout the current model was built from. */
  private builtLayout: VenueLayout | null = null;

  constructor() {
    afterNextRender(() => this.start());

    effect(() => {
      // The venue editor changes the layout while the view is open.
      const layout = this.layout();
      const engine = this.engine();
      if (engine && layout !== this.builtLayout) {
        untracked(() => this.rebuild(engine, layout));
      }
    });

    effect(() => {
      const engine = this.engine();
      const statuses = this.seatStatuses();
      const viewer = this.mode() === 'seat' ? this.viewSeatId() : null;
      if (engine) {
        engine.venue.setSeatStatuses(statuses, viewer);
        this.requestRender();
      }
    });

    effect(() => {
      // In the general view the camera does not depend on which seats are selected.
      const shot = this.mode() === 'seat' ? `seat:${this.viewSeatId()}` : 'general';
      if (this.engine()) {
        untracked(() => this.showShot(shot));
      }
    });

    inject(DestroyRef).onDestroy(() => this.dispose());
  }

  rotate(direction: -1 | 1): void {
    if (this.mode() === 'seat') {
      this.yaw += direction * ROTATION_STEP;
    } else {
      this.orbit = { ...this.orbit, azimuth: this.orbit.azimuth - direction * ROTATION_STEP };
    }
    this.transition(ROTATION_MS);
  }

  /** Curtain, then the model flies in while the tiers rise one by one. */
  replayIntro(): void {
    const engine = this.engine();
    if (!engine) {
      return;
    }
    this.stopAnimation();
    this.orbit = { ...GENERAL_ORBIT };
    this.yaw = 0;
    if (prefersReducedMotion()) {
      this.apply(this.desiredPose());
      return;
    }
    this.curtainRun.update((run) => run + 1);
    const tierCount = this.layout().tiers.length;
    const total = Math.max(
      FLY_DELAY + FLY_DURATION,
      RISE_DELAY + tierCount * RISE_STAGGER + RISE_DURATION,
    );
    const canvas = this.canvas().nativeElement;

    this.animate(total * 1000, (progress) => {
      const time = progress * total;
      const flight = easeOut(clamp((time - FLY_DELAY) / FLY_DURATION, 0, 1));
      const model = engine.venue.model;
      model.rotation.y = (1 - flight) * ((35 * Math.PI) / 180);
      model.scale.setScalar(0.42 + 0.58 * flight);
      canvas.style.opacity = String(clamp((time - FLY_DELAY) / 0.5, 0, 1));
      engine.venue.setTierRise((order) =>
        easeOut(clamp((time - RISE_DELAY - order * RISE_STAGGER) / RISE_DURATION, 0, 1)),
      );
      // Starts looking straight down and tilts into place.
      const polar = 0.001 + (this.orbit.polar - 0.001) * flight;
      this.apply(generalPose(this.layout(), { ...this.orbit, polar }, engine.camera.aspect));
    });
  }

  protected onPointerDown(event: PointerEvent): void {
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size === 1) {
      this.dragDistance = 0;
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) {
      this.showTooltip(event);
      return;
    }
    const spreadBefore = this.pinchSpread();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    this.dragDistance += Math.hypot(dx, dy);
    if (this.dragDistance < CLICK_TOLERANCE) {
      return;
    }
    this.tooltip.set(null);
    if (this.pointers.size > 1) {
      this.zoomBy(this.pinchSpread() / (spreadBefore || 1));
    } else if (this.mode() === 'seat') {
      this.yaw += dx * 0.004;
      this.snap();
    } else {
      this.orbit = {
        ...this.orbit,
        azimuth: this.orbit.azimuth - dx * 0.006,
        polar: clamp(this.orbit.polar - dy * 0.005, ...POLAR_LIMITS),
      };
      this.snap();
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    const wasClick = this.pointers.size === 1 && this.dragDistance < CLICK_TOLERANCE;
    this.pointers.delete(event.pointerId);
    const seat = wasClick ? this.pickSeat(event) : null;
    if (seat && this.seatStatuses().get(seat.id) !== 'sold') {
      this.seatToggled.emit(seat.id);
    }
  }

  protected onPointerCancel(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
  }

  protected onWheel(event: WheelEvent): void {
    if (this.mode() !== 'general') {
      return;
    }
    event.preventDefault();
    this.zoomBy(event.deltaY > 0 ? 0.92 : 1.08);
  }

  private start(): void {
    const canvas = this.canvas().nativeElement;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      this.unavailable.emit();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const camera = new PerspectiveCamera(30, 1, 1, 20000);
    this.builtLayout = this.layout();
    const venue = buildVenueScene(this.builtLayout, readScenePalette(this.host.nativeElement));
    const engine = { renderer, camera, venue };
    venue.setSeatStatuses(this.seatStatuses(), null);

    const resize = new ResizeObserver(() => this.resize(engine));
    resize.observe(this.host.nativeElement);
    this.resizeObserver = resize;
    this.resize(engine);
    this.engine.set(engine);
    // Signage textures are drawn on a canvas, so redraw once the web font is ready.
    void document.fonts?.ready.then(() => this.requestRender());
  }

  private rebuild(engine: Engine, layout: VenueLayout): void {
    this.stopAnimation();
    engine.venue.dispose();
    this.builtLayout = layout;
    const venue = buildVenueScene(layout, readScenePalette(this.host.nativeElement));
    venue.setSeatStatuses(this.seatStatuses(), null);
    this.engine.set({ ...engine, venue });
    this.apply(this.desiredPose());
  }

  private resize(engine: Engine): void {
    const { clientWidth, clientHeight } = this.host.nativeElement;
    if (!clientWidth || !clientHeight) {
      return;
    }
    engine.renderer.setSize(clientWidth, clientHeight, false);
    engine.camera.aspect = clientWidth / clientHeight;
    engine.camera.updateProjectionMatrix();
    if (this.pose && !this.finishAnimation) {
      this.apply(this.desiredPose(engine));
    } else {
      this.requestRender();
    }
  }

  /** The first shot is the intro; later ones are animated camera moves. */
  private showShot(shot: string): void {
    if (this.shot === null) {
      if (this.intro()) {
        this.replayIntro();
      } else {
        this.apply(this.desiredPose());
      }
    } else if (shot !== this.shot) {
      this.yaw = 0;
      this.transition(TRANSITION_MS);
    }
    this.shot = shot;
  }

  private desiredPose(engine = this.engine()): CameraPose {
    const layout = this.layout();
    const seat =
      this.mode() === 'seat'
        ? layout.seats.find((candidate) => candidate.id === this.viewSeatId())
        : undefined;
    return seat
      ? seatPose(layout, seat, this.yaw)
      : generalPose(layout, this.orbit, engine?.camera.aspect ?? 1.5);
  }

  private apply(pose: CameraPose): void {
    const engine = this.engine();
    if (!engine) {
      return;
    }
    this.pose = pose;
    engine.camera.position.copy(pose.position);
    engine.camera.fov = pose.fov;
    engine.camera.updateProjectionMatrix();
    engine.camera.lookAt(pose.target);
    this.requestRender();
  }

  /** Moves the camera to the desired pose without animation, for direct manipulation. */
  private snap(): void {
    this.stopAnimation();
    this.apply(this.desiredPose());
  }

  private transition(duration: number): void {
    this.stopAnimation();
    const from = this.pose;
    const to = this.desiredPose();
    if (!from || prefersReducedMotion()) {
      this.apply(to);
      return;
    }
    this.animate(duration, (progress) => this.apply(mixPoses(from, to, easeOut(progress))));
  }

  private zoomBy(factor: number): void {
    this.orbit = { ...this.orbit, zoom: clamp(this.orbit.zoom * factor, ...ZOOM_LIMITS) };
    this.snap();
  }

  private pinchSpread(): number {
    const [first, second] = [...this.pointers.values()];
    return second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
  }

  private pickSeat(event: PointerEvent): Seat | null {
    const engine = this.engine();
    if (!engine) {
      return null;
    }
    const bounds = this.canvas().nativeElement.getBoundingClientRect();
    const pointer = new Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, engine.camera);
    const hit = this.raycaster.intersectObject(engine.venue.seats)[0];
    return hit?.instanceId === undefined ? null : this.layout().seats[hit.instanceId];
  }

  private showTooltip(event: PointerEvent): void {
    const seat = event.pointerType === 'mouse' ? this.pickSeat(event) : null;
    this.canvas().nativeElement.style.cursor =
      seat && this.seatStatuses().get(seat.id) !== 'sold' ? 'pointer' : 'grab';
    if (!seat) {
      this.tooltip.set(null);
      return;
    }
    const bounds = this.host.nativeElement.getBoundingClientRect();
    const sold = this.seatStatuses().get(seat.id) === 'sold';
    const price = sold ? 'Vendido' : formatPrice(this.prices().get(seat.zoneId) ?? 0);
    const wheelchair = seat.wheelchair ? ', espacio para silla de ruedas' : '';
    this.tooltip.set({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
      title: seat.sectorName,
      detail: `Fila ${seat.row}, asiento ${seat.number}${wheelchair}. ${price}`,
    });
  }

  protected hideTooltip(): void {
    this.tooltip.set(null);
  }

  private requestRender(): void {
    if (this.renderFrame) {
      return;
    }
    this.renderFrame = requestAnimationFrame(() => {
      this.renderFrame = 0;
      const engine = this.engine();
      engine?.renderer.render(engine.venue.scene, engine.camera);
    });
  }

  private animate(duration: number, step: (progress: number) => void): void {
    const startedAt = performance.now();
    this.finishAnimation = () => step(1);
    step(0);
    const tick = (now: number) => {
      const progress = clamp((now - startedAt) / duration, 0, 1);
      step(progress);
      if (progress < 1) {
        this.animationFrame = requestAnimationFrame(tick);
      } else {
        this.finishAnimation = null;
      }
    };
    this.animationFrame = requestAnimationFrame(tick);
  }

  /** Cancels the running animation, leaving the model in its final shape. */
  private stopAnimation(): void {
    cancelAnimationFrame(this.animationFrame);
    const finish = this.finishAnimation;
    this.finishAnimation = null;
    const engine = this.engine();
    if (finish && engine) {
      engine.venue.model.rotation.y = 0;
      engine.venue.model.scale.setScalar(1);
      engine.venue.setTierRise(() => 1);
      this.canvas().nativeElement.style.opacity = '1';
    }
  }

  private dispose(): void {
    cancelAnimationFrame(this.animationFrame);
    cancelAnimationFrame(this.renderFrame);
    this.resizeObserver?.disconnect();
    const engine = this.engine();
    engine?.venue.dispose();
    engine?.renderer.dispose();
    engine?.renderer.forceContextLoss();
  }
}
