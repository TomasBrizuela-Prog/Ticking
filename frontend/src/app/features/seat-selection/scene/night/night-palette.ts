import { readScenePalette, ScenePalette } from '../scene-palette';

/** Colors of the night scene, read from the design tokens. */
export interface NightPalette {
  sky: string;
  structure: string;
  steel: string;
  ground: string;
  floorLit: string;
  chairSold: string;
  light: string;
  beam: string;
  screen: string;
  led: string;
  ledText: string;
  ledPrice: string;
  glow: string;
  crowd: string;
  /** The buyer's colors are the same as everywhere else. */
  user: ScenePalette;
}

export function readNightPalette(element: Element): NightPalette {
  const styles = getComputedStyle(element);
  const night = (name: string) => styles.getPropertyValue(`--color-night-${name}`).trim();
  return {
    sky: night('sky'),
    structure: night('structure'),
    steel: night('steel'),
    ground: night('ground'),
    floorLit: night('floor-lit'),
    chairSold: night('chair-sold'),
    light: night('light'),
    beam: night('beam'),
    screen: night('screen'),
    led: night('led'),
    ledText: night('led-text'),
    ledPrice: night('led-price'),
    glow: night('glow'),
    crowd: night('crowd'),
    user: readScenePalette(element),
  };
}
