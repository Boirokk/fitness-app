import { useSyncExternalStore } from 'react';

export interface Toast { id: number; text: string; kind: 'ok' | 'error' }
let list: Toast[] = [];
let n = 0;
const listeners = new Set<() => void>();
const set = (l: Toast[]) => { list = l; listeners.forEach((f) => f()); };

export function toast(text: string, kind: Toast['kind'] = 'ok') {
  const id = ++n;
  set([...list.filter((t) => t.text !== text), { id, text, kind }].slice(-3));
  setTimeout(() => set(list.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
}
export const useToasts = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => list);
