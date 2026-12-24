import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { ArrowLeft, Check, LoaderCircle, Minus, Plus, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { Link, useNavigate, type LinkProps } from 'react-router';
import type { ApiError } from '../lib/api.ts';
import { useToasts } from '../lib/toast.ts';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'soft' | 'ghost' | 'danger' | 'inverse';
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; icon?: LucideIcon; busy?: boolean; size?: 'sm' | 'lg'; block?: boolean }
export function Button({ variant = 'soft', icon: Icon, busy, size, block, className, children, disabled, type = 'button', ...p }: BtnProps) {
  return (
    <button type={type} className={cx('btn', variant, size, block && 'block', className)} disabled={disabled || busy} aria-busy={busy || undefined} {...p}>
      {busy ? <LoaderCircle className="spin" /> : Icon && <Icon aria-hidden />}{children && <span>{children}</span>}
    </button>
  );
}
export function LinkButton({ variant = 'soft', icon: Icon, size, block, className, children, ...p }: LinkProps & { variant?: Variant; icon?: LucideIcon; size?: 'sm' | 'lg'; block?: boolean }) {
  return <Link className={cx('btn', variant, size, block && 'block', className)} {...p}>{Icon && <Icon aria-hidden />}<span>{children as ReactNode}</span></Link>;
}
export function IconButton({ icon: Icon, label, className, ...p }: { icon: LucideIcon; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cx('icon-btn', className)} aria-label={label} title={label} {...p}><Icon aria-hidden /></button>;
}

/** Goes back inside the app, or to a sensible page when this one was opened directly from a link. */
export function useBack(fallback: string) {
  const nav = useNavigate();
  return () => { if (window.history.state?.idx > 0) void nav(-1); else void nav(fallback, { replace: true }); };
}

export function Page({ title, sub, back, actions, children, wide }: { title: ReactNode; sub?: ReactNode; back?: string; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  const goBack = useBack(back ?? '/');
  return (
    <div className={cx('page', wide && 'wide')}>
      <header className="page-head">
        {back && <IconButton icon={ArrowLeft} label="Back" className="back" onClick={goBack} />}
        <div className="page-title"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, action, children, className, as: Tag = 'section' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; as?: 'section' | 'div' }) {
  return (
    <Tag className={cx('card', className)}>
      {(title || action) && <div className="card-head">{title && <h2>{title}</h2>}{action}</div>}
      {children}
    </Tag>
  );
}

export function Empty({ icon: Icon, title, children }: { icon?: LucideIcon; title: string; children?: ReactNode }) {
  return <div className="empty">{Icon && <Icon aria-hidden />}<strong>{title}</strong>{children && <div>{children}</div>}</div>;
}
export const Notice = ({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'error' | 'info' }) =>
  <div className={cx('notice', tone)} role={tone === 'error' ? 'alert' : undefined}><TriangleAlert aria-hidden /><div>{children}</div></div>;
export const ErrorText = ({ children }: { children: string }) => (children ? <Notice tone="error">{children}</Notice> : null);

/** Shows a placeholder while loading, and a plain message with a retry when loading failed. */
export function Load<T>({ q, children }: { q: { data: T | undefined; error: ApiError | undefined; reload: () => void }; children: (d: T) => ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 250); return () => clearTimeout(t); }, []);
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <Empty icon={TriangleAlert} title={q.error.status === 404 ? 'Not found' : "This didn't load"}><p>{q.error.message}</p><Button onClick={q.reload}>Try again</Button></Empty>;
  return slow ? <div className="skeleton" role="status" aria-label="Loading"><i /><i /><i /></div> : null;
}

export function Sheet({ open, onClose, title, children, footer, size }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'lg' }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className={cx('sheet', size)} aria-labelledby={id} onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-in">
        <header><h2 id={id}>{title}</h2><IconButton icon={X} label="Close" onClick={onClose} /></header>
        <div className="sheet-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}

