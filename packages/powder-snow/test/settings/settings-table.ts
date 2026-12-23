/** Writes docs/settings.md from the definitions, so that the two cannot drift apart. */
import { SETTINGS, type Group, type SettingSpec } from '../../src/settings/definitions';
import { PRESET_HELP, SETTING_HELP } from '../../src/settings/help';
import { PRESETS, PRESET_NAMES } from '../../src/settings/presets';

function values(spec: SettingSpec): string {
  switch (spec.type) {
    case 'number':
      return `${spec.min} to ${spec.max} (step ${spec.step})${spec.unit ? ` ${spec.unit}` : ''}`;
    case 'boolean':
      return 'true or false';
    case 'color':
      return 'CSS colour';
    case 'text':
      return `up to ${spec.maxLength} characters`;
    case 'choice':
      return spec.choices.join(', ');
  }
}

function groupTable(group: Group): string {
  const rows = Object.entries(SETTINGS as Record<string, SettingSpec>)
    .filter(([, spec]) => spec.group === group)
    .map(([key, spec]) => {
      const help = SETTING_HELP[key as keyof typeof SETTINGS];
      return `| \`${key}\` | ${values(spec)} | \`${JSON.stringify(spec.default)}\` | ${help.short} ${help.more} |`;
    });
  return [`## ${group}`, '', '| Setting | Values | Default | What it does |', '|---|---|---|---|', ...rows].join('\n');
}

function presetList(): string {
  const items = PRESET_NAMES.map((name) => {
    const changes = Object.entries(PRESETS[name]).map(([key, value]) => `${key} ${JSON.stringify(value)}`);
    return `- \`${name}\`: ${PRESET_HELP[name].short} ${changes.length ? `Changes: ${changes.join(', ')}.` : 'The defaults.'}`;
  });
  return ['## Presets', '', ...items].join('\n');
}

export function settingsDocument(): string {
  const groups = [...new Set(Object.values(SETTINGS).map((spec) => spec.group))];
  const intro = [
    '# Settings',
    '',
    'Generated from `packages/powder-snow/src/settings/` by `npm run docs`. Do not edit by hand.',
    '',
    'A `×` setting is a multiplier: 1 is the normal behaviour.',
  ].join('\n');
  return `${[intro, ...groups.map(groupTable), presetList()].join('\n\n')}\n`;
}
