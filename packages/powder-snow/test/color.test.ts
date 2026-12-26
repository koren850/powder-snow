import { describe, expect, it } from 'vitest';
import { channelsIn } from '../src/color';

describe('colours as the browser writes them', () => {
  it('reads the channels without painting, as some browsers give back random pixels', () => {
    expect(channelsIn('#262624')).toEqual([38, 38, 36, 255]);
    expect(channelsIn('rgba(255, 0, 10, 0.5)')).toEqual([255, 0, 10, 127.5]);
    expect(channelsIn('rgba(0, 0, 0, 0)')).toEqual([0, 0, 0, 0]);
  });

  it('leaves newer notations to be painted', () => {
    expect(channelsIn('oklch(0.7 0.1 200)')).toBeNull();
  });
});
