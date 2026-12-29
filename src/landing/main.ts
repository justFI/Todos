import './landing.css';

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Installed home-screen app opened on "/" (older installs) → go straight to the tool.
if (window.matchMedia('(display-mode: standalone)').matches) {
  window.location.replace('/app/');
}

// Returning users get a "continue" label instead of the sign-up pitch.
function applyReturningCta(): void {
  let returning = false;
  try {
    returning = localStorage.getItem('unlost:returning') === '1';
  } catch {
    returning = false;
  }
  if (!returning) return;
  document.querySelectorAll<HTMLElement>('[data-cta-label]').forEach((el) => {
    el.textContent = '继续使用';
  });
}

// Fade sections in as they enter the viewport.
function setupReveal(): void {
  const targets = document.querySelectorAll<HTMLElement>('.reveal');
  if (prefersReducedMotion || !('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.12 }
  );
  targets.forEach((el) => io.observe(el));
}

// Hero demo: type a messy message, detect 3 things, split into items, loop.
const DEMO_TEXT = '下午3点和李姐对一下报价，明早10点提醒我交周报，合同等王总回复 急';
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

async function runDemo(): Promise<void> {
  const win = document.getElementById('demo-window');
  const text = document.getElementById('demo-text');
  const hint = document.getElementById('demo-hint');
  const items = document.querySelectorAll<HTMLElement>('#demo-items .item');
  if (!win || !text || !hint) return;

  const showFinal = () => {
    text.textContent = DEMO_TEXT;
    hint.hidden = false;
    items.forEach((el) => el.classList.add('is-in'));
    win.classList.add('is-split');
  };

  if (prefersReducedMotion) {
    showFinal();
    return;
  }

  for (;;) {
    // reset
    win.classList.remove('is-split', 'is-typing-done');
    hint.hidden = true;
    items.forEach((el) => el.classList.remove('is-in'));
    text.textContent = '';
    await sleep(700);

    // type
    win.classList.add('is-typing');
    for (const ch of DEMO_TEXT) {
      text.textContent += ch;
      await sleep(ch === '，' ? 260 : 55 + Math.random() * 45);
    }
    win.classList.remove('is-typing');
    win.classList.add('is-typing-done');
    await sleep(450);

    // detect
    hint.hidden = false;
    await sleep(1300);

    // split
    win.classList.add('is-split');
    for (const el of items) {
      el.classList.add('is-in');
      await sleep(220);
    }
    await sleep(4200);
  }
}

function init(): void {
  applyReturningCta();
  setupReveal();
  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());
  void runDemo();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
