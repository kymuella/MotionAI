import type { ReactNode } from 'react';
import { siteRoutes } from '../../../shared/siteRoutes';
import logo from '../academic-ui/primary-horizontal.svg';
import './home.css';

const sections = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Features', href: '/#features' },
  { label: 'FAQ', href: '/#faq' },
];

export function PublicLayout({ children, onHome = false }: { children: ReactNode; onHome?: boolean }) {
  const links = onHome ? sections.map(link => ({ ...link, href: link.href.slice(1) })) : sections;

  return <div className="motion-site">
    <a className="site-skip" href="#main">Skip to content</a>
    <header className="site-header">
      <div className="site-nav site-wrap">
        <a className="site-brand" href={siteRoutes.home} aria-label="Motion home"><img src={logo} alt="Motion" width="115" height="31" /></a>
        <nav className="desktop-nav" aria-label="Main navigation">
          {links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
        </nav>
        <div className="site-nav-actions">
          <details className="mobile-nav">
            <summary>Menu</summary>
            <nav aria-label="Main navigation">
              {links.map(link => <a key={link.href} href={link.href} onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); }}>{link.label}</a>)}
            </nav>
          </details>
          <a className="site-button site-button-login" href={siteRoutes.login}>Log in <span aria-hidden="true">↗</span></a>
        </div>
      </div>
    </header>

    <main id="main" tabIndex={-1}>{children}</main>

    <footer className="site-footer">
      <div className="site-wrap footer-grid">
        <div className="footer-brand">
          <a className="site-brand" href={siteRoutes.home} aria-label="Motion home"><img src={logo} alt="Motion" width="115" height="31" /></a>
          <p>Plan your semester around the time you have.</p>
        </div>
        <nav aria-label="Product">
          <h2>Product</h2>
          {links.slice(0, 2).map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
          <a href={siteRoutes.founders} aria-current={onHome ? undefined : 'page'}>Founders</a>
        </nav>
        <nav aria-label="Help and account">
          <h2>Help and account</h2>
          <a href={links[2].href}>FAQ</a>
          <a href={siteRoutes.login}>Log in</a>
        </nav>
      </div>
      <div className="site-wrap"><p className="footer-copyright">© {new Date().getFullYear()} Motion</p></div>
    </footer>
  </div>;
}
