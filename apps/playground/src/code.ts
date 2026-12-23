/** Writes the createSnow call that gives what is on screen. */
import type { PresetName, Settings } from 'powder-snow/settings';

export const SURFACE_CLASS = 'snow-surface';
export const SOLID_CLASS = 'snow-solid';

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

export function writeCode({ preset, settings, hasSurfaces, hasSolids }: CodeState): string {
  const lines = ["import { createSnow } from 'powder-snow';", '', 'const snow = createSnow({'];
  if (hasSurfaces) lines.push('  // Snow lands on these, and balls hit them.', `  surfaces: '.${SURFACE_CLASS}',`);
  if (hasSolids) lines.push('  // Balls hit these, but no snow gathers.', `  solids: '.${SOLID_CLASS}',`);
  lines.push(`  preset: ${literal(preset)},`);
  const changes = Object.entries(settings);
  if (changes.length > 0) {
    lines.push('  settings: {');
    for (const [name, value] of changes) lines.push(`    ${name}: ${literal(value)},`);
    lines.push('  },');
  }
  lines.push('});');
  return lines.join('\n');
}
