import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { DragEvent, FormEvent, KeyboardEvent } from 'react';
import { boardReducer, loadBoard, pointsIn, sampleBoard, saveBoard, uid } from './board';
import { COLUMNS, POINTS, PRIORITIES, TYPES } from './types';
import type { Card, ColumnId, IssueType } from './types';

type Filter = { text: string; type: IssueType | 'all'; assignee: string };
type Undo = { card: Card; index: number } | null;

const TYPE_ICON: Record<IssueType, string> = { story: '◆', bug: '✖', task: '■' };

export default function App() {
  const [board, dispatch] = useReducer(boardReducer, undefined, loadBoard);
  const [filter, setFilter] = useState<Filter>({ text: '', type: 'all', assignee: 'all' });
  const [editing, setEditing] = useState<Card | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<ColumnId | null>(null);
  const [undo, setUndo] = useState<Undo>(null);
  const undoTimer = useRef<number | undefined>(undefined);

  useEffect(() => saveBoard(board), [board]);

  const assignees = useMemo(
    () => [...new Set(board.cards.map(c => c.assignee).filter(Boolean))].sort(),
    [board.cards],
  );

  const visible = useMemo(() => {
    const q = filter.text.trim().toLowerCase();
    return board.cards.filter(
      c =>
        (filter.type === 'all' || c.type === filter.type) &&
        (filter.assignee === 'all' || c.assignee === filter.assignee) &&
        (!q || c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)),
    );
  }, [board.cards, filter]);

  const total = pointsIn(board.cards);
  const done = pointsIn(board.cards, 'done');
  const pct = total ? Math.round((done / total) * 100) : 0;
  const filtered = visible.length !== board.cards.length;

  function remove(card: Card) {
    const index = board.cards.findIndex(c => c.id === card.id);
    dispatch({ type: 'delete', id: card.id });
    setEditing(null);
    setUndo({ card, index });
    window.clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setUndo(null), 6000);
  }

  function move(id: string, column: ColumnId, beforeId?: string) {
    dispatch({ type: 'move', id, column, beforeId });
  }

  function shift(card: Card, dir: -1 | 1) {
    const i = COLUMNS.findIndex(c => c.id === card.column) + dir;
    if (i >= 0 && i < COLUMNS.length) move(card.id, COLUMNS[i].id);
  }

  const onDrop = (column: ColumnId, beforeId?: string) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const id = e.dataTransfer.getData('text/plain') || dragId;
    if (id) move(id, column, beforeId);
    setDragId(null);
    setOverCol(null);
  };

  const newCard = (column: ColumnId = 'todo'): Card => ({
    id: uid(), title: '', description: '', type: 'story', priority: 'medium',
    points: 3, assignee: '', column, createdAt: Date.now(),
  });

  return (
    <>
      <header className="topbar">
        <a className="brand" href="../">MG://<small>sprint-board</small></a>
        <nav className="crumbs">
          <a href="../">← back to CV</a>
          <a href="https://github.com/Monette5/Monette5.github.io/tree/main/sprint-board/src" target="_blank" rel="noopener">view source</a>
        </nav>
      </header>

      <main className="wrap">
        <section className="head">
          <div>
            <h1>
              <input
                className="sprint-name"
                aria-label="Sprint name"
                value={board.sprintName}
                onChange={e => dispatch({ type: 'rename', name: e.target.value })}
              />
            </h1>
            <p className="lede">Drag cards between columns, or focus a card and press <kbd>[</kbd> / <kbd>]</kbd> to move it. Everything saves in your browser.</p>
          </div>
          <div className="progress" aria-label={`Sprint progress ${pct}%`}>
            <div className="progress-top"><b>{done}</b><span>/ {total} pts done</span><em>{pct}%</em></div>
            <div className="meter"><i style={{ width: pct + '%' }} /></div>
          </div>
        </section>

        <section className="toolbar">
          <input className="input" placeholder="Search cards…" value={filter.text}
            onChange={e => setFilter({ ...filter, text: e.target.value })} aria-label="Search cards" />
          <select className="input" value={filter.type} aria-label="Filter by type"
            onChange={e => setFilter({ ...filter, type: e.target.value as Filter['type'] })}>
            <option value="all">All types</option>
            {TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select className="input" value={filter.assignee} aria-label="Filter by assignee"
            onChange={e => setFilter({ ...filter, assignee: e.target.value })}>
            <option value="all">Everyone</option>
            {assignees.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
          <button className="btn" onClick={() => setEditing(newCard())}>+ new card</button>
          <button className="btn ghost" onClick={() => { if (confirmReset()) dispatch({ type: 'reset', state: sampleBoard() }); }}>reset demo</button>
        </section>
        {filtered && <p className="filtered">Showing {visible.length} of {board.cards.length} cards · <button className="link" onClick={() => setFilter({ text: '', type: 'all', assignee: 'all' })}>clear filters</button></p>}

        <section className="board">
          {COLUMNS.map(col => {
            const cards = visible.filter(c => c.column === col.id);
            const count = board.cards.filter(c => c.column === col.id).length;
            const over = col.wip !== undefined && count > col.wip;
            return (
              <div
                key={col.id}
                className={`col${overCol === col.id ? ' drop' : ''}${over ? ' over' : ''}`}
                onDragOver={e => { e.preventDefault(); setOverCol(col.id); }}
                onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverCol(null); }}
                onDrop={onDrop(col.id)}
              >
                <header className="col-head">
                  <h2>{col.title}</h2>
                  <span className="count" title={col.wip ? `WIP limit ${col.wip}` : undefined}>
                    {count}{col.wip !== undefined && `/${col.wip}`} · {pointsIn(board.cards, col.id)}pt
                  </span>
                </header>
                {over && <p className="wip-warn">Over WIP limit — finish something first</p>}
                <ul className="cards">
                  {cards.map(card => (
                    <CardView
                      key={card.id}
                      card={card}
                      dragging={dragId === card.id}
                      onOpen={() => setEditing(card)}
                      onDragStart={e => { e.dataTransfer.setData('text/plain', card.id); e.dataTransfer.effectAllowed = 'move'; setDragId(card.id); }}
                      onDragEnd={() => { setDragId(null); setOverCol(null); }}
                      onDrop={onDrop(col.id, card.id)}
                      onShift={dir => shift(card, dir)}
                    />
                  ))}
                  {cards.length === 0 && <li className="empty">{filtered ? 'No matches' : 'Drop cards here'}</li>}
                </ul>
                <button className="add" onClick={() => setEditing(newCard(col.id))}>+ add card</button>
              </div>
            );
          })}
        </section>
      </main>

      {editing && (
        <CardModal
          card={editing}
          isNew={!board.cards.some(c => c.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={card => { dispatch({ type: board.cards.some(c => c.id === card.id) ? 'update' : 'add', card }); setEditing(null); }}
          onDelete={remove}
        />
      )}

      {undo && (
        <div className="toast" role="status">
          Deleted “{undo.card.title}”
          <button onClick={() => { dispatch({ type: 'restore', ...undo }); setUndo(null); }}>undo</button>
        </div>
      )}

      <footer className="foot">Built by Monette Gordon with React + TypeScript · state managed with useReducer, persisted to localStorage</footer>
    </>
  );
}

function confirmReset(): boolean {
  try { return window.confirm('Reset the board to the demo data?'); } catch { return true; }
}

interface CardProps {
  card: Card;
  dragging: boolean;
  onOpen: () => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
  onDrop: (e: DragEvent) => void;
  onShift: (dir: -1 | 1) => void;
}

function CardView({ card, dragging, onOpen, onDragStart, onDragEnd, onDrop, onShift }: CardProps) {
  const ci = COLUMNS.findIndex(c => c.id === card.column);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); }
    if (e.key === '[') onShift(-1);
    if (e.key === ']') onShift(1);
  };
  return (
    <li
      className={`card t-${card.type} p-${card.priority}${dragging ? ' dragging' : ''}`}
      draggable
      tabIndex={0}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={e => e.preventDefault()}
      onDrop={onDrop}
      onClick={onOpen}
      onKeyDown={onKey}
      aria-label={`${card.title}, ${card.type}, ${card.points} points, ${card.priority} priority`}
    >
      <div className="card-top">
        <span className="type">{TYPE_ICON[card.type]} {card.type}</span>
        <span className="pts">{card.points}</span>
      </div>
      <p className="title">{card.title || <em>Untitled</em>}</p>
      <div className="card-foot">
        <span className={`prio ${card.priority}`}>{card.priority}</span>
        <span className="who">{card.assignee || '—'}</span>
        <span className="arrows" onClick={e => e.stopPropagation()}>
          <button aria-label="Move left" disabled={ci === 0} onClick={() => onShift(-1)}>‹</button>
          <button aria-label="Move right" disabled={ci === COLUMNS.length - 1} onClick={() => onShift(1)}>›</button>
        </span>
      </div>
    </li>
  );
}