export function Confirm({ open, onClose, title, children, confirm, onConfirm, busy, error }: { open: boolean; onClose: () => void; title: string; children: ReactNode; confirm: string; onConfirm: () => void; busy?: boolean; error?: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={title} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" onClick={onConfirm} busy={busy}>{confirm}</Button></>}>
      <div className="stack">{children}<ErrorText>{error ?? ''}</ErrorText></div>
    </Sheet>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return <label className={cx('field', className)}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input className="input" {...p} />;

/** A number box that lets you clear and type freely, and only reports valid values. */
export function NumberInput({ value, onChange, min = 0, max = 9999, decimals = 0, className = 'input', ...p }: {
  value: number | null; onChange: (v: number | null) => void; min?: number; max?: number; decimals?: number;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max'>) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const focus = useRef(false);
  useEffect(() => { if (!focus.current) setText(value == null ? '' : String(value)); }, [value]);
  return (
    <input {...p} className={className} type="text" inputMode={decimals ? 'decimal' : 'numeric'} autoComplete="off" value={text}
      onFocus={(e) => { focus.current = true; e.target.select(); }}
      onBlur={() => { focus.current = false; setText(value == null ? '' : String(value)); }}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.').replace(decimals ? /[^\d.]/g : /\D/g, '');
        setText(t);
        if (t === '') return onChange(null);
        const n = Number(t);
        if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, Number(n.toFixed(decimals)))));
      }} />
  );
}

export function Stepper({ label, value, onChange, step = 1, min = 0, max = 9999, decimals = 0, unit, empty = '0' }: {
  label: string; value: number | null; onChange: (v: number | null) => void; step?: number; min?: number; max?: number; decimals?: number; unit?: string; empty?: string;
}) {
  const bump = (d: number) => onChange(Math.min(max, Math.max(min, Number(((value ?? 0) + d * step).toFixed(decimals)))));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span className="stepper-label">{label}{unit && ` (${unit})`}</span>
      <div>
        <button type="button" aria-label={`Less ${label.toLowerCase()}`} onClick={() => bump(-1)}><Minus aria-hidden /></button>
        <NumberInput className="" aria-label={label} value={value} onChange={onChange} min={min} max={max} decimals={decimals} placeholder={empty} />
        <button type="button" aria-label={`More ${label.toLowerCase()}`} onClick={() => bump(1)}><Plus aria-hidden /></button>
      </div>
    </div>
  );
}

export function Segmented<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="toggle"><span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} /><i aria-hidden /></label>
  );
}
export function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><i aria-hidden><Check /></i><span>{children}</span></label>;
}
export const Badge = ({ children, tone }: { children: ReactNode; tone?: 'accent' | 'cardio' | 'warn' | 'bad' | 'sample' }) => <span className={cx('badge', tone)}>{children}</span>;

const EFFORT = ['', 'Very easy', 'Easy', 'Easy', 'Moderate', 'Moderate', 'Hard', 'Hard', 'Very hard', 'Very hard', 'All out'];
export const effortText = (n: number) => `${n}/10 · ${EFFORT[n]}`;
export function Effort({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="field"><span id="effort-l">Perceived effort <em>{value ? effortText(value) : 'optional'}</em></span>
      <div className="effort" role="group" aria-labelledby="effort-l">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button type="button" key={n} aria-label={`${n}, ${EFFORT[n]}`} aria-pressed={value === n} className={cx(value != null && n <= value && 'on')} onClick={() => onChange(value === n ? null : n)}>{n}</button>)}
      </div></div>
  );
}

export function Toasts() {
  return <div className="toasts" role="status" aria-live="polite">{useToasts().map((t) => <div key={t.id} className={cx('toast', t.kind)}>{t.kind === 'ok' ? <Check aria-hidden /> : <TriangleAlert aria-hidden />}{t.text}</div>)}</div>;
}
