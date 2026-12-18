import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Moon, Sun, Phone, Mail } from 'lucide-react';
import { Logo } from '../ui/kit';
import Button from '../ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useUI } from '../../context/UIContext';
import { PORTALS, COUNTRY, COMPANY } from '../../lib/constants';

// Jump to a section of the home page: scroll when already there, otherwise open the home page at that section (?go=id).
export function useJump() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  return (id) => {
    if (pathname === '/') document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else nav(`/?go=${id}`);
  };
}

const LINKS = [['how', 'How it works'], ['checks', 'What we check'], ['plans', 'Plans'], ['faq', 'FAQ']];

// Top bar shared by the home page and the sign-in / sign-up page.
export function SiteNav() {
  const { user } = useAuth();
  const { theme, setTheme } = useUI();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const jump = useJump();

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  // the phone menu covers the page: lock the page behind it; it closes with the X, a link, or Escape
  useEffect(() => {
    if (!menu) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && setMenu(false);
    const onSize = () => window.innerWidth > 900 && setMenu(false);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onSize);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onSize); };
  }, [menu]);

  const go = (id) => { setMenu(false); jump(id); };

  return (
    <header className={`home-nav ${scrolled ? 'scrolled' : ''} ${menu ? 'menu-open' : ''}`}>
      <div className="wrap row">
        <Link to="/" className="logo-chip"><Logo height={58} /></Link>
        <nav className={menu ? 'open' : ''}>
          {LINKS.map(([id, l]) => <button key={id} onClick={() => go(id)}>{l}</button>)}
          {!user && <Link to="/login" className="nav-signin" onClick={() => setMenu(false)}>Sign in</Link>}
        </nav>
        <div className="nav-actions">
          <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
          {user ? (
            <Link to={PORTALS[user.role].home}><Button size="sm">My dashboard</Button></Link>
          ) : (
            <>
              <Link to="/login" className="hide-sm"><Button variant="ghost" size="sm">Sign in</Button></Link>
              <Link to="/signup"><Button size="sm">Get started</Button></Link>
            </>
          )}
          <button className="icon-btn menu-toggle" onClick={() => setMenu((m) => !m)} aria-label="Menu">{menu ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const jump = useJump();
  return (
    <footer className="home-foot">
      <div className="wrap foot-grid">
        <div><span className="logo-chip"><Logo height={52} /></span><p>Certified digital vehicle inspections across {COUNTRY}.</p></div>
        <div><h5>Portals</h5>{Object.entries(PORTALS).map(([r, p]) => <Link key={r} to={`/login?role=${r}`}>{p.label}</Link>)}</div>
        <div><h5>Company</h5><button onClick={() => jump('how')}>How it works</button><button onClick={() => jump('plans')}>Plans</button><button onClick={() => jump('faq')}>FAQ</button><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link></div>
        <div><h5>Contact</h5><span><Phone size={14} /> {COMPANY.phone}</span><span><Mail size={14} /> {COMPANY.email}</span></div>
      </div>
      <div className="wrap foot-base">© {new Date().getFullYear()} Car InspectO. All rights reserved.</div>
    </footer>
  );
}
