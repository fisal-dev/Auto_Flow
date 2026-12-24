import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { garageLook, side } from '../art';
import { drawsFast } from '../lib/graphics';
import { api } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { useWaking } from '../lib/waking';
import { useSession } from '../lib/session';
import type { Garage } from '../lib/types';
import { createTour } from '../home/tour';
import '../home/home.css';
import { Logo } from '../ui/logo';

const PAINTS = [['#c2440f', 'Orange'], ['#8d9299', 'Silver'], ['#14315f', 'Blue'], ['#14161a', 'Black']] as const;
const STEPS = [
  ['Pick a garage', 'See which garages take your car or bike, what they do and what it costs.'],
  ['Book a day and time', 'Add your vehicle once. The garage accepts the booking, and you can see it in My bookings.'],
  ['Pay when the work is done', 'Follow the job from accepted to finished, then pay online or in cash at the garage.'],
] as const;
const JOBS = [['Full service', 'Swift, 10:00', 0], ['Brake pads', 'Activa, 11:30', 1], ['AC repair', 'i20, 2:00', 2]] as const;
const ACTIONS = ['Accept', 'Start work', 'Finish', 'Finished'] as const;

const can3d = () => !matchMedia('(prefers-reduced-motion: reduce)').matches && drawsFast();

function SampleJob({ title, meta, start }: { title: string; meta: string; start: number }) {
  const [step, setStep] = useState(start);
  return (
    <li className={step === 3 ? 'job done' : 'job'}>
      <span>{title}<small>{meta}</small></span>
      <button type="button" className="hbtn" onClick={() => setStep(Math.min(3, step + 1))}>{ACTIONS[step]}</button>
    </li>
  );
}

