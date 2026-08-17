# Carom

Carom is a neon top-down paddle duel for the browser. It runs entirely on the client with a deterministic 120 Hz simulation, Canvas 2D rendering, keyboard-only play, a Solo mode with an AI opponent, a local Versus mode, synthesized audio, and a `window.__carom` debugging/automation API.

## Install

```bash
npm ci
```

## Run in development

```bash
npm run dev
```

## Build the static site

```bash
npm run build
```

The production site is emitted to `dist/`.

## Preview the built site

```bash
npm run preview
```

## Controls

- Menus: `Up` / `Down` or `W` / `S`, `Enter` or `Space` to confirm, `Esc` to go back
- Solo: left paddle uses `W` / `S` or `Up` / `Down`
- Versus: player one uses `W` / `S`, player two uses `Up` / `Down`
- Pause: `Esc` or `P`
- Mute: `M`
- Debug overlay: backtick / `` ` ``

## Debug API

The game exposes `window.__carom` with deterministic control and inspection helpers:

- `reset({ seed })`
- `step(ticks)`
- `setAutoStep(enabled)`
- `snapshot()`
- `startMatch("solo" | "versus")`
- `serve()`
- `setScore(p1, p2)`
- `setPaddle("left" | "right", { cy?, vy? })`
- `setBall(0, { x?, y?, vx?, vy?, spin? })`
- `setAiControl(enabled)`
- `keyDown(code)`, `keyUp(code)`, `press(code)`
