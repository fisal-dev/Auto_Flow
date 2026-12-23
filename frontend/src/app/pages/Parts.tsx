import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { rupees } from '../lib/format';
import { useLoad } from '../lib/hooks';
import { drawsFast } from '../lib/graphics';
import { findPart, PARTS, type PartId } from '../lib/parts';
import { useSession } from '../lib/session';
import type { Garage } from '../lib/types';
import type { Selection } from '../parts/scene';
import '../home/home.css';
import '../parts/parts.css';
import { Logo } from '../ui/logo';

const PAINTS = [['#c2440f', 'Orange'], ['#8d9299', 'Silver'], ['#14315f', 'Blue'], ['#14161a', 'Black']] as const;
const CLOSED: Selection = { part: null, which: null };

/** What car garages actually offer for one part, most widely offered first. */
function offers(garages: Garage[], part: PartId) {
  const found = new Map<string, { name: string; from: number; garages: Set<string> }>();
  for (const garage of garages) {
    if (!garage.vehicleKinds.includes('car')) continue;
    for (const s of garage.services) {
      if (s.category !== part) continue;
      const offer = found.get(s.name) ?? { name: s.name, from: s.pricePaise, garages: new Set<string>() };
      offer.from = Math.min(offer.from, s.pricePaise);
      offer.garages.add(garage.id);
      found.set(s.name, offer);
    }
  }
  return [...found.values()].sort((a, b) => b.garages.size - a.garages.size).slice(0, 4);
}

export default function Parts() {
  const { user } = useSession();
  const { data, error, reload } = useLoad(() => api<{ garages: Garage[] }>('/garages'), 'part-garages');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scene = useRef<{ setPaint: (hex: string) => void; show: (next: Selection) => void; dispose: () => void } | null>(null);
  const [status, setStatus] = useState<'loading' | 'live' | 'failed'>('loading');
  const [selection, setSelection] = useState<Selection>(CLOSED);
  const [service, setService] = useState('');
  const [paint, setPaint] = useState<string>(PAINTS[0][0]);
  const latest = useRef({ selection, paint });
  latest.current = { selection, paint };

  const select = (next: Selection) => {
    setSelection((now) => {
      if (now.part !== next.part) setService('');
      return next;
    });
  };

  useEffect(() => {
    document.title = 'AutoFlow | Book by car part';
    document.documentElement.classList.add('on-home');
    let stopped = false;
    if (!drawsFast()) setStatus('failed');
    else void import('../parts/scene').then(({ createPartsScene }) => {
      if (stopped || !canvasRef.current) return;
      scene.current = createPartsScene(canvasRef.current, latest.current.paint, {
        onReady: () => { setStatus('live'); scene.current?.show(latest.current.selection); },
        onFail: () => setStatus('failed'),
        onSelect: select,
      });
      scene.current.show(latest.current.selection);
    }).catch(() => setStatus('failed'));
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') select(CLOSED); };
    addEventListener('keydown', escape);
    return () => {
      stopped = true;
      removeEventListener('keydown', escape);
      scene.current?.dispose();
      scene.current = null;
      document.documentElement.classList.remove('on-home');
    };
  }, []);

  useEffect(() => { scene.current?.show(selection); }, [selection]);

  const part = findPart(selection.part);
  const list = part && data ? offers(data.garages, part.id) : [];
  const chosen = list.find((o) => o.name === service) ?? list[0];
  const choose = (hex: string) => { setPaint(hex); scene.current?.setPaint(hex); };
  const next = part ? `/garages?part=${part.id}${chosen ? `&service=${encodeURIComponent(chosen.name)}` : ''}` : '/garages';

  return (
    <div className={`home dark parts${status === 'live' ? ' live' : ''}${part ? ' picked' : ''}`}>
      <canvas ref={canvasRef} role="img" aria-label="A concept car. Tap a part or use the buttons to see its services." />
      {status === 'failed' && <img className="car-photo" src="/home/parts.webp" srcSet="/home/parts.webp 1100w, /home/parts-hd.webp 2100w" sizes="(max-width: 812px) 128vw, 1040px" alt="A concept car" width={2100} height={1372} />}
      <header>
        <div className="wrap">
          <Link className="logo" to="/"><Logo /></Link>
          <nav aria-label="Sections">
            <Link className="hbtn" to="/garages">Garages</Link>
            <Link className="hbtn" to={user ? '/account' : '/sign-in'}>{user ? 'Account' : 'Sign in'}</Link>
          </nav>
        </div>
      </header>
      <main>
        <div className="intro wrap">
          <h1>{status === 'failed' ? 'Pick a part to book its service' : 'Tap a part to book its service'}</h1>
          <p role="status">{status === 'loading' ? 'Loading the car.' : status === 'failed' ? 'You’ll see which garages do it and what they charge.' : 'Tap again to close. Drag to turn.'}</p>
        </div>

        {part && (
          <aside className="card-part" aria-label={part.title}>
            <button type="button" className="close-part" aria-label="Close" onClick={() => select(CLOSED)}>×</button>
            <h2>{part.title}</h2>
            {!data && !error && <p>Finding garages.</p>}
            {error && !data && <p>The list isn’t loading. <button type="button" className="link" onClick={() => void reload()}>Try again</button></p>}
            {data && !list.length && <p>No garage lists this yet.</p>}
            {!!list.length && (
              <div className="offers" role="group" aria-label="Services">
                {list.map((o) => (
                  <button key={o.name} type="button" className="offer" aria-pressed={o === chosen} onClick={() => setService(o.name)}>
                    <span>{o.name}</span>
                    <b>{rupees(o.from)}</b>
                    <small>{o.garages.size === 1 ? '1 garage' : `from, at ${o.garages.size} garages`}</small>
                  </button>
                ))}
              </div>
            )}
            {part.id === 'paint' && status === 'live' && (
              <div className="colours" role="group" aria-label="Car colour">
                {PAINTS.map(([hex, name]) => (
                  <button key={hex} type="button" className="sw" aria-label={name} aria-pressed={paint === hex} onClick={() => choose(hex)}><i style={{ background: hex }} /></button>
                ))}
              </div>
            )}
            <Link className="hbtn hot book" to={next}>{chosen ? `Book: ${chosen.name}` : 'See all garages'}</Link>
            {part.id === 'tyres' && <button type="button" className="link more" onClick={() => select({ part: 'brakes', which: selection.which })}>See the brakes</button>}
          </aside>
        )}

        <div className="chips" role="group" aria-label="Car parts">
          {PARTS.map((p) => (
            <button key={p.id} type="button" className="chip" aria-pressed={selection.part === p.id} onClick={() => select(selection.part === p.id ? CLOSED : { part: p.id, which: null })}>{p.chip}</button>
          ))}
        </div>
      </main>
      <p className="credit"><a href="/credits.html">Credits</a></p>
    </div>
  );
}
