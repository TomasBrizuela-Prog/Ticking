/** Colors of the 3D scene, read from the design tokens so there are no hex values here. */
export interface ScenePalette {
  seatAvailable: string;
  seatSold: string;
  holoCyan: string;
  holoLilac: string;
  holoPeach: string;
  ink: string;
  stageSide: string;
  plaster: string;
  tiers: string[];
  edge: string;
  field: string;
  fieldOutline: string;
  fieldLabel: string;
  shadow: string;
  onDark: string;
  displayFont: string;
}

export function readScenePalette(element: Element): ScenePalette {
  const styles = getComputedStyle(element);
  const token = (name: string) => styles.getPropertyValue(name).trim();
  return {
    seatAvailable: token('--color-tinta'),
    seatSold: token('--color-niebla'),
    holoCyan: token('--color-holo-cian'),
    holoLilac: token('--color-holo-lila'),
    holoPeach: token('--color-holo-durazno'),
    ink: token('--color-tinta'),
    stageSide: token('--color-tinta-stage'),
    plaster: token('--color-yeso'),
    tiers: [1, 2, 3, 4].map((index) => token(`--color-model-${index}`)),
    edge: token('--color-model-edge'),
    field: token('--color-model-field'),
    fieldOutline: token('--color-niebla'),
    fieldLabel: token('--color-model-edge'),
    shadow: token('--color-model-shadow'),
    onDark: token('--color-on-dark'),
    displayFont: token('--font-display'),
  };
}
