import { useMemo } from 'react';
import { useStore } from '../store';
import { runCheck } from '../humanity';

export function grade(score: number) {
  if (score >= 92) return { label: 'Reads as hand-made', tone: 'good' };
  if (score >= 78) return { label: 'Mostly human', tone: 'ok' };
  if (score >= 60) return { label: 'Some AI tells', tone: 'meh' };
  return { label: 'Looks generated', tone: 'bad' };
}

export function CheckPanel() {
  const design = useStore((s) => s.design);
  const set = useStore((s) => s.set);
  const { score, findings } = useMemo(() => runCheck(design), [design]);
  const g = grade(score);
  const C = 2 * Math.PI * 30;
  return (
    <>
      <div className={'score tone-' + g.tone}>
        <svg width="76" height="76" viewBox="0 0 76 76">
          <circle cx="38" cy="38" r="30" className="ring-bg" />
          <circle cx="38" cy="38" r="30" className="ring" strokeDasharray={C} strokeDashoffset={C * (1 - score / 100)} transform="rotate(-90 38 38)" />
          <text x="38" y="44" textAnchor="middle">{score}</text>
        </svg>
        <div>
          <b>{g.label}</b>
          <p className="dim">Checks for AI-template tells, contrast, rhythm and motion. Results go into the Claude prompt as fixes to make.</p>
        </div>
      </div>
      {!findings.length && <p className="tip">Nothing flagged. Nice.</p>}
      <div className="findings">
        {findings.map((f, i) => (
          <div key={i} className={'finding lv-' + f.level + (f.nodeId ? ' link' : '')} onClick={() => f.nodeId && set({ selectedId: f.nodeId, rightTab: 'design' })}>
            <span className="lv">{f.level}</span>
            <div>
              <b>{f.title}</b>
              <p>{f.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
