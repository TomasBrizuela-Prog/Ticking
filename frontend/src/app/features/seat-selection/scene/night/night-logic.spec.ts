import { highlightedSection, Named, sectionIdOf } from './section-picking';
import { DeviceTraits, pickQuality } from './quality';

const object = (name: string, parent: Named | null = null): Named => ({ name, parent });

describe('section picking', () => {
  it('finds the section of a hit mesh, also when the loader split it in parts', () => {
    const group = object('SEC_sivori-alta-a');

    expect(sectionIdOf(group, 'campo')).toBe('sivori-alta-a');
    expect(sectionIdOf(object('SEC_sivori-alta-a_2', group), 'campo')).toBe('sivori-alta-a');
    expect(sectionIdOf(object('Mesh', group), 'campo')).toBe('sivori-alta-a');
  });

  it('counts the field as the standing section and ignores the structure', () => {
    expect(sectionIdOf(object('STRUCTURE_field_1'), 'campo')).toBe('campo');
    expect(sectionIdOf(object('STRUCTURE_shell'), 'campo')).toBeNull();
    expect(sectionIdOf(null, 'campo')).toBeNull();
  });

  it('highlights what is pointed at before what the list or the camera are on', () => {
    expect(highlightedSection('a', 'b', 'c')).toBe('a');
    expect(highlightedSection(null, 'b', 'c')).toBe('b');
    expect(highlightedSection(null, null, 'c')).toBe('c');
    expect(highlightedSection(null, null, null)).toBeNull();
  });
});

describe('quality tiers', () => {
  const desktop: DeviceTraits = {
    cores: 12,
    memory: 16,
    coarsePointer: false,
    maxTextureSize: 16384,
    renderer: 'AMD Radeon Graphics',
  };

  it('gives a capable computer everything', () => {
    expect(pickQuality(desktop)).toBe('high');
  });

  it('lowers a touch device or a modest computer one step', () => {
    expect(pickQuality({ ...desktop, coarsePointer: true })).toBe('medium');
    expect(pickQuality({ ...desktop, cores: 4 })).toBe('medium');
  });

  it('keeps software rendering and very old devices light', () => {
    expect(pickQuality({ ...desktop, renderer: 'Google SwiftShader' })).toBe('low');
    expect(pickQuality({ ...desktop, memory: 2 })).toBe('low');
    expect(pickQuality({ ...desktop, maxTextureSize: 2048 })).toBe('low');
  });
});
