// Оценка свайпом: карточка с ответом едет за пальцем, вправо — «Хорошо», влево — «Снова».
import type { Grade } from '../srs/scheduler';

const LOCK = 10; // с какого сдвига понятно, что палец ведут вбок, а не листают экран
const FAR = 90; // столько надо провести, чтобы оценка засчиталась
const FLICK = 40; // быстрый короткий взмах тоже считается
const FLICK_SPEED = 0.6; // пикселей в миллисекунду

/** Какая оценка получится, если отпустить палец сейчас; null — карточка вернётся на место. */
export function swipeGrade(dx: number, ms: number): Grade | null {
  const x = Math.abs(dx);
  const enough = x >= FAR || (x >= FLICK && x / Math.max(1, ms) >= FLICK_SPEED);
  return enough ? (dx > 0 ? 'good' : 'again') : null;
}

export function bindSwipe(card: HTMLElement, label: Partial<Record<Grade, string>>, onGrade: (g: Grade) => void): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tag = document.createElement('div');
  tag.className = 'swipe-tag';
  tag.setAttribute('aria-hidden', 'true');
  card.classList.add('swipe');
  card.appendChild(tag);

  let id: number | null = null;
  let x0 = 0;
  let y0 = 0;
  let t0 = 0;
  let moving = false;
  let over = false;
  let blockClick = false;

  function paint(dx: number): void {
    card.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 40}deg)` : '';
    const g: Grade = dx > 0 ? 'good' : 'again';
    tag.textContent = dx ? (label[g] ?? '') : '';
    tag.dataset.g = g;
    tag.style.opacity = String(Math.min(1, Math.abs(dx) / FAR));
  }
  function reset(): void {
    id = null;
    if (moving) card.classList.add('back');
    moving = false;
    paint(0);
  }

  card.addEventListener('pointerdown', (e) => {
    blockClick = false;
    if (over || id !== null || !e.isPrimary || e.button !== 0) return;
    id = e.pointerId;
    x0 = e.clientX;
    y0 = e.clientY;
    t0 = e.timeStamp;
  });
  card.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    const dy = e.clientY - y0;
    if (!moving) {
      if (Math.abs(dy) > LOCK && Math.abs(dy) >= Math.abs(dx)) {
        id = null; // листают вверх-вниз
        return;
      }
      if (Math.abs(dx) < LOCK) return;
      moving = true;
      card.classList.remove('back');
      card.setPointerCapture(e.pointerId);
    }
    paint(dx);
  });
  card.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    // Очень быстрый взмах может прийти без промежуточных движений — его тоже считаем.
    if (!moving && Math.abs(dx) >= FLICK && Math.abs(dx) > Math.abs(e.clientY - y0)) moving = true;
    if (!moving) {
      id = null;
      return;
    }
    blockClick = true; // палец мог отпустить над кнопкой звука — это не нажатие
    const g = swipeGrade(dx, e.timeStamp - t0);
    if (!g) return reset();
    over = true;
    if (reduced) return onGrade(g);
    card.classList.add('back');
    card.style.transform = `translateX(${dx > 0 ? 110 : -110}vw)`;
    setTimeout(() => {
      if (card.isConnected) onGrade(g); // пока карточка улетала, экран могли закрыть
    }, 170);
  });
  card.addEventListener('pointercancel', (e) => {
    if (e.pointerId === id) reset();
  });
  card.addEventListener(
    'click',
    (e) => {
      if (!blockClick) return;
      blockClick = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
}
