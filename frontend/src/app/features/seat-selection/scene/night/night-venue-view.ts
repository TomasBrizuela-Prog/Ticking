import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  BufferGeometry,
  HalfFloatType,
  InstancedMesh,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Seat, VenueLayout } from '../../../../core/venue/venue-layout';
import { StadiumSpec } from '../../../../core/venue/venue-spec';
import { prefersReducedMotion } from '../../../../shared/motion/prefers-reduced-motion';
import { formatPrice } from '../../../../shared/price/format-price';
import { SectorSummary } from '../../sector-summaries';
import { SeatStatus } from '../../seat-selection.store';
import { CameraPose } from '../camera-poses';
import { buildChairs, Chairs } from './chairs';
import { fieldPlaces } from './effects';
import { VENUE_MODELS_LOADER, VenueModels } from './model-loader';
import {
  easeInOut,
  flightPose,
  Look,
  LOOK_PITCH_LIMIT,
  LOOK_YAW_LIMIT,
  OVERVIEW_PITCH_LIMIT,
  OVERVIEW_YAW_LIMIT,
  overviewPose,
  SEATS_YAW_LIMIT,
  SEATS_ZOOM_LIMITS,
  sectionPose,
  sectionViewPose,
  seatsPose,
} from './night-camera';
import { readNightPalette } from './night-palette';
import { buildNightScene, NightScene } from './night-scene';
import { pickQuality, Quality, QUALITY, QualitySettings, readDeviceTraits } from './quality';
import { highlightedSection, sectionIdOf } from './section-picking';
import { boardContents } from './signage';
import { sectorFrame } from './stadium-frames';

/**
 * `overview`: the whole stadium. `section`: flown to one section. `pov`: looking at the stage
 * from it. `seats`: its chairs, to choose.
 */
export type NightView = 'overview' | 'section' | 'pov' | 'seats';

interface Engine {
  renderer: WebGLRenderer;
  camera: PerspectiveCamera;
  composer: EffectComposer | null;
  night: NightScene;
  models: VenueModels;
  settings: QualitySettings;
}

interface Label {
  x: number;
  y: number;
  name: string;
  availability: string;
  price: string;
}

interface SeatTip {
  x: number;
  y: number;
  text: string;
}

/** Creates the renderer; tests replace it, having no WebGL. */
export const NIGHT_RENDERER = new InjectionToken<(canvas: HTMLCanvasElement) => WebGLRenderer>(
  'NIGHT_RENDERER',
  {
    providedIn: 'root',
    factory: () => (canvas) =>
      new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }),
  },
);

const FLIGHT_MS = 1700;
const CLICK_TOLERANCE = 6;
const BUTTON_STEP = Math.PI / 12;
/** Radians per pixel dragged. */
const DRAG_SPEED = 0.004;
const DRIFT = 0.06;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function availabilityText(summary: SectorSummary): string {
  if (summary.price === null) {
    return 'No está a la venta';
  }
  if (summary.available === 0) {
    return 'Agotado';
  }
  const [unit, plural] = summary.standing ? ['lugar', 'lugares'] : ['asiento', 'asientos'];
  const count = summary.available.toLocaleString('es-AR');
  return summary.available === 1 ? `Queda 1 ${unit}` : `${count} ${plural} libres`;
}

/**
 * A stadium at night. The camera is guided: an overview with a limited orbit, a flight to a
 * section, the view from it and its chairs. It draws on demand, except while the show's
 * lights or a flight are moving.
 */
@Component({
  selector: 'app-night-venue-view',
  templateUrl: './night-venue-view.html',
  styleUrl: './night-venue-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[attr.data-view]': 'view()',
    '[attr.data-ready]': 'engine() !== null',
    '[attr.data-quality]': 'quality()',
  },
})
export class NightVenueView {
  readonly layout = input.required<VenueLayout>();
  readonly summaries = input.required<readonly SectorSummary[]>();
  readonly seatStatuses = input.required<ReadonlyMap<string, SeatStatus>>();
  readonly prices = input.required<ReadonlyMap<string, number>>();
  readonly view = input<NightView>('overview');
  /** The section the camera is on. */
  readonly sectorId = input<string | null>(null);
  /** The section pointed at in the list next to the scene. */
  readonly listedId = input<string | null>(null);
  /** What the stage screens say. */
  readonly showTitle = input('');
  readonly description = input.required<string>();

