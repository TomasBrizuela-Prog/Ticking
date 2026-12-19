import seed from '../../../../../backend/src/main/resources/seed/venues.json';
import { generateVenue } from '../../core/venue/venue-generator';
import { VenueSpec } from '../../core/venue/venue-spec';
import { miniMapPlan } from './mini-map-shapes';
import { buildPriceBoard } from './price-board';

function venue(id: string) {
  const spec = seed.find((candidate) => candidate.id === id)!.spec as unknown as VenueSpec;
  return { spec, layout: generateVenue(spec) };
}

function board(id: string, soldOut: string[] = []) {
  const { spec, layout } = venue(id);
  const prices = spec.zones.map((zone) => ({
    id: zone.id,
    name: zone.name,
    price: zone.referencePrice,
  }));
  const availability = spec.zones.map((zone) => ({
    zoneId: zone.id,
    capacity: 100,
    available: soldOut.includes(zone.id) ? 0 : 100,
    standing: false,
  }));
  return buildPriceBoard(spec, layout, prices, availability);
}

describe('buildPriceBoard', () => {
  it('lays a stadium out as stands by levels, with the field apart', () => {
    const { standing, matrix, blocks } = board('monumental', ['sivori-media']);

    expect(standing.map((cell) => cell.zoneId)).toEqual(['campo']);
    expect(matrix?.columns).toEqual(['Baja', 'Media', 'Alta']);
    expect(matrix?.rows.map((row) => row.name)).toEqual([
      'Sívori',
      'San Martín',
      'Centenario',
      'Belgrano',
    ]);
    expect(matrix?.rows[0].cells.map((cell) => cell?.level)).toEqual([
      'available',
      'soldOut',
      'available',
    ]);
    // Nothing is sold behind the stage.
    expect(matrix?.rows[2].note).toBeTruthy();
    expect(blocks).toEqual([]);
  });

  it('groups a theatre by floor', () => {
    const { blocks } = board('gran-rex');

    expect(blocks.map((block) => block.name)).toEqual(['Platea', 'Pullman']);
    expect(blocks[0].cells.map((cell) => cell.zoneId).sort()).toEqual(['platea', 'platea-alta']);
  });

  it('shows a cinema as a single room', () => {
    expect(board('cinema-room-1').blocks.map((block) => block.name)).toEqual(['Sala']);
  });

  it('falls back to a plain list for other venues', () => {
    const { matrix, blocks, standing } = board('kempes');

    expect(matrix).toBeNull();
    expect(blocks.map((block) => block.name)).toEqual([null]);
    expect(standing).toHaveLength(1);
  });

  it('has only standing zones in a venue without seats', () => {
    const { standing, matrix, blocks } = board('aerodromo');

    expect(standing.map((cell) => cell.zoneId).sort()).toEqual(['general', 'vip']);
    expect(matrix).toBeNull();
    expect(blocks).toEqual([]);
  });
});

describe('miniMapPlan', () => {
  it.each(['monumental', 'kempes', 'gran-rex', 'cinema-room-1', 'aerodromo'])(
    'draws every zone of %s',
    (id) => {
      const { spec, layout } = venue(id);
      const plan = miniMapPlan(spec, layout);

      expect(new Set(plan.shapes.map((shape) => shape.zoneId))).toEqual(
        new Set(layout.sectors.map((sector) => sector.zoneId)),
      );
      expect(plan.shapes.every((shape) => !shape.d.includes('NaN'))).toBe(true);
      expect(plan.viewBox).not.toContain('NaN');
    },
  );
});
