import { beforeEach, describe, expect, it } from 'vitest';
import { setLang, t } from '../src/i18n';
import { formatInterval } from '../src/srs/scheduler';

beforeEach(() => setLang('ru'));

describe('язык интерфейса', () => {
  it('по-русски возвращает исходный текст и подставляет значения', () => {
    expect(t('Осталось: {n}', { n: 5 })).toBe('Осталось: 5');
    expect(t('Нет такой строки в словаре')).toBe('Нет такой строки в словаре');
  });

  it('по-английски переводит по словарю, незнакомое оставляет как есть', () => {
    setLang('en');
    expect(t('Осталось: {n}', { n: 5 })).toBe('Left: 5');
    expect(t('Нет такой строки в словаре')).toBe('Нет такой строки в словаре');
  });

  it('интервалы переводятся вместе с единицами', () => {
    const ms = 10 * 60000;
    expect(formatInterval(ms)).toBe('10 мин');
    setLang('en');
    expect(formatInterval(ms)).toBe('10 min');
    expect(formatInterval(3 * 86400000)).toBe('3 d');
  });
});
