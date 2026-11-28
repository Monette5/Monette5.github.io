export type ColumnId = 'backlog' | 'todo' | 'doing' | 'review' | 'done';
export type IssueType = 'story' | 'bug' | 'task';
export type Priority = 'low' | 'medium' | 'high' | 'critical';

export interface Card {
  id: string;
  title: string;
  description: string;
  type: IssueType;
  priority: Priority;
  points: number;
  assignee: string;
  column: ColumnId;
  createdAt: number;
}

export interface Column {
  id: ColumnId;
  title: string;
  /** Work-in-progress limit; undefined = no limit */
  wip?: number;
}

export interface BoardState {
  sprintName: string;
  cards: Card[];
}

export type Action =
  | { type: 'add'; card: Card }
  | { type: 'update'; card: Card }
  | { type: 'delete'; id: string }
  | { type: 'restore'; card: Card; index: number }
  | { type: 'move'; id: string; column: ColumnId; beforeId?: string }
  | { type: 'rename'; name: string }
  | { type: 'reset'; state: BoardState };

export const COLUMNS: Column[] = [
  { id: 'backlog', title: 'Backlog' },
  { id: 'todo', title: 'To do' },
  { id: 'doing', title: 'In progress', wip: 3 },
  { id: 'review', title: 'Code review', wip: 2 },
  { id: 'done', title: 'Done' },
];

export const POINTS = [1, 2, 3, 5, 8, 13] as const;
export const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'critical'];
export const TYPES: IssueType[] = ['story', 'bug', 'task'];
