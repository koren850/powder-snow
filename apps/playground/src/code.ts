/** Writes the createSnow call that gives what is on screen. */
import { resolveSettings, type PresetName, type Settings } from 'powder-snow/settings';
import { snowmanProblem } from './snowman';

export const SURFACE_CLASS = 'snow-surface';
export const SOLID_CLASS = 'snow-solid';
export const ARRIVAL_DEPTH = 32; // px on the boxes: enough for a ball of a good size, and the hand still reaches the box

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
function arrival(settings: Settings): string[] {
  const cover = `snow.cover(${ARRIVAL_DEPTH});`;
  // A background that cannot be touched has no use for a snowman, and in snow that does not stick it falls apart.
  const pointless = !settings.interactive || settings.stickiness === 0;
  if (pointless || snowmanProblem(settings)) return ['// Start with snow already lying.', cover];
  return ['// Start with snow already lying, and a snowman.', cover, 'snow.addSnowman({ size: 0.8 });'];
}

export function writeCode({ preset, settings, hasSurfaces, hasSolids }: CodeState): string {
  const lines = [
    '// Install first: https://github.com/koren850/powder-snow#install',
    "import { createSnow } from 'powder-snow';",
    '',
  ];
  lines.push('const snow = createSnow({');
  if (hasSurfaces)
    lines.push(
      `  // Give your own boxes class="${SURFACE_CLASS}": snow lands on them, and balls hit them.`,
      `  surfaces: '.${SURFACE_CLASS}',`,
    );
  if (hasSolids)
    lines.push(
      `  // Give class="${SOLID_CLASS}" to what balls hit, but where no snow gathers.`,
      `  solids: '.${SOLID_CLASS}',`,
    );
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
