import { useEffect, useRef, useState } from 'react';
import { POSES, type Limb, type Pos, type Pose } from './poses.ts';

const L = { torso: 40, head: 14, arm: [19, 18], leg: [28, 28], foot: 9 } as const;
type P = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const go = ([x, y]: P, a: number, len: number): P => [x + Math.cos(rad(a)) * len, y + Math.sin(rad(a)) * len];

function solve(root: P, limb: Limb, [u, l]: readonly [number, number]): [P, P, number] {
  if (limb.length === 2) {
    const mid = go(root, limb[0], u);
    return [mid, go(mid, limb[1], l), limb[1]];
  }
  const [x, y, bend] = limb;
  const dx = x - root[0], dy = y - root[1];
  const d = Math.max(4, Math.min(Math.hypot(dx, dy), u + l - 0.01));
  const dir = deg(Math.atan2(dy, dx));
  const inner = deg(Math.acos(Math.max(-1, Math.min(1, (u * u + d * d - l * l) / (2 * u * d)))));
  if (bend === 0) return [[root[0] + dx / 2, root[1] + dy / 2], [x, y], dir];
  const mid = go(root, dir + Math.sign(bend) * inner, u);
  const end = go(root, dir, d);
  return [mid, end, deg(Math.atan2(end[1] - mid[1], end[0] - mid[0]))];
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixLimb = (a: Limb, b: Limb, k: number): Limb => (a.length === b.length ? a.map((v, i) => (a.length === 3 && i === 2 ? (k < 0.5 ? v : b[2]!) : mix(v, b[i]!, k))) : k < 0.5 ? a : b) as Limb;

function between(a: Pos, b: Pos, k: number): Pos {
  return {
    h: [mix(a.h[0], b.h[0], k), mix(a.h[1], b.h[1], k)], t: mix(a.t, b.t, k),
    a: mixLimb(a.a, b.a, k), l: mixLimb(a.l, b.l, k),
    a2: a.a2 || b.a2 ? mixLimb(a.a2 ?? a.a, b.a2 ?? b.a, k) : undefined,
    l2: a.l2 || b.l2 ? mixLimb(a.l2 ?? a.l, b.l2 ?? b.l, k) : undefined,
    c: mix(a.c ?? 0, b.c ?? 0, k), s: mix(a.s ?? 0, b.s ?? 0, k), n: mix(a.n ?? a.t, b.n ?? b.t, k),
  };
}

const mirror = (l: Limb, cx: number): Limb => (l.length === 2 ? [180 - l[0], 180 - l[1]] : [2 * cx - l[0], l[1], -l[2]]);
const G = 150;
const pt = ([x, y]: P) => `${x.toFixed(1)} ${(G - y).toFixed(1)}`;
const path = (...ps: P[]) => `M${ps.map(pt).join('L')}`;

function Body({ pose, pos, equip }: { pose: Pose; pos: Pos; equip: string }) {
  const front = !!pose.front;
  const hip = pos.h;
  const sho = go(hip, pos.t, L.torso + (pos.s ?? 0));
  const neck = go(hip, pos.t, L.torso);
  const head = go(neck, pos.n ?? pos.t, L.head);
  const off = (p: P, dx: number): P => [p[0] + dx, p[1]];
  const sR = front ? off(sho, 9) : sho, sL = front ? off(sho, -9) : sho;
  const hR = front ? off(hip, 5) : hip, hL = front ? off(hip, -5) : hip;
  const armL = pos.a2 ?? (front ? mirror(pos.a, hip[0]) : undefined);
  const legL = pos.l2 ?? (front ? mirror(pos.l, hip[0]) : undefined);
  const a1 = solve(sR, pos.a, L.arm), l1 = solve(hR, pos.l, L.leg);
  const a2 = armL && solve(sL, armL, L.arm), l2 = legL && solve(hL, legL, L.leg);
  const foot = ([, ank, ang]: [P, P, number], side: number): P => {
    if (front) return go(ank, side > 0 ? -12 : 192, 6);
    const planted = ank[1] < 40 && Math.sin(rad(ang)) < -0.55 && Math.cos(rad(ang)) > -0.75;
    return go(ank, planted ? (ank[1] > 9 && ank[1] < 13 ? -55 : 0) : ang + 80, L.foot);
  };
  // The torso bows by c at right angles to its line.
  const mid: P = [(hip[0] + sho[0]) / 2, (hip[1] + sho[1]) / 2];
  const ctl = go(mid, pos.t + 90, (pos.c ?? 0) * 2);
  const far = front ? 'var(--fig)' : 'var(--fig-far)';

  const loads: P[] = [];
  const at = pose.load ?? 'hand';
  if (at === 'hip') loads.push([hip[0], hip[1] + 6]);
  else if (at === 'sho') loads.push(go(sho, pos.t + 110, 7));
  else if (at === 'ank') loads.push(go(l1[1], l1[2] + 90, 5));
  else if (at === 'hand') { loads.push(a1[1]); if (a2 && !pose.props?.some((p) => p.k === 'box' && p.x > 118)) loads.push(a2[1]); }

  const ties: [P, P][] = [];
  if (equip === 'band' || equip === 'cable') {
    const src = pose.from;
    if (src === 'none') loads.push(a1[1]);
    else if (src === 'hands' && a2) ties.push([a1[1], a2[1]]);
    else if (src === 'knees' && l2) ties.push([l1[0], l2[0]]);
    else if (src === 'ankle2' && l2) ties.push([[136, 8], l2[1]]);
    else if (Array.isArray(src) && !(equip === 'band' && src[0] === 158)) ties.push([src, a1[1]]);
    else if (equip === 'cable') ties.push([[hip[0] + 34, 4], a1[1]]);
    else ties.push([[l1[1][0] + 3, Math.max(2, l1[1][1] - 1)], a1[1]]);
  }

  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {!front && ties.map(([a, b], i) => <path key={i} d={path(a, b)} stroke="var(--accent)" strokeWidth={equip === 'band' ? 3 : 1.8} />)}
      {l2 && <path d={path(hL, l2[0], l2[1], foot(l2, -1))} stroke={far} strokeWidth="7" />}
      {a2 && <path d={path(sL, a2[0], a2[1])} stroke={far} strokeWidth="6" />}
      {front && <path d={`${path(sL, sR)}M${pt(hL)}L${pt(hR)}`} stroke="var(--fig)" strokeWidth="8" />}
      <path d={`M${pt(hip)}Q${pt(ctl)} ${pt(sho)}`} stroke="var(--fig)" strokeWidth={front ? 15 : 10} />
      <path d={path(hR, l1[0], l1[1], foot(l1, 1))} stroke="var(--fig)" strokeWidth="7" />
      <circle cx={head[0]} cy={G - head[1]} r="8.5" fill="var(--fig)" />
      {at === 'foot' && <path d={path(go(l1[1], 125, 16), go(l1[1], -55, 16))} stroke="var(--accent)" strokeWidth="5" transform="translate(5 -4)" />}
      {equip === 'bb' && loads.slice(0, 1).map((p, i) => <g key={i}><circle cx={p[0]} cy={G - p[1]} r="13" fill="var(--accent)" opacity=".28" /><circle cx={p[0]} cy={G - p[1]} r="13" stroke="var(--accent)" strokeWidth="3" /></g>)}
      <path d={path(sR, a1[0], a1[1])} stroke="var(--fig)" strokeWidth="6" />
      {(equip === 'db' || equip === 'machine') && at !== 'foot' && loads.map((p, i) => <circle key={i} cx={p[0]} cy={G - p[1]} r="5.5" fill="var(--fig-bg)" stroke="var(--accent)" strokeWidth="4" />)}
      {front && ties.map(([a, b], i) => <path key={i} d={path(a, b)} stroke="var(--accent)" strokeWidth={equip === 'band' ? 3 : 1.8} />)}
      {equip === 'bb' && loads.slice(0, 1).map((p, i) => <circle key={i} cx={p[0]} cy={G - p[1]} r="3" fill="var(--accent)" />)}
    </g>
  );
}

