/** The parts of a Three.js object that picking looks at. */
export interface Named {
  name: string;
  parent: Named | null;
}

const SECTION_PREFIX = 'SEC_';
const FIELD_NAME = 'STRUCTURE_field';

/**
 * The loader splits a mesh with several materials into children named after it with a number
 * at the end. Sector ids never contain an underscore.
 */
const PART_SUFFIX = /_\d+$/;

/** The section a ray hit belongs to. The field counts as the standing section. */
export function sectionIdOf(object: Named | null, fieldSectorId: string): string | null {
  for (let current = object; current; current = current.parent) {
    if (current.name.startsWith(SECTION_PREFIX)) {
      return current.name.slice(SECTION_PREFIX.length).replace(PART_SUFFIX, '');
    }
    if (current.name.replace(PART_SUFFIX, '') === FIELD_NAME) {
      return fieldSectorId;
    }
  }
  return null;
}

/** Hover state: the section under the pointer wins over the one focused from the list. */
export function highlightedSection(
  pointed: string | null,
  listed: string | null,
  focused: string | null,
): string | null {
  return pointed ?? listed ?? focused;
}
