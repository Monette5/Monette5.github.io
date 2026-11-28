# monette5.github.io

The portfolio and CV site of Monette Gordon, full-stack software developer (React · TypeScript · Node.js/NestJS · PHP).

**Live:** https://monette5.github.io

## What's here
| Path | What it is |
| --- | --- |
| `index.html` | CV site: retro terminal theme, scroll animations, an interactive terminal (press `~`) and easter eggs |
| `Monette-Gordon-CV.pdf` | Downloadable CV |
| `sprint-board/` | **Sprint Board:** a drag-and-drop Scrum board (React + TypeScript) |
| `bug-triage/` | **Bug Triage Desk:** a log parser that groups and ranks production errors (React + TypeScript) |
| `api-playground/` | **API Playground:** a Postman-style client with a built-in mock REST API (React + TypeScript) |
| `_build/` | esbuild script, shared theme and TypeScript config used to build the apps |

Each app folder has its TypeScript source in `src/`, plus a built `index.html` that GitHub Pages serves directly, so no CI step is needed.

## Rebuilding the apps
```bash
cd _build
npm install
npm run typecheck
npm run build
```

## Uploading to GitHub (web, no command line)
1. In the repo, click **Add file → Upload files**.
2. Drag in **everything inside this folder**, including the `sprint-board`, `bug-triage`, `api-playground` and `_build` folders. GitHub keeps the folder structure.
3. Click **Commit changes**. The site updates in a minute or two.
