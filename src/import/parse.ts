import { t } from '../i18n';
// Разбор списка «english | русский» (по одной фразе на строку).
// Необязательно третья часть — пример: english | русский | пример.

export type RowStatus = 'ok' | 'dup' | 'error';

export interface ParsedRow {
  line: number; // номер строки в тексте (с 1)
  raw: string;
  en: string;
  ru: string;
  example: string;
  status: RowStatus;
  reason?: string;
}

export function normalizeKey(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * @param existing английские фразы, которые уже есть в приложении (для поиска дублей)
 */
export function parseList(text: string, existing: Iterable<string> = []): ParsedRow[] {
  const seen = new Set<string>();
  for (const e of existing) seen.add(normalizeKey(e));
  const rows: ParsedRow[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((raw, i) => {
    if (!raw.trim()) return; // пустые строки пропускаем молча
    const row: ParsedRow = { line: i + 1, raw, en: '', ru: '', example: '', status: 'ok' };
    const parts = raw.split('|').map((p) => p.trim());
    if (parts.length < 2) {
      return void rows.push({ ...row, status: 'error', reason: t('нет разделителя «|»') });
    }
    if (parts.length > 3) {
      return void rows.push({ ...row, status: 'error', reason: t('слишком много «|» (нужно: english | русский)') });
    }
    [row.en, row.ru] = parts;
    row.example = parts[2] ?? '';
    if (!row.en) return void rows.push({ ...row, status: 'error', reason: t('пустой английский') });
    if (!row.ru) return void rows.push({ ...row, status: 'error', reason: t('пустой русский') });
    const key = normalizeKey(row.en);
    if (seen.has(key)) {
      row.status = 'dup';
      row.reason = t('такая фраза уже есть');
    } else {
      seen.add(key);
    }
    rows.push(row);
  });
  return rows;
}

export function summarize(rows: ParsedRow[]): { ok: number; dup: number; error: number } {
  return {
    ok: rows.filter((r) => r.status === 'ok').length,
    dup: rows.filter((r) => r.status === 'dup').length,
    error: rows.filter((r) => r.status === 'error').length,
  };
}