function Landing() {
  const { user, garages: desks, signOut } = useSession();
  const { data, error } = useLoad(() => api<{ garages: Garage[] }>('/garages'), 'home-garages');
  const tourRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scene = useRef<{ setPaint: (hex: string) => void; dispose: () => void } | null>(null);
  const [live, setLive] = useState(false);
  const [paint, setPaint] = useState<string>(PAINTS[0][0]);
  const chosen = useRef(paint);

  useEffect(() => {
    document.title = 'AutoFlow | Book a car or bike service';
    document.documentElement.classList.add('on-home');
    const tour = createTour(tourRef.current!, stageRef.current!);
    let stopped = false;
    // Words and the still picture show first; the 3D starts once the browser is free.
    const start = () => {
      if (!can3d()) return;
      void import('../home/scene').then(({ createScene }) => {
        if (stopped) return;
        scene.current = createScene(canvasRef.current!, stageRef.current!, tour, chosen.current, () => setLive(true), () => setLive(false));
      }).catch(() => { /* the still pictures stay */ });
    };
    const idle = 'requestIdleCallback' in window;
    const timer = idle ? window.requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 300);
    return () => {
      stopped = true;
      if (idle) window.cancelIdleCallback(timer); else clearTimeout(timer);
      scene.current?.dispose();
      scene.current = null;
      setLive(false);
      tour.stop();
      document.documentElement.classList.remove('on-home');
    };
  }, []);

  const pick = (hex: string) => { chosen.current = hex; setPaint(hex); scene.current?.setPaint(hex); };
  const garages = data?.garages.slice(0, 3);
  const waking = useWaking();

  return (
    <div className={live ? 'home dark live' : 'home dark'}>
      <a href="#main" className="hbtn hot skip">Skip to content</a>
      <header>
        <div className="wrap">
          <Link className="logo" to="/" aria-label="AutoFlow, back to the top" onClick={() => window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}><Logo /></Link>
          <nav aria-label="Sections">
            <Link className="hbtn wide" to="/garages">Garages</Link>
            <Link className="hbtn" to="/services">Services</Link>
            {user?.demo
              ? <button type="button" className="hbtn" aria-label="Leave demo" onClick={() => void signOut()}>Leave<span className="more">&nbsp;demo</span></button>
              : <Link className="hbtn" to={user ? '/account' : '/sign-in'}>{user ? 'Account' : 'Sign in'}</Link>}
          </nav>
        </div>
      </header>
      <main id="main">
        <div className="tour" ref={tourRef}>
          <div className="stage" ref={stageRef}>
            <div className="stills" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <picture key={i}>
                  <source media="(max-aspect-ratio: 9/10)" srcSet={`/home/m${i}.webp`} />
                  <img data-still src={`/home/d${i}.webp`} srcSet={`/home/d${i}.webp 1440w, /home/d${i}-hd.webp 2880w`} sizes="100vw" alt="" decoding="async" fetchPriority={i ? 'low' : 'high'} />
                </picture>
              ))}
            </div>
            <canvas ref={canvasRef} role="img" aria-label="A concept car you can turn by dragging" />
            <div className="panel hero" data-panel>
              <div className="wrap"><div className="copy">
                <h1><span className="line"><span>Car service,</span></span><span className="line"><span>booked in</span></span><span className="line"><span>minutes</span></span></h1>
                <p>Pick a garage, choose a time and follow your car until it’s ready.</p>
                <div className="acts"><Link className="hbtn hot" to="/garages">Find a garage</Link>{user?.demo ? <Link className="hbtn" to={desks.length ? '/desk' : '/bookings'}>Back to the demo</Link> : <Link className="hbtn" to={user ? '/garage/new' : '/sign-in'}>{user ? 'Add your garage' : 'Try the demo'}</Link>}</div>
              </div></div>
              <div className="paints" role="group" aria-label="Car colour">
                <span>Drag to turn</span>
                {PAINTS.map(([hex, name]) => (
                  <button key={hex} type="button" className="sw" aria-label={name} aria-pressed={paint === hex} onClick={() => pick(hex)}><i style={{ background: hex }} /></button>
                ))}
              </div>
            </div>
            {STEPS.map(([title, text], i) => (
              <div key={title} className={i === 1 ? 'panel step' : 'panel step right'} data-panel>
                <div className="wrap"><div className="copy"><h2>{title}</h2><p>{text}</p>{i === 1 && <div className="acts"><Link className="hbtn hot" to="/services">Tap a part to book</Link></div>}</div></div>
              </div>
            ))}
          </div>
        </div>

        <section className="block">
          <div className="wrap">
            <div className="head"><h2>Choose a garage</h2><Link className="hbtn" to="/garages">See all garages</Link></div>
            {garages && garages.length === 0 && <p>No garages yet. Run one? Add it and it appears here once approved.</p>}
            {waking && !data && <p role="status">Waking up the server. This can take a minute.</p>}
            {error && !data && <p role="status">The list isn’t loading right now. Open “See all garages” to try again.</p>}
            <ul>
              {garages?.map((g, i) => (
                <li key={g.id}>
                  <Link className="row" to={`/garages?garage=${g.id}`}>
                    <img src={side(garageLook(g, i).type)} alt="" width={720} height={288} loading="lazy" decoding="async" />
                    <span><b>{g.name}</b><small>{g.vehicleKinds.length === 2 ? 'Cars and bikes' : g.vehicleKinds[0] === 'bike' ? 'Bikes' : 'Cars'}{g.area && `, ${g.area}`}</small></span>
                    <span className="hbtn">Book</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="block">
          <div className="wrap split">
            <div>
              <h2>Your garage’s jobs on one screen</h2>
              <p>Accept bookings, add walk-in customers with a QR code and mark work finished. Try it: move a job along.</p>
              <div className="acts"><Link className="hbtn hot" to="/garage/new">Add your garage</Link>{!user && <Link className="hbtn" to="/sign-in">Try the demo</Link>}</div>
            </div>
            <div className="desk" role="group" aria-label="Today’s jobs"><ul>{JOBS.map(([t, m, s]) => <SampleJob key={t} title={t} meta={m} start={s} />)}</ul></div>
          </div>
        </section>
        <section className="block close">
          <div className="wrap">
            <h2>Book your next service</h2>
            <div className="acts"><Link className="hbtn hot" to="/garages">Find a garage</Link><Link className="hbtn" to="/services">Book by car part</Link></div>
          </div>
          <img src="/home/close.webp" srcSet="/home/close-m.webp 1100w, /home/close.webp 2400w" sizes="(max-width: 1240px) 100vw, 1240px" alt="" width={2400} height={1200} loading="lazy" decoding="async" />
          <footer><a href="https://fisalkhan.pages.dev/" target="_blank" rel="noopener">Designed and built by Fisal Khan</a><a href="/credits.html">Credits</a></footer>
        </section>
      </main>
    </div>
  );
}

export default function Home() {
  const [params] = useSearchParams();
  // Walk-in QR codes printed before the home page existed point here.
  const garage = params.get('garage');
  return garage ? <Navigate to={`/garages?garage=${encodeURIComponent(garage)}`} replace /> : <Landing />;
}
