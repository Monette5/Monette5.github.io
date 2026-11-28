# API Playground

**Live:** https://monette5.github.io/api-playground/

A lightweight, Postman-style HTTP client that runs in the browser, built with **React 19 + TypeScript**.

## Features
- All the main methods (GET, POST, PUT, PATCH and DELETE), with a URL bar and `Ctrl/⌘ + Enter` to send
- A **params** table that stays in sync with the query string in both directions
- A **headers** table with an on/off toggle for each header, plus **bearer auth**
- A JSON **body** editor with live validation and a format button
- **Variables**: `{{mock}}`, `{{token}}` and your own, used in the URL, headers, body or token. Unknown variables are flagged.
- Response status, time, size, headers and syntax-highlighted JSON
- The last 25 requests are kept in **history**
- **Code snippets** in cURL and `fetch`
- Request, history and variables are saved in `localStorage`

## The mock API (`mock://api`)
Browsers block requests to many APIs unless the server allows them (CORS), so the app includes an in-browser REST API that always works. It's modelled on a NestJS service:

| Endpoint | Behaviour |
| --- | --- |
| `GET /health` | Service info |
| `GET /patients?page&limit&search&ward` | Pagination with a `meta` block and an `x-total-count` header |
| `GET /patients/:id` | `200`, or `404` with a JSON error body |
| `POST /patients` | `201` with a `location` header, or `422` listing the validation errors |
| `PATCH` / `PUT /patients/:id` | Partial or full update, with validation |
| `DELETE /patients/:id` | `204 No Content` |
| `GET /admin/stats` | `401` without `Authorization: Bearer demo-token-123` |

Malformed JSON returns `400`, and an unsupported method returns `405` with an `allow` header. All patient data is invented.

## Code
| File | What it does |
| --- | --- |
| `src/http.ts` | Sending requests, variable interpolation, syncing params with the URL, and building cURL/fetch snippets |
| `src/mockServer.ts` | The mock REST API: routing, validation, status codes and error bodies |
| `src/highlight.tsx` | A JSON highlighter that returns React nodes rather than using `innerHTML`, so response bodies can't inject markup |
| `src/App.tsx` | The UI |
