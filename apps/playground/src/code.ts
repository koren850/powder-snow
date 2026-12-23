/** Writes the createSnow call that gives what is on screen. */
import { resolveSettings, type PresetName, type Settings } from 'powder-snow/settings';

export const SURFACE_CLASS = 'snow-surface';
export const SOLID_CLASS = 'snow-solid';
export const ARRIVAL_MINUTES = 13; // enough snow on the boxes and a first layer on the ground to play with at once

export interface CodeState {
  preset: PresetName;
  settings: Partial<Settings>;
  hasSurfaces: boolean;
  hasSolids: boolean;
}

function literal(value: unknown): string {
  if (typeof value !== 'string') return String(value);
  return `'${JSON.stringify(value).slice(1, -1).replaceAll("'", "\\'")}'`;
}

/** Snow starts empty and builds up slowly, so the code begins as the playground does. */
function arrival({ interactive, stickiness }: Settings): string[] {
  const pile = `snow.pile(${ARRIVAL_MINUTES});`;
  // A background that cannot be touched, or snow that does not stick, has no use for a snowman.
  if (!interactive || stickiness === 0) return ['// Start with snow already lying.', pile];
  return ['// Start with snow already lying, and a snowman.', pile, 'snow.addSnowman({ size: 0.8 });'];
}

export function writeCode({ preset, settings, hasSurfaces, hasSolids }: CodeState): string {
  const lines = ['// Install first: npm install powder-snow', "import { createSnow } from 'powder-snow';", ''];
  lines.push('const snow = createSnow({');
  if (hasSurfaces) lines.push('  // Snow lands on these, and balls hit them.', `  surfaces: '.${SURFACE_CLASS}',`);
  if (hasSolids) lines.push('  // Balls hit these, but no snow gathers.', `  solids: '.${SOLID_CLASS}',`);
  lines.push(`  preset: ${literal(preset)},`);
  const changes = Object.entries(settings);
  if (changes.length > 0) {
    lines.push('  settings: {');
    for (const [name, value] of changes) lines.push(`    ${name}: ${literal(value)},`);
    lines.push('  },');
  }
  lines.push('});', '', ...arrival(resolveSettings(preset, settings)));
  return lines.join('\n');
}
