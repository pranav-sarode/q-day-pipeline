import type { ReactNode } from 'react';

export const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export const qberTone = (q: number, limit = 0.11) => (q < 0.05 ? 'text-pass' : q <= limit ? 'text-amber' : 'text-break');
export const qberStroke = (q: number | null, limit = 0.11) => (q === null ? '#7C84A8' : q < 0.05 ? '#5EE3A1' : q <= limit ? '#F5C26B' : '#FF6B6B');

export function SimBadge() {
  return (
    <span title="Every number here comes from a seeded simulation in your browser, not from hardware." className="hud inline-flex items-center gap-1.5 rounded-full border border-cyan/40 bg-cyan/10 px-2.5 py-1 text-cyan">
      <span className="size-1.5 rounded-full bg-cyan" aria-hidden="true" />
      Simulation
    </span>
  );
}

export function Panel({ id, kicker, title, tone = 'text-cyan', children, aside }: { id?: string; kicker: string; title: ReactNode; tone?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section id={id} className="relative scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-gradient-to-b from-surface/95 to-surface/70 p-5 shadow-[0_30px_80px_-50px_rgb(139_124_255/0.55)] transition-shadow duration-500 hover:shadow-[0_40px_100px_-50px_rgb(139_124_255/0.75)] sm:p-7">
      <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-quantum/70 to-transparent" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-24 -top-24 h-56 w-56 rounded-full bg-quantum/10 blur-3xl" aria-hidden="true" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`hud ${tone}`}>{kicker}</p>
          <h2 className="mt-2 font-display text-3xl leading-tight tracking-tight sm:text-4xl">{title}</h2>
        </div>
        <div className="flex items-center gap-2">
          {aside}
          <SimBadge />
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function Slider({ label, value, min, max, step, onChange, show }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show?: (v: number) => string }) {
  return (
    <label className="block min-w-0">
      <span className="flex items-baseline justify-between gap-2 text-xs text-text-2">
        <span>{label}</span>
        <span className="font-mono text-text">{show ? show(value) : value}</span>
      </span>
      <input className="mt-1.5 w-full" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Select<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="block min-w-0 text-xs text-text-2">
      {label}
      <select
        className="mt-1.5 block w-full rounded-lg border border-line bg-ink px-2.5 py-2 text-sm text-text"
        value={String(value)}
        onChange={(e) => {
          const hit = options.find((o) => String(o.value) === e.target.value);
          if (hit) onChange(hit.value);
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block min-w-0 text-xs text-text-2">
      {label}
      <input
        className="mt-1.5 block w-full rounded-lg border border-line bg-ink px-2.5 py-2 font-mono text-sm text-text"
        type="number"
        value={value}
        onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
      />
    </label>
  );
}

export function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="hud rounded-full border border-line px-3 py-2 text-text-3 transition-colors hover:text-text aria-pressed:border-cyan/70 aria-pressed:bg-cyan/10 aria-pressed:text-cyan">
      {children}
    </button>
  );
}

export function Btn({ onClick, children, tone = 'cyan', disabled }: { onClick: () => void; children: ReactNode; tone?: 'cyan' | 'red' | 'violet' | 'plain'; disabled?: boolean }) {
  const t =
    tone === 'red' ? 'border-break/60 bg-break/10 text-break hover:bg-break/20' : tone === 'violet' ? 'border-quantum/60 bg-quantum/10 text-quantum hover:bg-quantum/20' : tone === 'plain' ? 'border-line text-text-2 hover:text-text' : 'border-cyan/60 bg-cyan/10 text-cyan hover:bg-cyan/20';
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`hud rounded-full border px-3.5 py-2 transition-colors disabled:opacity-40 ${t}`}>
      {children}
    </button>
  );
}

export function Stats({ items }: { items: [string, ReactNode, string?][] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-4">
      {items.map(([k, v, tone]) => (
        <div key={k} className="bg-ink/90 px-3 py-2.5">
          <dt className="text-[11px] text-text-3">{k}</dt>
          <dd className={`mt-0.5 font-mono text-sm ${tone ?? 'text-text'}`}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Verdict({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <p role="status" className={`mt-4 rounded-xl border px-4 py-3 text-sm ${ok ? 'border-pass/40 bg-pass/10 text-pass' : 'border-break/50 bg-break/10 text-break'}`}>
      {children}
    </p>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-sm leading-relaxed text-text-2">{children}</p>;
}

export function download(name: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function Assumptions({ items }: { items: string[] }) {
  return (
    <details className="mt-4 rounded-xl border border-line bg-ink/60 px-4 py-3 text-sm text-text-2">
      <summary className="cursor-pointer hud text-text-3">Assumptions and model</summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {items.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </details>
  );
}

export function Questions({ items }: { items: [string, string][] }) {
  return (
    <details className="mt-3 rounded-xl border border-line bg-ink/60 px-4 py-3 text-sm text-text-2">
      <summary className="cursor-pointer hud text-text-3">Observation questions</summary>
      <ol className="mt-2 list-decimal space-y-2 pl-5">
        {items.map(([q, a]) => (
          <li key={q}>
            <span className="text-text">{q}</span>
            <span className="mt-0.5 block text-text-3">{a}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Polarisation as an arrow: H, V, D, A (and anything else as its angle). */
export function polSymbol(deg: number) {
  const d = ((Math.round(deg) % 180) + 180) % 180;
  return d === 0 ? '↔' : d === 90 ? '↕' : d === 45 ? '⤢' : d === 135 ? '⤡' : `${d}°`;
}