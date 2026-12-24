import { Play, Plus } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { Dashboard, Routine } from '../../../shared/types.ts';
import { useAction, useApi } from '../lib/api.ts';
import { plural } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { Badge, ErrorText, LinkButton, Load, Sheet } from '../ui/kit.tsx';
import { beginEmptyWorkout, beginWorkout } from '../ui/shared.tsx';

function Body() {
  const nav = useNavigate();
  const live = useLive();
  const q = useApi<Routine[]>('/routines');
  const dash = useApi<Dashboard>('/dashboard');
  const { busy, error, run } = useAction();
  const go = (fn: () => Promise<void>) => run(async () => { await fn(); nav('/workout'); });
  if (live.session) return <div className="stack"><p>“{live.session.name}” is still in progress.</p><LinkButton variant="primary" size="lg" block to="/workout" icon={Play}>Resume workout</LinkButton></div>;
  const phase = dash.data?.program?.phase ?? 1;
  return (
    <div className="stack" aria-busy={busy}>
      <ErrorText>{error}</ErrorText>
      <button type="button" className="row boxed" disabled={busy} onClick={() => go(beginEmptyWorkout)}><span className="dot-icon"><Plus aria-hidden /></span><span className="row-main"><b>Empty workout</b><small>Pick exercises as you go</small></span></button>
      <Load q={q}>{(all) => {
        const now = all.filter((r) => r.source !== 'program' || r.phase === phase);
        const rest = all.filter((r) => !now.includes(r));
        const row = (r: Routine) => <button type="button" className="row" key={r.id} disabled={busy} onClick={() => go(() => beginWorkout(r.id))}><span className="dot-icon w"><Play aria-hidden /></span><span className="row-main"><b>{r.name}{r.source === 'sample' && <Badge tone="sample">Sample</Badge>}</b><small>{plural(r.exercises.length, 'exercise')}</small></span></button>;
        return <><div className="list">{now.map(row)}</div>{rest.length > 0 && <details className="plain"><summary>Other program phases</summary><div className="list">{rest.map(row)}</div></details>}</>;
      }}</Load>
    </div>
  );
}
export const QuickStart = (p: { open: boolean; onClose: () => void }) => <Sheet {...p} title="Start a workout"><Body /></Sheet>;