  readonly sectorSelected = output<string>();
  readonly seatToggled = output<string>();
  /** The model cannot be shown: use the 2D map. */
  readonly unavailable = output<void>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly loadModels = inject(VENUE_MODELS_LOADER);
  private readonly createRenderer = inject(NIGHT_RENDERER);

  protected readonly engine = signal<Engine | null>(null);
  protected readonly quality = signal<Quality | null>(null);
  protected readonly label = signal<Label | null>(null);
  protected readonly seatTip = signal<SeatTip | null>(null);
  private readonly pointed = signal<string | null>(null);
  private readonly chairs = signal<Chairs | null>(null);
  private readonly spec = computed<StadiumSpec>(() => this.layout().stadium!);

  private look: Look = { yaw: 0, pitch: 0 };
  private zoom = 1;
  private readonly pan = new Vector3();
  private pose: CameraPose | null = null;
  private flight: { from: CameraPose; startedAt: number } | null = null;
  private frame = 0;
  private lastDrawn = 0;
  /** Seconds of show that have played, frozen while nothing moves. */
  private showTime = 0;
  private chairGeometry: Promise<BufferGeometry> | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragDistance = 0;
  private readonly raycaster = new Raycaster();
  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  constructor() {
    afterNextRender(() => void this.start());

    effect(() => {
      const engine = this.engine();
      const summaries = this.summaries();
      if (engine) {
        engine.night.setBoards(boardContents(this.spec(), summaries));
        this.requestFrame();
      }
    });

    effect(() => {
      const engine = this.engine();
      const title = this.showTitle();
      if (engine) {
        engine.night.setShow(title || this.layout().name);
        this.requestFrame();
      }
    });

    effect(() => {
      const engine = this.engine();
      const statuses = this.seatStatuses();
      const summaries = this.summaries();
      const overview = this.view() !== 'seats';
      if (engine) {
        untracked(() => this.showOccupancy(engine, statuses, summaries, overview));
      }
    });

    effect(() => {
      const chairs = this.chairs();
      const statuses = this.seatStatuses();
      chairs?.setStatuses(statuses);
      this.requestFrame();
    });

    effect(() => {
      const engine = this.engine();
      const view = this.view();
      const sectorId = this.sectorId();
      if (engine) {
        untracked(() => this.goTo(engine, view, sectorId));
      }
    });

    effect(() => {
      const engine = this.engine();
      const inside = this.view() === 'pov' || this.view() === 'seats';
      const id = highlightedSection(
        this.pointed(),
        this.listedId(),
        inside ? null : this.sectorId(),
      );
      if (engine) {
        engine.night.highlight(inside ? null : id);
        this.requestFrame();
      }
    });

    inject(DestroyRef).onDestroy(() => this.dispose());
  }

  /** Buttons for what dragging does: turn, or move closer and farther. */
  turn(direction: -1 | 1): void {
    this.lookBy(direction * BUTTON_STEP, 0);
  }

  zoomBy(factor: number): void {
    this.zoom = clamp(this.zoom * factor, ...SEATS_ZOOM_LIMITS);
    this.snap();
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
      this.hover(event);
      return;
    }
    const spread = this.pinchSpread();
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    this.dragDistance += Math.hypot(dx, dy);
    if (this.dragDistance < CLICK_TOLERANCE) {
      return;
    }
    this.seatTip.set(null);
    if (this.pointers.size > 1) {
      if (this.view() === 'seats') {
        this.zoomBy(this.pinchSpread() / (spread || 1));
      }
    } else if (this.view() === 'seats') {
      this.panBy(dx, dy);
    } else {
      this.lookBy(dx * DRAG_SPEED, dy * DRAG_SPEED);
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    const wasClick = this.pointers.size === 1 && this.dragDistance < CLICK_TOLERANCE;
    this.pointers.delete(event.pointerId);
    if (wasClick) {
      this.click(event);
    }
  }

  protected onPointerCancel(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
  }

  protected onPointerLeave(): void {
    this.pointed.set(null);
    this.seatTip.set(null);
  }

