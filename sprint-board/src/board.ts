import type { Action, BoardState, Card, ColumnId } from './types';

export const STORAGE_KEY = 'mg.sprint-board.v1';

export const uid = (): string =>
  Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/** Pure reducer — every board change goes through here, which keeps undo and persistence simple. */
export function boardReducer(state: BoardState, action: Action): BoardState {
  switch (action.type) {
    case 'add':
      return { ...state, cards: [...state.cards, action.card] };
    case 'update':
      return { ...state, cards: state.cards.map(c => (c.id === action.card.id ? action.card : c)) };
    case 'delete':
      return { ...state, cards: state.cards.filter(c => c.id !== action.id) };
    case 'restore': {
      const cards = [...state.cards];
      cards.splice(Math.min(action.index, cards.length), 0, action.card);
      return { ...state, cards };
    }
    case 'move': {
      const card = state.cards.find(c => c.id === action.id);
      if (!card || action.id === action.beforeId) return state;
      const rest = state.cards.filter(c => c.id !== action.id);
      const moved: Card = { ...card, column: action.column };
      const at = action.beforeId ? rest.findIndex(c => c.id === action.beforeId) : -1;
      if (at === -1) rest.push(moved);
      else rest.splice(at, 0, moved);
      return { ...state, cards: rest };
    }
    case 'rename':
      return { ...state, sprintName: action.name };
    case 'reset':
      return action.state;
  }
}

export function loadBoard(): BoardState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BoardState;
      if (Array.isArray(parsed.cards)) return parsed;
    }
  } catch {
    /* storage unavailable or corrupt — fall back to sample data */
  }
  return sampleBoard();
}

export function saveBoard(state: BoardState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}

export const pointsIn = (cards: Card[], column?: ColumnId): number =>
  cards.filter(c => !column || c.column === column).reduce((sum, c) => sum + c.points, 0);

export function sampleBoard(): BoardState {
  const now = Date.now();
  const mk = (
    title: string,
    column: ColumnId,
    type: Card['type'],
    priority: Card['priority'],
    points: number,
    assignee: string,
    description = '',
  ): Card => ({ id: uid(), title, column, type, priority, points, assignee, description, createdAt: now });

  return {
    sprintName: 'Sprint 24 — Patient portal',
    cards: [
      mk('Export appointment history as CSV', 'backlog', 'story', 'medium', 5, 'MG', 'As a practice manager I want to export appointment history so I can report on attendance.'),
      mk('Dark mode for iPad app', 'backlog', 'story', 'low', 8, ''),
      mk('Upgrade NestJS to latest LTS', 'backlog', 'task', 'medium', 3, 'AK'),
      mk('Date picker ignores BST offset', 'todo', 'bug', 'high', 3, 'MG', 'Bookings made after 23:00 show on the wrong day for users in Europe/London.'),
      mk('Add audit log to incident reports', 'todo', 'story', 'medium', 5, 'JS'),
      mk('Paginate /api/incidents endpoint', 'doing', 'task', 'high', 3, 'MG', 'Response is 4MB for large trusts. Add cursor pagination + tests.'),
      mk('Session timeout warning modal', 'doing', 'story', 'medium', 2, 'AK'),
      mk('Null pointer on empty ward list', 'review', 'bug', 'critical', 2, 'MG', 'Crash when a ward has no beds configured. Fix + regression test in PR #482.'),
      mk('Refactor legacy jQuery form validation', 'review', 'task', 'low', 5, 'JS'),
      mk('Login rate limiting', 'done', 'story', 'high', 5, 'MG'),
      mk('Fix flaky Docker build in CI', 'done', 'task', 'medium', 2, 'AK'),
    ],
  };
}
