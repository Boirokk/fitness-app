type E = [cx: number, cy: number, rx: number, ry: number, rot?: number];
const pair = (e: E): E[] => [e, [100 - e[0], e[1], e[2], e[3], -(e[4] ?? 0)]];
const FRONT: Record<string, E[]> = {
  Chest: pair([41, 47, 8.5, 6]), Shoulders: pair([27, 41, 6, 6.5]), Biceps: pair([22, 57, 4.2, 9, 8]), Forearms: pair([17, 78, 3.8, 10, 8]),
  Abs: [[50, 68, 6.5, 14]], Obliques: pair([38, 69, 4, 11]), Quadriceps: pair([39, 113, 7.5, 19, 3]), Adductors: pair([46.5, 103, 2.8, 10, 4]),
  'Hip flexors': pair([42, 89, 5, 4.5, 30]), Calves: pair([38, 155, 4.5, 13]),
};
const BACK: Record<string, E[]> = {
  Traps: [[50, 38, 11, 7]], 'Upper back': pair([42, 50, 6.5, 6]), Lats: pair([39, 63, 5.5, 10, -8]), 'Lower back': [[50, 77, 7, 7]],
  Shoulders: pair([27, 41, 6, 6.5]), Triceps: pair([22, 57, 4.2, 9, 8]), Forearms: pair([17, 78, 3.8, 10, 8]), Glutes: pair([41, 93, 8, 7.5]),
  Hamstrings: pair([39, 119, 7, 17, 3]), Calves: pair([38, 153, 5.5, 13]),
};

function Side({ map, primary, secondary, label }: { map: Record<string, E[]>; primary: string[]; secondary: string[]; label: string }) {
  return (
    <figure>
      <svg viewBox="4 0 92 184" aria-hidden="true">
        <g className="mm-body">
          <circle cx="50" cy="14" r="10" /><rect x="45.5" y="22" width="9" height="10" rx="3" />
          <path d="M34 32Q50 28 66 32Q79 33 79 44L87 84Q87 94 82 94Q78 93 78 86L70 56Q68 74 66 84Q72 106 68 130Q70 152 64 172Q68 180 62 180H56Q53 178 55 170Q51 150 53 132L50 104L47 132Q49 150 45 170Q47 178 44 180H38Q32 180 36 172Q30 152 32 130Q28 106 34 84Q32 74 30 56L22 86Q22 93 18 94Q13 94 13 84L21 44Q21 33 34 32Z" />
        </g>
        {Object.entries(map).map(([m, es]) => es.map((e, i) => (
          <ellipse key={m + i} cx={e[0]} cy={e[1]} rx={e[2]} ry={e[3]} transform={`rotate(${e[4] ?? 0} ${e[0]} ${e[1]})`}
            className={primary.includes(m) ? 'mm-1' : secondary.includes(m) ? 'mm-2' : 'mm-0'} />
        )))}
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  );
}
export const MuscleMap = (p: { primary: string[]; secondary: string[] }) => (
  <div className="muscle-map"><Side map={FRONT} label="Front" {...p} /><Side map={BACK} label="Back" {...p} /></div>
);
