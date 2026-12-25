'use client';

import { useEffect } from 'react';

const TILT_SELECTOR = '.card-3d, .trigger-card, .stats-band-card, .template-card';

const REVEAL_SELECTOR = [
  '.marketing-hero-copy > *',
  '.scene3d-wrapper',
  '.page-hero > *',
  '.marketing-section-heading',
  '.stats-band-card',
  '.card-3d',
  '.trigger-card',
  '.recipe-card',
  '.node-ref-card',
  '.sim-container',
  '.stack3d-layer',
  '.faq-list details',
  '.marketing-cta > *',
  '.credential-form',
  '.usage-grid article',
].join(', ');

export function MarketingMotion() {
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Scroll progress bar
    const bar = document.getElementById('ff-scroll-progress');
    let ticking = false;
    const updateBar = () => {
      ticking = false;
      if (!bar) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, window.scrollY / max) : 0;
      bar.style.transform = `scaleX(${progress})`;
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateBar);
      }
    };
    updateBar();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    // Scroll-triggered reveals with per-group stagger
    const groups = new Map<Element, Element[]>();
    document.querySelectorAll(REVEAL_SELECTOR).forEach((el) => {
      const parent = el.parentElement ?? document.body;
      const list = groups.get(parent) ?? [];
      list.push(el);
      groups.set(parent, list);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('ff-inview');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
    );

    groups.forEach((list) => {
      list.forEach((el, i) => {
        (el as HTMLElement).style.setProperty('--ff-delay', `${Math.min(i, 6) * 70}ms`);
        el.classList.add('ff-anim');
        observer.observe(el);
      });
    });

    // Pointer-driven 3D tilt + cursor spotlight on cards
    let cleanupTilt: (() => void) | undefined;
    if (!reduceMotion) {
      const tiltCards = Array.from(document.querySelectorAll<HTMLElement>(TILT_SELECTOR));
      const moveHandlers: Array<() => void> = [];

      tiltCards.forEach((el) => {
        const onMove = (e: PointerEvent) => {
          if (e.pointerType !== 'mouse') return;
          const rect = el.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width - 0.5;
          const py = (e.clientY - rect.top) / rect.height - 0.5;
          el.style.setProperty('--mx', `${(px + 0.5) * 100}%`);
          el.style.setProperty('--my', `${(py + 0.5) * 100}%`);
          el.style.transform = `perspective(1000px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 9).toFixed(2)}deg) translateY(-4px)`;
        };
        const onLeave = () => {
          el.style.transform = '';
        };
        el.addEventListener('pointermove', onMove, { passive: true });
        el.addEventListener('pointerleave', onLeave);
        moveHandlers.push(() => {
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerleave', onLeave);
        });
      });

      cleanupTilt = () => moveHandlers.forEach((fn) => fn());
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      observer.disconnect();
      cleanupTilt?.();
    };
  }, []);

  return <div id="ff-scroll-progress" className="ff-scroll-progress" aria-hidden="true" />;
}
