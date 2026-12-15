import { useEffect, useRef, useState } from 'react';
import { Atom, BookOpen, Box, Dices, Eye, Fingerprint, Gamepad2, GitBranch, House, Layers, Lightbulb, Link2, Network, Route, Target, Terminal, Thermometer, X } from 'lucide-react';

export const ICONS: Record<string, typeof House> = {
  home: House,
  journey: Route,
  twin: Box,
  trench: Layers,
  console: Terminal,
  'lab-bb84': Atom,
  play: Gamepad2,
  missions: Target,
  'lab-eve': Eye,
  'lab-drift': Thermometer,
  'lab-b92': GitBranch,
  'lab-e91': Link2,
  'lab-qrng': Dices,
  'lab-relay': Network,
  qpuf: Fingerprint,
  method: BookOpen,
};

/** The hero's background: photons streaming along five fibres. Canvas 2D; still when reduced motion is on. */
export function PhotonField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const colours = ['#6CA8FF', '#5EE3A1', '#8B7CFF', '#5EE7F2', '#F5C26B'];
    const lanes = colours.map((col, k) => ({ col, amp: 18 + k * 7, freq: 0.004 + k * 0.0012, phase: k * 1.7, y: 0.18 + k * 0.16, speed: 0.05 + k * 0.012 }));
    const dots = Array.from({ length: 34 }, (_, i) => ({ lane: i % lanes.length, x: Math.random(), size: 1.5 + Math.random() * 2.2 }));
    let w = 0, h = 0, raf = 0, last = performance.now();
    const resize = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const yAt = (l: (typeof lanes)[number], x: number, t: number) => l.y * h + Math.sin(x * l.freq * w + l.phase + t * 0.4) * l.amp;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const l of lanes) {
        ctx.beginPath();
        for (let px = 0; px <= w; px += 8) {
          const y = yAt(l, px / w, t);
          if (px === 0) ctx.moveTo(px, y);
          else ctx.lineTo(px, y);
        }
        ctx.strokeStyle = l.col + '22';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      for (const d of dots) {
        const l = lanes[d.lane];
        if (!still) d.x = (d.x + l.speed * dt) % 1;
        const x = d.x * w;
        const y = yAt(l, d.x, t);
        const g = ctx.createRadialGradient(x, y, 0, x, y, d.size * 5);
        g.addColorStop(0, l.col + 'cc');
        g.addColorStop(1, l.col + '00');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, d.size * 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, d.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-70" aria-hidden="true" />;
}

/** A number that counts up once when it first appears. */
export function CountUp({ to, decimals = 0, suffix = '' }: { to: number; decimals?: number; suffix?: string }) {
  const [v, setV] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const io = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (now: number) => {
        const u = Math.min(1, (now - t0) / 1200);
        setV(to * (1 - Math.pow(1 - u, 3)));
        if (u < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to]);
  return (
    <span ref={ref}>
      {v.toLocaleString('en', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {suffix}
    </span>
  );
}

export type Toast = { id: number; tone: 'red' | 'amber' | 'green'; text: string; href?: string };
export function Toasts({ items, dismiss }: { items: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,360px)] flex-col gap-2" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={`toast-in pointer-events-auto flex items-start gap-3 rounded-xl border p-3 shadow-2xl backdrop-blur-xl ${t.tone === 'red' ? 'border-break/60 bg-[#2a1016]/90' : t.tone === 'amber' ? 'border-amber/60 bg-[#2a2210]/90' : 'border-pass/60 bg-[#0f2a1e]/90'}`}
        >
          <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${t.tone === 'red' ? 'bg-break' : t.tone === 'amber' ? 'bg-amber' : 'bg-pass'}`} />
          <p className="min-w-0 flex-1 text-sm text-text">
            {t.text}
            {t.href && (
              <a href={t.href} className="ml-2 text-quantum underline-offset-2 hover:underline">
                Open →
              </a>
            )}
          </p>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-text-3 hover:text-text">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

const TIPS: Record<string, string[]> = {
  home: ['Start the Journey: break the line on Q-Day, then defend it.', 'Use ← and → on your keyboard to move between pages.', 'Every number is seeded: the same seed gives the same run.'],
  journey: ['Press the button on each step in order.', 'Watch the pipe bar: it turns grey when the crude sets.', 'The log shows each station’s real verdict.'],
  twin: ['Tap H3 below: Eve appears on the 3D span and the span aborts.', 'Hack N1, then try a forgery in the Console.', 'Swap in a fake controller at N4, then verify it on the QPUF page.'],
  trench: ['Clamp a tap on the fibre: photons after it turn red.', 'Forge “heating off” to see the crude set.', 'Drag to orbit, scroll to zoom.'],
  console: ['Switch to Legacy and forge “heating off”: it gets through.', 'Switch back to Hybrid and forge again: rejected.', 'Jump the rig to FAULT and send the sealed “reduce pressure”.'],
  'lab-bb84': ['Press “Step: next photon” and follow the highlighted row.', 'Try “Eve taps every photon”: QBER jumps to about 25%.', 'The biased-QRNG moment hides Eve from the pooled QBER.'],
  play: ['Be Bob: measure 10 photons, then tick the rows to keep before the clock runs.', 'Spot the spy: noise can look like Eve. Can you tell?', 'Be Eve: try the biased QRNG with the per-basis check off.'],
  missions: ['Place trusted nodes: light all 591 km with as few as you can.', 'Bell’s game: press “Use the E91 angles” to reach 2√2.', 'Campaign: clear all seven spans without losing three lives.'],
  'lab-eve': ['Run the study: 100 seeded runs per point.', 'Each bar splits errors into Eve and noise.', 'Export the CSV for your own plots.'],
  'lab-drift': ['The temperatures are real Barmer weather.', 'Hot afternoons twist the polarisation and raise QBER.', 'Add Eve to see her step on top of the daily cycle.'],
  'lab-b92': ['B92 uses two states: one in four photons gives a conclusive click.', 'Compare its abort line (5%) with BB84 (11%).', 'Eve pushes the conclusive rate up and the errors with it.'],
  'lab-e91': ['Clean pairs give S ≈ 2.83.', 'Add Eve: S falls below 2, the classical limit.', 'The thread between photons breaks where Eve taps.'],
  'lab-qrng': ['The default source is the Qiskit CCNOT circuit.', 'Try the sticky detector: the runs test fails.', 'The clock-seeded generator passes every test, yet it is predictable.'],
  'lab-relay': ['Every trusted node holds the key in clear.', 'Hack a node on the Twin page and come back.', 'The hybrid key stops a hacked node from forging.'],
  qpuf: ['Verify N4: the genuine controller is accepted.', 'Swap in a fake controller and verify again: rejected.', 'Then try a command to N4 in the Console.'],
  method: ['Run every reference check (seed 42).', 'Compare our engine with Qiskit Aer, side by side.', 'Sources for every public fact are listed.'],
};

export function TryThis({ page }: { page: string }) {
  const [open, setOpen] = useState(false);
  const tips = TIPS[page] ?? [];
  if (!tips.length) return null;
  return (
    <div className="fixed bottom-4 left-4 z-[55]">
      {open && (
        <div className="toast-in mb-2 w-[min(86vw,320px)] rounded-xl border border-quantum/50 bg-ink/95 p-4 shadow-2xl backdrop-blur-xl">
          <p className="hud text-quantum">Try this here</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-text-2">
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="hud flex items-center gap-2 rounded-full border border-quantum/60 bg-ink/90 px-3.5 py-2 text-quantum shadow-xl backdrop-blur-xl hover:bg-quantum/15"
      >
        <Lightbulb size={14} /> {open ? 'Close tips' : 'Try this'}
      </button>
    </div>
  );
}