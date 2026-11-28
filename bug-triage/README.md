# Bug Triage Desk

**Live:** https://monette5.github.io/bug-triage/

Paste in, or drop, a production log, and it tells you what to fix first. Built with **React 19 + TypeScript**, drawing on years of investigating production defects in a large healthcare application.

## What it does
1. **Parses** mixed log formats: ISO timestamps, `ERROR` / `WARN` / `FATAL` levels, `[service]` tags, PHP `Fatal error` / `Warning` lines, and JS/Java exceptions. Stack-trace lines are attached to the entry they belong to.
2. **Fingerprints** each message by stripping out the parts that change between occurrences (UUIDs, emails, IPs, hex, quoted strings and numbers). That way, 23 "Cannot read properties of undefined" errors with different ward IDs become **one issue**.
3. **Ranks** each group by `level weight × log2(count + 1) × recency` and labels it P1–P4.
4. Shows a **timeline sparkline** for each issue, so you can spot bursts.
5. Lets you set a **status** (new, investigating, fixed or ignored), which is saved in `localStorage`.
6. **Copies a Jira-ready ticket** in Markdown, with counts, first and last seen, and a sample line.

Everything runs client-side. No log data leaves the browser.

## Code
| File | What it does |
| --- | --- |
| `src/parser.ts` | Line regexes, stack-trace handling, `fingerprint()`, `groupEntries()`, `histogram()` and `toTicket()`. Pure functions, so they're easy to unit test |
| `src/sample.ts` | A deterministic generator for the demo log (the data is invented) |
| `src/App.tsx` | The UI: input pane, filters and expandable issue list |