  protected onWheel(event: WheelEvent): void {
    if (this.view() === 'seats') {
      event.preventDefault();
      this.zoomBy(event.deltaY > 0 ? 0.9 : 1.1);
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    const turns: Record<string, [number, number]> = {
      ArrowLeft: [-BUTTON_STEP, 0],
      ArrowRight: [BUTTON_STEP, 0],
      ArrowUp: [0, -BUTTON_STEP / 2],
      ArrowDown: [0, BUTTON_STEP / 2],
    };
    if (turns[event.key]) {
      event.preventDefault();
      this.lookBy(...turns[event.key]);
    } else if (this.view() === 'seats' && (event.key === '+' || event.key === '-')) {
      this.zoomBy(event.key === '+' ? 1.2 : 0.83);
    }
  }

  private async start(): Promise<void> {
    const canvas = this.canvas().nativeElement;
    let renderer: WebGLRenderer | null = null;
    try {
      renderer = this.createRenderer(canvas);
      const spec = this.spec();
      const quality = pickQuality(readDeviceTraits(renderer.getContext()));
      const settings = QUALITY[quality];
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.maxPixelRatio));
      const models = this.loadModels(renderer, spec.revision);
      const model = await models.venue(spec.model);
      // The web font must be ready before the signs are written.
      await document.fonts?.ready;
      const palette = readNightPalette(this.host.nativeElement);
      const night = buildNightScene(model, spec, palette, settings.beams);
      const camera = new PerspectiveCamera(30, 1, 1, 2500);
      let composer: EffectComposer | null = null;
      if (settings.bloom) {
        // The default target of the composer is not antialiased.
        const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
        composer = new EffectComposer(renderer, target);
        composer.addPass(new RenderPass(night.scene, camera));
        composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.42, 0.4, 0.86));
        composer.addPass(new OutputPass());
      }
      const engine = { renderer, camera, composer, night, models, settings };
      if (this.destroyed) {
        this.release(engine);
        return;
      }
      this.quality.set(quality);
      this.resizeObserver = new ResizeObserver(() => this.resize(engine));
      this.resizeObserver.observe(this.host.nativeElement);
      this.resize(engine);
      this.engine.set(engine);
    } catch (error) {
      console.error('The venue model could not be shown', error);
      renderer?.dispose();
      if (!this.destroyed) {
        this.unavailable.emit();
      }
    }
  }

  private resize(engine: Engine): void {
    const { clientWidth, clientHeight } = this.host.nativeElement;
    if (!clientWidth || !clientHeight) {
      return;
    }
    const ratio = engine.renderer.getPixelRatio();
    engine.renderer.setSize(clientWidth, clientHeight, false);
    engine.composer?.setPixelRatio(ratio);
    engine.composer?.setSize(clientWidth, clientHeight);
    engine.night.resize(clientHeight * ratio);
    engine.camera.aspect = clientWidth / clientHeight;
    engine.camera.updateProjectionMatrix();
    this.requestFrame();
  }

  /** Sold seats shimmer, the buyer's are marked and the chairs of the section are refreshed. */
  private showOccupancy(
    engine: Engine,
    statuses: ReadonlyMap<string, SeatStatus>,
    summaries: readonly SectorSummary[],
    overview: boolean,
  ): void {
    const sold: Seat['position'][] = [];
    const mine: Seat['position'][] = [];
    for (const seat of this.layout().seats) {
      const status = statuses.get(seat.id);
      if (status === 'sold') {
        sold.push(seat.position);
      } else if (status === 'selected') {
        mine.push(seat.position);
      }
    }
    const field = this.spec().field;
    const standing = summaries.find((entry) => entry.id === field.sectorId);
    const standingSold = standing?.price ? field.capacity - standing.available : 0;
    // A sample of the field is enough to tell how full it is.
    const places = fieldPlaces(this.spec(), Math.round(Math.max(0, standingSold) / 6));
    engine.night.setCrowd(overview ? [...sold, ...places] : []);
    engine.night.setMine(overview ? mine : []);
    this.requestFrame();
  }

  private goTo(engine: Engine, view: NightView, sectorId: string | null): void {
    this.look = { yaw: 0, pitch: 0 };
    this.zoom = 1;
    this.pan.set(0, 0, 0);
    this.pointed.set(null);
    this.seatTip.set(null);
    this.openSeats(engine, view === 'seats' ? sectorId : null);
    this.flight =
      this.pose && !prefersReducedMotion()
        ? { from: this.pose, startedAt: performance.now() }
        : null;
    this.requestFrame();
  }

  private openSeats(engine: Engine, sectorId: string | null): void {
    const open = untracked(this.chairs);
    if (open) {
      engine.night.scene.remove(open.group);
      open.dispose();
      this.chairs.set(null);
    }
    engine.night.openSection(sectorId);
    if (!sectorId) {
      return;
    }
    this.chairGeometry ??= engine.models.chair(this.spec().model);
    this.chairGeometry.then(
      (geometry) => {
        // The buyer may have left, or changed section, while the chair was loading.
        if (this.destroyed || this.view() !== 'seats' || this.sectorId() !== sectorId) {
          return;
        }
        const seats = this.layout().seats.filter((seat) => seat.sectorId === sectorId);
        const chairs = buildChairs(
          this.spec(),
          seats,
          geometry,
          readNightPalette(this.host.nativeElement),
        );
        engine.night.scene.add(chairs.group);
        this.chairs.set(chairs);
      },
      () => this.unavailable.emit(),
    );
  }

  private desiredPose(engine: Engine, drift: number): CameraPose {
    const spec = this.spec();
    const aspect = engine.camera.aspect;
    const sectorId = this.sectorId();
    switch (sectorId ? this.view() : 'overview') {
      case 'section':
        return sectionPose(spec, sectorId!, aspect);
      case 'pov':
        return sectionViewPose(spec, sectorId!, this.look);
      case 'seats':
        return seatsPose(spec, sectorId!, aspect, {
          yaw: this.look.yaw,
          zoom: this.zoom,
          pan: this.pan,
        });
      default:
        return overviewPose(spec, { ...this.look, yaw: this.look.yaw + drift }, aspect);
    }
  }

  private lookBy(yaw: number, pitch: number): void {
    const limits = {
      overview: [OVERVIEW_YAW_LIMIT, OVERVIEW_PITCH_LIMIT],
      section: [0, 0],
      pov: [LOOK_YAW_LIMIT, LOOK_PITCH_LIMIT],
      seats: [SEATS_YAW_LIMIT, 0],
    }[this.view()];
    this.look = {
      yaw: clamp(this.look.yaw + yaw, -limits[0], limits[0]),
      pitch: clamp(this.look.pitch + pitch, -limits[1], limits[1]),
    };
    this.snap();
  }

  /** Drags the chairs under the pointer. */
  private panBy(dx: number, dy: number): void {
    const engine = this.engine();
    const sectorId = this.sectorId();
    if (!engine || !sectorId || !this.pose) {
      return;
    }
    const { camera } = engine;
    const distance = this.pose.position.distanceTo(this.pose.target);
    const perPixel =
      (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) /
      this.host.nativeElement.clientHeight;
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    this.pan.addScaledVector(right, -dx * perPixel).addScaledVector(up, dy * perPixel);
    const reach = sectorFrame(this.spec(), sectorId).width / 2;
    this.pan.clampLength(0, reach);
    this.snap();
  }

  /** Follows the pointer at once, ending any flight. */
  private snap(): void {
    this.flight = null;
    this.requestFrame();
  }

  private moving(engine: Engine): boolean {
    return engine.settings.idleFps > 0 && this.view() !== 'seats' && !prefersReducedMotion();
  }

  private requestFrame(): void {
    if (!this.frame) {
      this.frame = requestAnimationFrame((now) => this.draw(now));
    }
  }

  private draw(now: number): void {
    this.frame = 0;
    const engine = untracked(this.engine);
    if (!engine) {
      return;
    }
    const moving = this.moving(engine);
    const interval = 1000 / (engine.settings.idleFps || 60);
    // Idle motion is capped; flights and dragging are not.
    if (moving && !this.flight && now - this.lastDrawn < interval - 4) {
      this.requestFrame();
      return;
    }
    if (moving) {
      this.showTime += Math.min(0.1, (now - this.lastDrawn) / 1000 || 0);
    }
    this.lastDrawn = now;
    const drift = moving ? Math.sin(this.showTime * 0.09) * DRIFT : 0;
    let pose = this.desiredPose(engine, drift);
    if (this.flight) {
      const progress = clamp((now - this.flight.startedAt) / FLIGHT_MS, 0, 1);
      pose = flightPose(this.flight.from, pose, easeInOut(progress));
      if (progress >= 1) {
        this.flight = null;
      }
    }
    this.pose = pose;
    engine.camera.position.copy(pose.position);
    engine.camera.fov = pose.fov;
    engine.camera.updateProjectionMatrix();
    engine.camera.lookAt(pose.target);
    engine.camera.updateMatrixWorld();
    engine.night.update(this.showTime, engine.settings.ledScroll && moving);
    if (engine.composer) {
      engine.composer.render();
    } else {
      engine.renderer.render(engine.night.scene, engine.camera);
    }
    this.placeLabel(engine);
    if (moving || this.flight) {
      this.requestFrame();
    }
  }

  private aim(event: PointerEvent): Engine | null {
    const engine = untracked(this.engine);
    if (!engine) {
      return null;
    }
    const bounds = this.canvas().nativeElement.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new Vector2(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      ),
      engine.camera,
    );
    return engine;
  }

  private pickSection(event: PointerEvent): string | null {
    const engine = this.aim(event);
    const hit = engine && this.raycaster.intersectObjects(engine.night.pickable, false)[0];
    return hit ? sectionIdOf(hit.object, this.spec().field.sectorId) : null;
  }

  private pickSeat(event: PointerEvent): Seat | null {
    const chairs = this.chairs();
    if (!chairs || !this.aim(event)) {
      return null;
    }
    const hit = this.raycaster.intersectObjects(chairs.meshes, false)[0];
    return hit?.instanceId === undefined
      ? null
      : chairs.seatAt(hit.object as InstancedMesh, hit.instanceId);
  }

  private hover(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') {
      return;
    }
    const view = this.view();
    const cursor = this.canvas().nativeElement.style;
    if (view === 'seats') {
      const seat = this.pickSeat(event);
      const sold = seat && this.seatStatuses().get(seat.id) === 'sold';
      cursor.cursor = seat && !sold ? 'pointer' : 'grab';
      this.seatTip.set(seat ? this.tipFor(event, seat) : null);
    } else if (view !== 'pov') {
      const id = this.pickSection(event);
      cursor.cursor = id ? 'pointer' : 'grab';
      this.pointed.set(id);
    }
  }

  private tipFor(event: PointerEvent, seat: Seat): SeatTip {
    const bounds = this.host.nativeElement.getBoundingClientRect();
    const sold = this.seatStatuses().get(seat.id) === 'sold';
    const price = sold ? 'Vendido' : formatPrice(this.prices().get(seat.zoneId) ?? 0);
    return {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
      text: `Fila ${seat.row}, asiento ${seat.number}. ${price}`,
    };
  }

  private click(event: PointerEvent): void {
    const view = this.view();
    if (view === 'seats') {
      const seat = this.pickSeat(event);
      if (seat && this.seatStatuses().get(seat.id) !== 'sold') {
        this.seatToggled.emit(seat.id);
      }
    } else if (view !== 'pov') {
      const id = this.pickSection(event);
      if (id) {
        this.sectorSelected.emit(id);
      }
    }
  }

  /** The floating name of the highlighted section follows it on screen. */
  private placeLabel(engine: Engine): void {
    const view = this.view();
    const id =
      view === 'overview' || view === 'section'
        ? highlightedSection(this.pointed(), this.listedId(), this.sectorId())
        : null;
    const summary = id ? this.summaries().find((entry) => entry.id === id) : undefined;
    if (!summary) {
      if (untracked(this.label)) {
        this.label.set(null);
      }
      return;
    }
    const { centre } = sectorFrame(this.spec(), summary.id);
    const point = new Vector3(centre.x, centre.y + 6, centre.z).project(engine.camera);
    const { clientWidth, clientHeight } = this.host.nativeElement;
    const next: Label = {
      // Kept inside the scene even when the section is near an edge.
      x: clamp(((point.x + 1) / 2) * clientWidth, 110, Math.max(110, clientWidth - 110)),
      y: clamp(((1 - point.y) / 2) * clientHeight, 90, Math.max(90, clientHeight - 20)),
      name: summary.name,
      availability: availabilityText(summary),
      price: summary.price === null ? '' : `desde ${formatPrice(summary.price)} final`,
    };
    const current = untracked(this.label);
    if (
      !current ||
      current.name !== next.name ||
      current.availability !== next.availability ||
      Math.abs(current.x - next.x) + Math.abs(current.y - next.y) > 1
    ) {
      this.label.set(next);
    }
  }

  private pinchSpread(): number {
    const [first, second] = [...this.pointers.values()];
    return second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
  }

  private release(engine: Engine): void {
    engine.night.dispose();
    engine.models.dispose();
    engine.composer?.passes.forEach((pass) => pass.dispose());
    engine.composer?.dispose();
    engine.renderer.dispose();
    engine.renderer.forceContextLoss();
  }

  private dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    untracked(this.chairs)?.dispose();
    void this.chairGeometry?.then(
      (geometry) => geometry.dispose(),
      () => undefined,
    );
    const engine = untracked(this.engine);
    if (engine) {
      this.release(engine);
    }
  }
}