export function Figure({ pose: key, k = 1, className }: { pose: string | null; k?: number; className?: string }) {
  const [name, equip = ''] = (key ?? '').split(':');
  const pose = POSES[name!];
  if (!pose) return null;
  return (
    <svg viewBox="16 0 168 160" className={className} aria-hidden="true">
      <path d="M22 153H178" stroke="var(--fig-line)" strokeWidth="2.5" strokeLinecap="round" />
      {pose.props?.map((p, i) => p.k === 'box'
        ? <rect key={i} x={p.x} y={G - p.h + 1} width={p.w} height={p.h + 1} rx="4" fill="var(--fig-prop)" />
        : <path key={i} d={`M${p.p[0]} ${G - p.p[1]}L${p.p[2]} ${G - p.p[3]}`} stroke="var(--fig-prop)" strokeWidth={p.w} strokeLinecap="round" />)}
      <Body pose={pose} pos={between(pose.a, pose.b, k)} equip={equip} />
    </svg>
  );
}

const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;

/** Loops start, finish and back, with a short pause at each end. */
export function AnimatedFigure({ pose, playing, className }: { pose: string | null; playing: boolean; className?: string }) {
  const [k, setK] = useState(1);
  const t0 = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    t0.current = performance.now();
    const tick = (now: number) => {
      const c = ((now - t0.current) % 3600) / 3600;
      setK(c < 0.12 ? 0 : c < 0.42 ? ease((c - 0.12) / 0.3) : c < 0.58 ? 1 : c < 0.92 ? 1 - ease((c - 0.58) / 0.34) : 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, pose]);
  return <Figure pose={pose} k={playing ? k : 1} className={className} />;
}

export const isHold = (key: string | null) => !!POSES[(key ?? '').split(':')[0]!]?.hold;
