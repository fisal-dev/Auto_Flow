import { StrictMode, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { SessionProvider, useSession } from './lib/session';
import { useShownLocation } from './lib/shown';
import { useWaking } from './lib/waking';
import { Empty, ErrorNote, Loading, Page, SignInPrompt } from './ui';
import { DEMO_HOME, useDemo, type DemoRole } from './ui/demo';
import Home from './pages/Home';
import Parts from './pages/Parts';
import Garages from './pages/Garages';
import Bookings from './pages/Bookings';
import Desk from './pages/Desk';
import SignIn from './pages/SignIn';
import Account from './pages/Account';
import GarageSetup from './pages/GarageSetup';
import Admin from './pages/Admin';
import './app.css';
import { Logo } from './ui/logo';

function Nav() {
  const { user, garages } = useSession();
  const { pathname } = useLocation();
  const tabs = [
    { to: '/garages', label: 'Garages' },
    { to: '/bookings', label: 'My bookings' },
    garages.length ? { to: '/desk', label: 'Garage desk' } : { to: '/account', label: 'Account' },
  ];
  const active = tabs.findIndex((t) => t.to === pathname);
  const list = (
    <div className="relative mx-auto flex w-full max-w-[450px] rounded-full bg-track p-1">
      <span aria-hidden="true" className="absolute bottom-1 left-1 top-1 w-[calc((100%-8px)/3)] rounded-full bg-seg shadow-[0_2px_8px_rgba(0,0,0,.12)] transition-[transform,opacity] duration-500 ease-drawer"
        style={{ transform: `translateX(${Math.max(active, 0) * 100}%)`, opacity: active < 0 ? 0 : 1 }} />
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end className="relative flex h-11 flex-1 items-center justify-center whitespace-nowrap text-[14px] sm:text-[15px] font-semibold text-ink2 aria-[current=page]:text-tint dark:aria-[current=page]:text-ink">
          {t.label}
        </NavLink>
      ))}
    </div>
  );
  return (
    <>
      <a href="#main" className="btn-primary sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-30">Skip to content</a>
      <header className="site-head sticky top-0 z-20 border-b border-[color:var(--edge)] bg-glass backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1264px] items-center justify-between gap-4 px-4 md:px-8 lg:h-[76px]">
          <Link to="/" className="flex min-h-11 min-w-28 items-center text-base font-bold sm:text-xl"><Logo /></Link>
          <nav aria-label="Sections" className="hidden flex-1 lg:block">{list}</nav>
          <div className="flex items-center justify-end gap-2 lg:min-w-[190px]">
            {/* Customers already have Account in the tabs. */}
            {(!user || garages.length > 0) && <Link to={user ? '/account' : '/sign-in'} className="btn-quiet h-10 px-4 text-sm">{user ? 'Account' : 'Sign in'}</Link>}
          </div>
        </div>
      </header>
      <nav aria-label="Sections" className="site-tabs fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 rounded-full bg-glass p-1 shadow-lift backdrop-blur lg:hidden">{list}</nav>
    </>
  );
}

function DemoBar() {
  const { garages, signOut } = useSession();
  const navigate = useNavigate();
  const other: DemoRole = garages.length ? 'customer' : 'owner';
  const { busy, error, start } = useDemo(() => {});
  // The page changes once the session has switched.
  const go = () => start(other, () => navigate(DEMO_HOME[other]));
  return (
    <div className="mx-auto flex max-w-[1264px] flex-wrap items-center justify-between gap-x-4 px-4 pt-3 md:px-8">
      <p className="text-sm text-ink2">Demo account, shared with other visitors. Changes reset once a day.</p>
      <div className="-ml-4 flex flex-wrap sm:-mr-4 sm:ml-0">
        <button type="button" className="btn-text text-sm" disabled={busy} onClick={go}>{other === 'owner' ? 'Switch to garage owner' : 'Switch to customer'}</button>
        <button type="button" className="btn-text text-sm !text-ink" onClick={() => void signOut().then(() => navigate('/'))}>Leave the demo</button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function Private({ note, children }: { note: string; children: ReactNode }) {
  const { user } = useSession();
  return user ? children : <Page title="Sign in" narrow><SignInPrompt note={note} /></Page>;
}

function WakingNote() {
  const waking = useWaking();
  return <div role="status" className="waking" data-on={waking || undefined}>{waking && 'Waking up the server. This can take a minute.'}</div>;
}

function App() {
  const { ready, offline, refresh, user } = useSession();
  const shown = useShownLocation();
  const { pathname } = shown;
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // The two showroom pages are full screen and carry their own header.
  const showroom = pathname === '/' || pathname === '/services';
  return (
    <>
      {!showroom && <Nav />}
      {!showroom && user?.demo && <DemoBar />}
      {!showroom && offline && <div className="mx-auto max-w-[1264px] px-4 pt-4 md:px-8"><ErrorNote retry={() => void refresh()}>{offline}</ErrorNote></div>}
      {pathname === '/' ? (
        <Home />
      ) : pathname === '/services' ? (
        <Parts />
      ) : !ready ? (
        <Page title="AutoFlow"><Loading /></Page>
      ) : (
        <Routes key={pathname} location={shown}>
          <Route path="/garages" element={<Garages />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/bookings" element={<Private note="Your bookings are kept with your account."><Bookings /></Private>} />
          <Route path="/desk" element={<Private note="The garage desk is for garage owners and managers."><Desk /></Private>} />
          <Route path="/account" element={<Private note="Manage your details and vehicles."><Account /></Private>} />
          <Route path="/garage/new" element={<Private note="Create an account first. Then add your garage, and it goes live once it’s approved."><GarageSetup /></Private>} />
          <Route path="/garage/:garageId" element={<Private note="Only the garage owner can change these details."><GarageSetup /></Private>} />
          <Route path="/admin" element={<Private note="For site admins."><Admin /></Private>} />
          <Route path="*" element={<Page title="Page not found" narrow><Empty title="Nothing here" note="The address may be mistyped."><Link className="btn-primary" to="/garages">See garages</Link></Empty></Page>} />
        </Routes>
      )}
      {/* The home page says it next to its garage list instead. */}
      {pathname !== '/' && <WakingNote />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
