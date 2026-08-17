import { AudioEngine } from "./audio";
import { GameCore } from "./game";
import { Renderer } from "./render";

declare global {
  interface Window {
    __carom: {
      version: 1;
      reset: (options?: { seed?: number }) => void;
      step: (ticks: number) => void;
      setAutoStep: (enabled: boolean) => void;
      snapshot: () => ReturnType<GameCore["snapshot"]>;
      startMatch: (mode: "solo" | "versus") => void;
      serve: () => void;
      setScore: (p1: number, p2: number) => void;
      setPaddle: (side: "left" | "right", state: { cy?: number; vy?: number }) => void;
      setBall: (index: number, state: { x?: number; y?: number; vx?: number; vy?: number; spin?: number }) => void;
      setAiControl: (enabled: boolean) => void;
      keyDown: (code: string) => void;
      keyUp: (code: string) => void;
      press: (code: string) => void;
    };
  }
}

const canvas = document.querySelector<HTMLCanvasElement>("#app");
if (!canvas) {
  throw new Error("Missing canvas");
}

const game = new GameCore();
const renderer = new Renderer(canvas, game);
const audio = new AudioEngine();

game.onAudioEvent = (event) => {
  audio.play(event, game.muted);
};

function interact(code?: string): void {
  audio.unlock();
  if (code) {
    game.keyDown(code);
  }
}

window.addEventListener("keydown", (event) => {
  const handledCodes = new Set([
    "ArrowUp",
    "ArrowDown",
    "KeyW",
    "KeyS",
    "Enter",
    "Space",
    "Escape",
    "KeyP",
    "KeyM",
    "Backquote",
  ]);
  if (handledCodes.has(event.code)) {
    event.preventDefault();
    interact(event.code);
  }
});

window.addEventListener("keyup", (event) => {
  game.keyUp(event.code);
});

window.addEventListener("mousedown", () => audio.unlock(), { passive: true });

window.__carom = {
  version: 1,
  reset: (options) => {
    game.reset(options);
    renderer.render();
  },
  step: (ticks) => {
    game.step(ticks);
    renderer.render();
  },
  setAutoStep: (enabled) => {
    game.setAutoStep(enabled);
  },
  snapshot: () => game.snapshot(),
  startMatch: (mode) => {
    game.startMatch(mode);
    renderer.render();
  },
  serve: () => {
    game.serve();
    renderer.render();
  },
  setScore: (p1, p2) => {
    game.setScore(p1, p2);
    renderer.render();
  },
  setPaddle: (side, state) => {
    game.setPaddle(side, state);
    renderer.render();
  },
  setBall: (index, state) => {
    game.setBall(index, state);
    renderer.render();
  },
  setAiControl: (enabled) => {
    game.setAiControl(enabled);
    renderer.render();
  },
  keyDown: (code) => {
    game.keyDown(code);
    renderer.render();
  },
  keyUp: (code) => {
    game.keyUp(code);
    renderer.render();
  },
  press: (code) => {
    game.press(code);
    renderer.render();
  },
};

let previous = performance.now();
function frame(now: number): void {
  const delta = (now - previous) / 1000;
  previous = now;
  game.tickReal(delta);
  renderer.render();
  requestAnimationFrame(frame);
}

renderer.render();
requestAnimationFrame(frame);
