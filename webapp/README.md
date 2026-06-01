# Grasshopper Flashcards — webapp

Production iOS-styled distillation of `ideas.html`. Two tabs:

- **Cards** — drill random flash cards from the lesson registry.
- **Sandbox** — free-play tree operations with FLIP-animated pills.

## Stack

- Vite + React + TypeScript
- CSS Modules (no Tailwind, no styled-components)
- No state libraries, no router — `useState` is plenty for two tabs
- Inline SVG for tab icons (no Phosphor dependency to keep the bundle tiny)

## Develop

```sh
cd webapp
npm install
npm run dev
```

Then open the local URL Vite prints (usually <http://localhost:5173/>). For a
mobile preview, open Safari/Chrome devtools and switch to an iPhone viewport
(e.g. iPhone 13 — 390×844). The app is mobile-first and explicitly avoids
horizontal scrolling.

## Build

```sh
npm run build
```

Produces `webapp/dist/`. The build runs `tsc -b` first so type errors fail
the build.

## Deploy

A `netlify.toml` is included at the project root of the webapp folder so the
site can be deployed two ways:

1. **Drag and drop** — run `npm run build`, then drag `webapp/dist/` into the
   Netlify UI.
2. **Connect to repo** — point Netlify at this repo and set the **base
   directory** to `webapp/`. The included config sets the build command and
   publish directory; the SPA redirect rule rewrites unknown paths to
   `index.html` so deep links don't 404.

## Adding a lesson

Lessons live in `src/lib/lessons.ts`. Each lesson is a `Lesson` object (see
`src/types.ts`). Skip generators if a fixed example is enough. Mechanics
supported:

- `multiple-choice` — choices array, optional `tree`/`leftTree`+`rightTree`
- `predict-output` — `input` + `options` (each option is a target tree)
- `choose-node` — `before` + `after` + `answer` + `feedback`
- `place-items` — `input` + `branches` (pre-built target slots)
- `place-build` — `input` + `goal` (`graft` | `reverse` | `flatten`)
- `tap-items` — `input` + `correctIndices`

Mechanics intentionally not ported: `sequence`, `tap-rows`, plus the practical
SVG lessons L40–L50. Add them later if needed; the framework supports it.
