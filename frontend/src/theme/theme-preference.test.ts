import { describe, expect, it } from '@jest/globals';

import { modeFromSaved, resolveThemeId } from '@/theme/theme-preference';

describe('resolveThemeId', () => {
  it('stays light in light mode even when the phone is dark', () => {
    expect(resolveThemeId('light', 'dark')).toBe('light');
  });

  it('is dark in dark mode even when the phone is light', () => {
    expect(resolveThemeId('dark', 'light')).toBe('dark');
  });

  it('follows the phone in system mode', () => {
    expect(resolveThemeId('system', 'dark')).toBe('dark');
    expect(resolveThemeId('system', 'light')).toBe('light');
  });

  it('falls back to light when the phone does not say', () => {
    expect(resolveThemeId('system', null)).toBe('light');
    expect(resolveThemeId('system', 'unspecified')).toBe('light');
  });
});

describe('modeFromSaved', () => {
  it('defaults to light for someone who never chose', () => {
    expect(modeFromSaved(null)).toBe('light');
  });

  it('keeps a valid saved choice', () => {
    expect(modeFromSaved('system')).toBe('system');
    expect(modeFromSaved('dark')).toBe('dark');
  });

  it('ignores unknown saved values', () => {
    expect(modeFromSaved('sepia')).toBe('light');
  });
});
