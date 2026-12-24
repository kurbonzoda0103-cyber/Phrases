import { expect, it } from 'vitest';
import { swipeGrade } from '../src/ui/swipe';

it('свайп: вправо — «Хорошо», влево — «Снова»', () => {
  expect(swipeGrade(120, 500)).toBe('good');
  expect(swipeGrade(-120, 500)).toBe('again');
});
it('короткое медленное движение не оценивает, быстрый взмах — оценивает', () => {
  expect(swipeGrade(50, 600)).toBeNull();
  expect(swipeGrade(-50, 60)).toBe('again');
  expect(swipeGrade(20, 5)).toBeNull();
});
