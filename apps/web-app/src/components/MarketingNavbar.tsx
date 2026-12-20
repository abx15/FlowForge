'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const navLinks = [
  { href: '/platform', label: 'Platform' },
  { href: '/how-it-works', label: 'How it works' },
  { href: '/use-cases', label: 'Use cases' },
  { href: '/security', label: 'Security' },
  { href: '/docs', label: 'Docs' },
];

export function MarketingNavbar() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  return (
    <header className={`marketing-nav${scrolled ? ' is-scrolled' : ''}`}>
      <div className="marketing-nav-inner">
        <Link className="marketing-brand" href="/" aria-label="FlowForge home" onClick={() => setMenuOpen(false)}>
          <span className="marketing-brand-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M6 5h12v3.2H9.6v3.1h6.8v3.2H9.6V19H6V5Z" fill="currentColor" />
            </svg>
          </span>
          <span>FlowForge</span>
        </Link>

        <nav className="marketing-nav-links" aria-label="Main navigation">
          {navLinks.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={active ? 'is-active' : undefined}
                aria-current={active ? 'page' : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="marketing-nav-actions">
          <Link className="marketing-signin" href="/login">
            Sign in
          </Link>
          <Link className="marketing-nav-cta" href="/register">
            Get started <span aria-hidden="true">→</span>
          </Link>
        </div>

        <button
          type="button"
          className={`marketing-menu-toggle${menuOpen ? ' is-open' : ''}`}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="marketing-mobile-drawer"
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <span />
          <span />
          <span />
        </button>
      </div>

      {menuOpen && (
        <>
          <div className="marketing-menu-backdrop" aria-hidden="true" onClick={() => setMenuOpen(false)} />
          <nav
            id="marketing-mobile-drawer"
            className="marketing-mobile-menu-panel"
            aria-label="Mobile navigation"
          >
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={pathname === link.href ? 'is-active' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <div className="marketing-mobile-divider" />
            <Link className="marketing-mobile-signin" href="/login" onClick={() => setMenuOpen(false)}>
              Sign in
            </Link>
            <Link className="marketing-mobile-cta" href="/register" onClick={() => setMenuOpen(false)}>
              Create workspace <span aria-hidden="true">→</span>
            </Link>
          </nav>
        </>
      )}
    </header>
  );
}
