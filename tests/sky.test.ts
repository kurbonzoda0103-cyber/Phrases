import { describe, expect, it } from 'vitest';
import { newFsrsData, review } from '../src/srs/scheduler';
import type { CardRec, Phrase } from '../src/types';
import { addReviewDay, buildSky, lastDays, nextDueIn, phraseLevel, starPosition } from '../src/ui/skyModel';

const T0 = new Date('2026-03-10T09:00:00');

function phrase(id: string, deck = 'Основная'): Phrase {
  return { id, en: id, ru: id, example: '', deck, createdAt: 1 };
}
function cards(id: string, fsrs = newFsrsData(T0)): CardRec[] {
  return [
    { id: `${id}:en-ru`, phraseId: id, dir: 'en-ru', fsrs },
    { id: `${id}:ru-en`, phraseId: id, dir: 'ru-en', fsrs: newFsrsData(T0) },
  ];
}

describe('небо (звёзды из фраз)', () => {
  it('положение звезды всегда одно и то же и лежит внутри неба', () => {
    const a = starPosition('abc'), b = starPosition('abc');
    expect(a).toEqual(b);
    for (const id of ['a', 'b', 'c', 'dd', 'фраза-1', 'x'.repeat(30)]) {
      const p = starPosition(id);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(1);
    }
  });

  it('центр остаётся свободным для кнопки', () => {
    let inside = 0;
    for (let i = 0; i < 400; i++) {
      const { x, y } = starPosition('id' + i);
      const dx = (x - 0.5) / 0.26, dy = (y - 0.46) / 0.17;
      if (dx * dx + dy * dy <= 1) inside++;
    }
    expect(inside).toBeLessThan(8); // почти никогда
  });

  it('новая фраза тусклая, выученная ярче', () => {
    const fresh = phraseLevel(cards('n'));
    const learned = phraseLevel(cards('l', review(review(newFsrsData(T0), 'easy', T0), 'good', new Date('2026-03-20T09:00:00'))));
    expect(fresh).toBe(0);
    expect(learned).toBeGreaterThan(fresh);
    expect(learned).toBeLessThanOrEqual(1);
  });

  it('звезда «горит» тёплым, когда карточку пора повторять', () => {
    const f = review(newFsrsData(T0), 'good', T0); // вернётся через несколько минут
    const sky = buildSky([phrase('p')], cards('p', f), new Date(f.due + 1000));
    expect(sky.stars[0].due).toBe(true);
    const calm = buildSky([phrase('p')], cards('p', f), T0);
    expect(calm.stars[0].due).toBe(false);
  });

  it('колоды соединяются в созвездия, разные колоды между собой — нет', () => {
    const ps = [phrase('a1', 'A'), phrase('a2', 'A'), phrase('a3', 'A'), phrase('b1', 'B')];
    const sky = buildSky(ps, ps.flatMap((p) => cards(p.id)), T0);
    for (const [i, j] of sky.lines) expect(sky.stars[i].deck).toBe(sky.stars[j].deck);
    expect(sky.lines.length).toBeLessThanOrEqual(2); // у колоды из трёх звёзд не больше двух линий
  });

  it('пустое небо не падает', () => {
    expect(buildSky([], [], T0)).toEqual({ stars: [], lines: [] });
  });
});

describe('дни занятий и ближайшая звезда', () => {
  it('последние 7 дней: сегодня справа, занятые дни отмечены', () => {
    const today = new Date('2026-03-10T20:00:00');
    const dots = lastDays(['2026-03-10', '2026-03-08', '2026-02-01'], today);
    expect(dots).toHaveLength(7);
    expect(dots[6]).toMatchObject({ key: '2026-03-10', lit: true, today: true });
    expect(dots[4]).toMatchObject({ key: '2026-03-08', lit: true, today: false });
    expect(dots[5].lit).toBe(false);
    expect(dots[0].key).toBe('2026-03-04');
  });

  it('день добавляется один раз', () => {
    const a = addReviewDay([], '2026-03-10');
    expect(addReviewDay(a, '2026-03-10')).toBe(a);
    expect(addReviewDay(a, '2026-03-09')).toEqual(['2026-03-09', '2026-03-10']);
  });

  it('через сколько загорится ближайшая звезда', () => {
    const easy = review(newFsrsData(T0), 'easy', T0); // через дни
    const ms = nextDueIn(cards('z', easy), T0)!;
    expect(ms).toBeGreaterThan(3600 * 1000);
    expect(nextDueIn(cards('new'), T0)).toBeNull(); // только новые — ждать нечего
  });
});