interface ModalProps {
  card: Card;
  isNew: boolean;
  onClose: () => void;
  onSave: (card: Card) => void;
  onDelete: (card: Card) => void;
}

function CardModal({ card, isNew, onClose, onSave, onDelete }: ModalProps) {
  const [draft, setDraft] = useState<Card>(card);
  const [error, setError] = useState('');
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const set = <K extends keyof Card>(k: K, v: Card[K]) => setDraft(d => ({ ...d, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft.title.trim()) { setError('Give the card a title'); first.current?.focus(); return; }
    onSave({ ...draft, title: draft.title.trim(), assignee: draft.assignee.trim().toUpperCase().slice(0, 3) });
  }

  return (
    <div className="modal-bg" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-label={isNew ? 'New card' : 'Edit card'}>
        <h2>{isNew ? 'new card' : 'edit card'}</h2>
        <div className="field">
          <label htmlFor="f-title">Title</label>
          <input id="f-title" ref={first} className="input" value={draft.title} onChange={e => { set('title', e.target.value); setError(''); }} />
          {error && <span className="err">{error}</span>}
        </div>
        <div className="field">
          <label htmlFor="f-desc">Description</label>
          <textarea id="f-desc" className="input" rows={3} value={draft.description} onChange={e => set('description', e.target.value)} />
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="f-type">Type</label>
            <select id="f-type" className="input" value={draft.type} onChange={e => set('type', e.target.value as Card['type'])}>
              {TYPES.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-prio">Priority</label>
            <select id="f-prio" className="input" value={draft.priority} onChange={e => set('priority', e.target.value as Card['priority'])}>
              {PRIORITIES.map(p => <option key={p}>{p}</option>)}
            </select>
          </div>
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="f-pts">Story points</label>
            <select id="f-pts" className="input" value={draft.points} onChange={e => set('points', Number(e.target.value))}>
              {POINTS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-who">Assignee initials</label>
            <input id="f-who" className="input" maxLength={3} value={draft.assignee} onChange={e => set('assignee', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="f-col">Column</label>
            <select id="f-col" className="input" value={draft.column} onChange={e => set('column', e.target.value as ColumnId)}>
              {COLUMNS.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
        </div>
        <div className="modal-actions">
          {!isNew && <button type="button" className="btn danger" onClick={() => onDelete(card)}>delete</button>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn ghost" onClick={onClose}>cancel</button>
          <button type="submit" className="btn">{isNew ? 'add card' : 'save'}</button>
        </div>
      </form>
    </div>
  );
}
