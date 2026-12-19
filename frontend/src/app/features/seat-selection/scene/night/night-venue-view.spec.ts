import { TestBed } from '@angular/core/testing';
import { BufferGeometry, Group, Mesh, MeshBasicMaterial, WebGLRenderer } from 'three';
import seed from '../../../../../../../backend/src/main/resources/seed/venues.json';
import { generateVenue } from '../../../../core/venue/venue-generator';
import { VenueSpec } from '../../../../core/venue/venue-spec';
import { meshGeometry, VENUE_MODELS_LOADER } from './model-loader';
import { NIGHT_RENDERER, NightVenueView } from './night-venue-view';

const spec = seed.find((venue) => venue.id === 'monumental')!.spec as unknown as VenueSpec;

/** Just enough of a renderer to get as far as loading the model. */
const fakeRenderer = () =>
  ({
    getContext: () => ({ getExtension: () => null, getParameter: () => 8192 }),
    setPixelRatio: () => undefined,
    dispose: () => undefined,
  }) as unknown as WebGLRenderer;

describe('NightVenueView fallbacks', () => {
  async function render(renderer: () => WebGLRenderer, load: () => Promise<Group>) {
    TestBed.configureTestingModule({
      providers: [
        { provide: NIGHT_RENDERER, useValue: renderer },
        {
          provide: VENUE_MODELS_LOADER,
          useValue: () => ({
            venue: load,
            chair: () => Promise.reject(),
            dispose: () => undefined,
          }),
        },
      ],
    });
    const fixture = TestBed.createComponent(NightVenueView);
    fixture.componentRef.setInput('layout', generateVenue(spec));
    fixture.componentRef.setInput('summaries', []);
    fixture.componentRef.setInput('seatStatuses', new Map());
    fixture.componentRef.setInput('prices', new Map());
    fixture.componentRef.setInput('description', 'Estadio');
    const unavailable = vi.fn();
    fixture.componentInstance.unavailable.subscribe(unavailable);
    await fixture.whenStable();
    return unavailable;
  }

  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it('gives up when the browser has no WebGL', async () => {
    const unavailable = await render(
      () => {
        throw new Error('no WebGL');
      },
      () => Promise.resolve(new Group()),
    );

    await vi.waitFor(() => expect(unavailable).toHaveBeenCalled());
  });

  it('gives up when the model cannot be downloaded', async () => {
    const unavailable = await render(fakeRenderer, () => Promise.reject(new Error('404')));

    await vi.waitFor(() => expect(unavailable).toHaveBeenCalled());
  });
});

describe('chair geometry', () => {
  it('applies the scale that compression puts on the node', () => {
    const geometry = new BufferGeometry().setFromPoints([
      { x: 1, y: 1, z: 1 } as never,
      { x: -1, y: 0, z: 0 } as never,
      { x: 0, y: -1, z: 0 } as never,
    ]);
    const mesh = new Mesh(geometry, new MeshBasicMaterial());
    mesh.scale.setScalar(0.25);
    mesh.position.y = 0.5;
    const root = new Group().add(mesh);

    const position = meshGeometry(root).getAttribute('position');

    expect([position.getX(0), position.getY(0), position.getZ(0)]).toEqual([0.25, 0.75, 0.25]);
  });

  it('refuses a model without a mesh', () => {
    expect(() => meshGeometry(new Group())).toThrow('no mesh');
  });
});
