# Sprint Board

**Live:** https://monette5.github.io/sprint-board/

A Kanban board for running a Scrum sprint, built with **React 19 + TypeScript**.

## Features
- Drag and drop cards between columns, or reorder them within a column
- Keyboard support: focus a card and press `[` or `]` to move it, or `Enter` to edit it. There are also ‹ › buttons for touch screens.
- Story points and a sprint progress meter
- WIP limits on *In progress* and *Code review*, which turn red when a column goes over its limit
- Search, plus filters for type and assignee
- Add, edit and delete cards, with **undo** after a delete
- The board is saved to `localStorage`, and *reset demo* restores the sample data

## How it's built
| File | What it does |
| --- | --- |
| `src/types.ts` | Domain types: `Card`, `ColumnId` and a discriminated-union `Action` |
| `src/board.ts` | A pure `boardReducer`, persistence helpers and the sample data |
| `src/App.tsx` | UI components: board, card and modal form |
| `src/styles.css` | App styles (the shared theme is in `/_build/theme.css`) |

Every change to the board goes through one typed reducer, which keeps undo, persistence and testing simple.

The build bundles everything into a single `index.html` with esbuild, so GitHub Pages serves it without a build step. See `/_build`.
