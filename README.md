# Grasshopper Flashcards

**Live demo:** <https://stage.elsdoerfer.com/grasshopper-flashcards/>

An interactive web app for learning Grasshopper's data-tree structures — the branches, paths, items, and matching rules that quietly govern how every Grasshopper definition behaves. Lessons are presented as flashcard-style drills built around a small Grasshopper-style canvas (source → operator → panel, with hand-drawn noodle wires), so concepts like List Length, Flatten, Graft, and the per-branch matching rule are taught by *showing* the operation rather than describing it. The app pairs a Quiz tab (random cards with randomised inputs and multiple answer modes — pick the output tree, build it via drag-and-drop, or tap individual items) with a free-play Sandbox tab for building intuition by applying node operations and watching pills animate to their new homes.

The production app lives in [`webapp/`](./webapp) (Vite + React + TypeScript, mobile-first iOS styling, deployable to Netlify); [`ideas.html`](./ideas.html) is the single-file design lab that seeded it.
