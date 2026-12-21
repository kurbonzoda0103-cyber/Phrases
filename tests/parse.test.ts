import { describe, expect, it } from 'vitest';
import { parseList, summarize } from '../src/import/parse';

describe('parseList (вставка списком)', () => {
  it('разбирает нормальные строки и пример', () => {
    const rows = parseList('I am hungry | Я голоден\nSee you | Увидимся | See you tomorrow!');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ en: 'I am hungry', ru: 'Я голоден', example: '', status: 'ok', line: 1 });
    expect(rows[1]).toMatchObject({ en: 'See you', ru: 'Увидимся', example: 'See you tomorrow!' });
  });

  it('пропускает пустые строки, учитывает номера строк и Windows-переводы строк', () => {
    const rows = parseList('a | б\r\n\r\n   \r\nc | д');
    expect(rows.map((r) => r.line)).toEqual([1, 4]);
  });

  it('находит строки с ошибками', () => {
    const rows = parseList('без разделителя\n | пусто слева\nпусто справа | \na | b | c | d');
    expect(rows.map((r) => r.status)).toEqual(['error', 'error', 'error', 'error']);
    expect(rows[0].reason).toContain('|');
    expect(rows[1].reason).toContain('английский');
    expect(rows[2].reason).toContain('русский');
  });

  it('предупреждает о дублях внутри списка (без учёта регистра и пробелов)', () => {
    const rows = parseList('Hello | Привет\n  hello   | Здравствуйте');
    expect(rows.map((r) => r.status)).toEqual(['ok', 'dup']);
  });

  it('предупреждает о дублях с уже сохранёнными фразами', () => {
    const rows = parseList('Good morning | Доброе утро\nThanks | Спасибо', ['good morning']);
    expect(rows.map((r) => r.status)).toEqual(['dup', 'ok']);
    expect(summarize(rows)).toEqual({ ok: 1, dup: 1, error: 0 });
  });

  it('пустой текст даёт пустой результат', () => {
    expect(parseList('  \n \n')).toEqual([]);
  });
});
