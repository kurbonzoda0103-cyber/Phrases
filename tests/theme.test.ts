import { expect, it } from 'vitest';
import { resolveTheme } from '../src/ui/theme';

it('тема: «как в системе» следует за телефоном, выбранная вручную — нет', () => {
  expect(resolveTheme('auto', true)).toBe('dark');
  expect(resolveTheme('auto', false)).toBe('light');
  expect(resolveTheme('light', true)).toBe('light');
  expect(resolveTheme('dark', false)).toBe('dark');
});
