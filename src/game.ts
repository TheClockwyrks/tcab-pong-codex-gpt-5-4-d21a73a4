const FIELD_WIDTH = 1280;
const FIELD_HEIGHT = 720;
const DT = 1 / 120;
const PADDLE_HEIGHT = 110;
const PADDLE_HALF = PADDLE_HEIGHT / 2;
const PADDLE_SPEED = 720;
const PADDLE_WIDTH = 16;
const BALL_RADIUS = 11;
const SERVE_SPEED = 520;
const BALL_SPEED_CAP = 980;
const SPIN_DECAY = Math.pow(0.5, DT / 0.8);
const COUNTDOWN_SECONDS = 1;
const AI_DELAY_SECONDS = 0.12;
const AI_DELAY_TICKS = Math.round(AI_DELAY_SECONDS / DT);
const AI_MAX_SPEED = 560;
const GOAL_TO_WIN = 11;

export type Screen = "title" | "howto" | "countdown" | "playing" | "paused" | "matchover";
export type Mode = "solo" | "versus";
export type Side = "left" | "right";

export interface PaddleState {
  x: number;
  cy: number;
  vy: number;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  held: boolean;
}

interface ScoreState {
  p1: number;
  p2: number;
}

interface InputState {
  held: Set<string>;
}

interface DriverState {
  enabled: boolean;
  aiControlRight: boolean;
}

interface Snapshot {
  version: 1;
  screen: Screen;
  mode: Mode;
  score: ScoreState;
  winner: Side | null;
  muted: boolean;
  paddles: {
    left: { cy: number; vy: number };
    right: { cy: number; vy: number };
  };
  ball: { x: number; y: number; vx: number; vy: number; speed: number; spin: number; held: boolean };
  simTime: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  time: number;
}

export interface OverlayState {
  screen: Screen;
  mode: Mode;
  score: ScoreState;
  winner: Side | null;
  muted: boolean;
  paddles: {
    left: PaddleState;
    right: PaddleState;
  };
  ball: BallState & { speed: number };
  simTime: number;
}

class Mulberry32 {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function speedOf(ball: BallState): number {
  return Math.hypot(ball.vx, ball.vy);
}

function roundedMenuIndex(current: number, delta: number, length: number): number {
  return (current + delta + length) % length;
}

type AudioEvent = "paddle" | "bounce" | "score";

export class GameCore {
  readonly version = 1;
  screen: Screen = "title";
  mode: Mode = "solo";
  muted = false;
  winner: Side | null = null;
  score: ScoreState = { p1: 0, p2: 0 };
  paddles: Record<Side, PaddleState>;
  ball: BallState;
  simTime = 0;
  overlayEnabled = false;
  trail: TrailPoint[] = [];
  onAudioEvent?: (event: AudioEvent) => void;
  titleIndex = 0;
  pauseIndex = 0;
  matchOverIndex = 0;
  howToIndex = 0;
  countdownRemaining = 0;

  private input: InputState = { held: new Set() };
  private autoStep = true;
  private accumulator = 0;
  private rng = new Mulberry32(1);
  private driver: DriverState = { enabled: false, aiControlRight: false };
  private lastScoredOn: Side = "left";
  private aiHistory: number[] = [];
  private pausedFrom: "countdown" | "playing" = "playing";

  constructor() {
    this.paddles = {
      left: { x: 56, cy: 360, vy: 0 },
      right: { x: 1224, cy: 360, vy: 0 },
    };
    this.ball = { x: 640, y: 360, vx: 0, vy: 0, spin: 0, held: true };
    this.pushTrail();
  }

  reset(options?: { seed?: number }): void {
    const seed = options?.seed ?? 1;
    this.rng = new Mulberry32(seed);
    this.screen = "title";
    this.mode = "solo";
    this.muted = false;
    this.winner = null;
    this.score = { p1: 0, p2: 0 };
    this.paddles.left.cy = 360;
    this.paddles.left.vy = 0;
    this.paddles.right.cy = 360;
    this.paddles.right.vy = 0;
    this.ball = { x: 640, y: 360, vx: 0, vy: 0, spin: 0, held: true };
    this.simTime = 0;
    this.countdownRemaining = 0;
    this.autoStep = false;
    this.accumulator = 0;
    this.driver = { enabled: false, aiControlRight: false };
    this.input.held.clear();
    this.titleIndex = 0;
    this.pauseIndex = 0;
    this.matchOverIndex = 0;
    this.howToIndex = 0;
    this.lastScoredOn = "left";
    this.aiHistory = [];
    this.pausedFrom = "playing";
    this.trail = [];
    this.pushTrail();
  }

  getAutoStep(): boolean {
    return this.autoStep;
  }

  setAutoStep(enabled: boolean): void {
    this.autoStep = enabled;
  }

  step(ticks: number): void {
    if (!Number.isInteger(ticks) || ticks < 0) {
      throw new Error("step(ticks) requires a non-negative integer");
    }
    this.autoStep = false;
    for (let i = 0; i < ticks; i += 1) {
      this.fixedTick();
    }
  }

  tickReal(deltaSeconds: number): void {
    if (!this.autoStep) {
      return;
    }
    this.accumulator += Math.min(deltaSeconds, 0.1);
    while (this.accumulator >= DT) {
      this.fixedTick();
      this.accumulator -= DT;
    }
  }

  snapshot(): Snapshot {
    return {
      version: 1,
      screen: this.screen,
      mode: this.mode,
      score: { ...this.score },
      winner: this.winner,
      muted: this.muted,
      paddles: {
        left: { cy: this.paddles.left.cy, vy: this.paddles.left.vy },
        right: { cy: this.paddles.right.cy, vy: this.paddles.right.vy },
      },
      ball: {
        x: this.ball.x,
        y: this.ball.y,
        vx: this.ball.vx,
        vy: this.ball.vy,
        speed: speedOf(this.ball),
        spin: this.ball.spin,
        held: this.ball.held,
      },
      simTime: this.simTime,
    };
  }

  getOverlayState(): OverlayState {
    return {
      screen: this.screen,
      mode: this.mode,
      score: { ...this.score },
      winner: this.winner,
      muted: this.muted,
      paddles: {
        left: { ...this.paddles.left },
        right: { ...this.paddles.right },
      },
      ball: { ...this.ball, speed: speedOf(this.ball) },
      simTime: this.simTime,
    };
  }

  startMatch(mode: Mode): void {
    this.driver.enabled = true;
    this.driver.aiControlRight = false;
    this.mode = mode;
    this.screen = "countdown";
    this.score = { p1: 0, p2: 0 };
    this.winner = null;
    this.paddles.left.cy = 360;
    this.paddles.left.vy = 0;
    this.paddles.right.cy = 360;
    this.paddles.right.vy = 0;
    this.lastScoredOn = "left";
    this.aiHistory = [];
    this.prepareServe("left");
  }

  serve(): void {
    this.driver.enabled = true;
    this.driver.aiControlRight = false;
    this.aiHistory = [];
    this.prepareServe(this.lastScoredOn);
    this.launchServe();
  }

  setScore(p1: number, p2: number): void {
    this.driver.enabled = true;
    this.driver.aiControlRight = false;
    this.score.p1 = Math.max(0, Math.floor(p1));
    this.score.p2 = Math.max(0, Math.floor(p2));
  }

  setPaddle(side: Side, state: Partial<Pick<PaddleState, "cy" | "vy">>): void {
    this.driver.enabled = true;
    const paddle = this.paddles[side];
    if (typeof state.cy === "number") {
      paddle.cy = clamp(state.cy, PADDLE_HALF, FIELD_HEIGHT - PADDLE_HALF);
    }
    if (typeof state.vy === "number") {
      paddle.vy = clamp(state.vy, -PADDLE_SPEED, PADDLE_SPEED);
    }
  }

  setBall(index: number, state: Partial<Pick<BallState, "x" | "y" | "vx" | "vy" | "spin">>): void {
    if (index !== 0) {
      throw new Error("Carom has only one ball at index 0");
    }
    this.driver.enabled = true;
    if (typeof state.x === "number") this.ball.x = state.x;
    if (typeof state.y === "number") this.ball.y = state.y;
    if (typeof state.vx === "number") this.ball.vx = state.vx;
    if (typeof state.vy === "number") this.ball.vy = state.vy;
    if (typeof state.spin === "number") this.ball.spin = clamp(state.spin, -900, 900);
    this.ball.held = false;
    this.screen = "playing";
    this.aiHistory = [];
    this.pushTrail();
  }

  setAiControl(enabled: boolean): void {
    this.driver.enabled = true;
    this.driver.aiControlRight = enabled;
  }

  keyDown(code: string): void {
    const firstPress = !this.input.held.has(code);
    this.input.held.add(code);
    if (!firstPress) {
      return;
    }
    if (code === "Backquote") {
      this.overlayEnabled = !this.overlayEnabled;
      return;
    }
    if (code === "KeyM") {
      this.muted = !this.muted;
      return;
    }
    if (this.screen === "title") {
      if (code === "ArrowUp" || code === "KeyW") this.titleIndex = roundedMenuIndex(this.titleIndex, -1, 3);
      if (code === "ArrowDown" || code === "KeyS") this.titleIndex = roundedMenuIndex(this.titleIndex, 1, 3);
      if (code === "Enter" || code === "Space") this.confirmTitle();
      if (code === "Escape") this.titleIndex = 0;
      return;
    }
    if (this.screen === "howto") {
      if (code === "ArrowUp" || code === "KeyW" || code === "ArrowDown" || code === "KeyS") {
        this.howToIndex = 0;
      }
      if (code === "Enter" || code === "Space" || code === "Escape") {
        this.screen = "title";
      }
      return;
    }
    if (this.screen === "paused") {
      if (code === "ArrowUp" || code === "KeyW") this.pauseIndex = roundedMenuIndex(this.pauseIndex, -1, 3);
      if (code === "ArrowDown" || code === "KeyS") this.pauseIndex = roundedMenuIndex(this.pauseIndex, 1, 3);
      if (code === "Enter" || code === "Space") this.confirmPause();
      if (code === "Escape") this.screen = this.pausedFrom;
      return;
    }
    if (this.screen === "matchover") {
      if (code === "ArrowUp" || code === "KeyW") this.matchOverIndex = roundedMenuIndex(this.matchOverIndex, -1, 2);
      if (code === "ArrowDown" || code === "KeyS") this.matchOverIndex = roundedMenuIndex(this.matchOverIndex, 1, 2);
      if (code === "Enter" || code === "Space") this.confirmMatchOver();
      if (code === "Escape") this.screen = "title";
      return;
    }
    if (this.screen === "countdown" || this.screen === "playing") {
      if (code === "Escape" || code === "KeyP") {
        this.pauseIndex = 0;
        this.pausedFrom = this.screen;
        this.screen = "paused";
      }
    }
  }

  keyUp(code: string): void {
    this.input.held.delete(code);
  }

  press(code: string): void {
    this.keyDown(code);
    this.keyUp(code);
  }

  private fixedTick(): void {
    if (this.screen !== "countdown" && this.screen !== "playing") {
      return;
    }

    this.updatePaddles();

    if (this.screen === "countdown" || this.ball.held) {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - DT);
      this.ball.x = 640;
      this.ball.y = 360;
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.ball.spin = 0;
      this.ball.held = true;
      this.simTime += DT;
      this.pushTrail();
      if (this.countdownRemaining <= 0) {
        this.launchServe();
      }
      return;
    }

    this.updateBall();
    this.simTime += DT;
    this.pushTrail();
  }

  private updatePaddles(): void {
    const leftVy = this.driver.enabled ? this.paddles.left.vy : this.readLeftInput();
    this.applyPaddleMovement("left", leftVy);

    if (this.mode === "solo") {
      const aiActive = !this.driver.enabled || this.driver.aiControlRight;
      const rightVy = aiActive ? this.computeAiVelocity() : this.paddles.right.vy;
      this.applyPaddleMovement("right", rightVy);
      return;
    }

    const rightVy = this.driver.enabled ? this.paddles.right.vy : this.readRightInput();
    this.applyPaddleMovement("right", rightVy);
  }

  private readLeftInput(): number {
    const up = this.input.held.has("KeyW") || (this.mode === "solo" && this.input.held.has("ArrowUp"));
    const down = this.input.held.has("KeyS") || (this.mode === "solo" && this.input.held.has("ArrowDown"));
    if (up === down) return 0;
    return up ? -PADDLE_SPEED : PADDLE_SPEED;
  }

  private readRightInput(): number {
    const up = this.input.held.has("ArrowUp");
    const down = this.input.held.has("ArrowDown");
    if (up === down) return 0;
    return up ? -PADDLE_SPEED : PADDLE_SPEED;
  }

  private applyPaddleMovement(side: Side, vy: number): void {
    const paddle = this.paddles[side];
    paddle.vy = clamp(vy, -PADDLE_SPEED, PADDLE_SPEED);
    paddle.cy = clamp(paddle.cy + paddle.vy * DT, PADDLE_HALF, FIELD_HEIGHT - PADDLE_HALF);
  }

  private computeAiVelocity(): number {
    const targetSource = this.ball.vx > 0 && !this.ball.held ? this.ball.y : 360;
    this.aiHistory.push(targetSource);
    if (this.aiHistory.length > AI_DELAY_TICKS) {
      this.aiHistory.shift();
    }
    const target = this.aiHistory[0] ?? targetSource;
    const delta = target - this.paddles.right.cy;
    if (Math.abs(delta) <= 10) {
      return 0;
    }
    return clamp(delta * 4.5, -AI_MAX_SPEED, AI_MAX_SPEED);
  }

  private updateBall(): void {
    const ball = this.ball;
    const speed = speedOf(ball);
    if (speed > 0.001 && Math.abs(ball.spin) > 0.001) {
      const ax = (-ball.vy / speed) * ball.spin;
      const ay = (ball.vx / speed) * ball.spin;
      ball.vx += ax * DT;
      ball.vy += ay * DT;
    }
    ball.spin *= SPIN_DECAY;

    ball.x += ball.vx * DT;
    ball.y += ball.vy * DT;

    if (ball.y - BALL_RADIUS < 0) {
      ball.y = BALL_RADIUS;
      ball.vy = Math.abs(ball.vy);
      this.emitAudio("bounce");
    } else if (ball.y + BALL_RADIUS > FIELD_HEIGHT) {
      ball.y = FIELD_HEIGHT - BALL_RADIUS;
      ball.vy = -Math.abs(ball.vy);
      this.emitAudio("bounce");
    }

    this.resolvePaddle("left");
    this.resolvePaddle("right");
    this.resolveObstacle(490, 220);
    this.resolveObstacle(790, 500);

    if (ball.x < 0) {
      this.scorePoint("right");
    } else if (ball.x > FIELD_WIDTH) {
      this.scorePoint("left");
    }
  }

  private resolvePaddle(side: Side): void {
    const paddle = this.paddles[side];
    const left = paddle.x - PADDLE_WIDTH / 2;
    const right = paddle.x + PADDLE_WIDTH / 2;
    const top = paddle.cy - PADDLE_HALF;
    const bottom = paddle.cy + PADDLE_HALF;
    const expandedLeft = left - BALL_RADIUS;
    const expandedRight = right + BALL_RADIUS;
    const expandedTop = top - BALL_RADIUS;
    const expandedBottom = bottom + BALL_RADIUS;
    const movingToward = side === "left" ? this.ball.vx < 0 : this.ball.vx > 0;
    if (!movingToward) {
      return;
    }
    if (
      this.ball.x >= expandedLeft &&
      this.ball.x <= expandedRight &&
      this.ball.y >= expandedTop &&
      this.ball.y <= expandedBottom
    ) {
      this.ball.x = side === "left" ? right + BALL_RADIUS : left - BALL_RADIUS;
      const offset = clamp((this.ball.y - paddle.cy) / PADDLE_HALF, -1, 1);
      const theta = (offset * 55 * Math.PI) / 180;
      const currentSpeed = Math.min(speedOf(this.ball) * 1.04, BALL_SPEED_CAP);
      const dir = side === "left" ? 1 : -1;
      this.ball.vx = dir * currentSpeed * Math.cos(theta);
      this.ball.vy = currentSpeed * Math.sin(theta);
      this.ball.spin = clamp(this.ball.spin + paddle.vy * 0.85, -900, 900);
      this.emitAudio("paddle");
    }
  }

  private resolveObstacle(cx: number, cy: number): void {
    const left = cx - 10;
    const right = cx + 10;
    const top = cy - 70;
    const bottom = cy + 70;
    const expandedLeft = left - BALL_RADIUS;
    const expandedRight = right + BALL_RADIUS;
    const expandedTop = top - BALL_RADIUS;
    const expandedBottom = bottom + BALL_RADIUS;

    if (
      this.ball.x < expandedLeft ||
      this.ball.x > expandedRight ||
      this.ball.y < expandedTop ||
      this.ball.y > expandedBottom
    ) {
      return;
    }

    const penLeft = Math.abs(this.ball.x - expandedLeft);
    const penRight = Math.abs(expandedRight - this.ball.x);
    const penTop = Math.abs(this.ball.y - expandedTop);
    const penBottom = Math.abs(expandedBottom - this.ball.y);
    const minPen = Math.min(penLeft, penRight, penTop, penBottom);

    if (minPen === penLeft) {
      this.ball.x = expandedLeft;
      this.ball.vx = -Math.abs(this.ball.vx);
    } else if (minPen === penRight) {
      this.ball.x = expandedRight;
      this.ball.vx = Math.abs(this.ball.vx);
    } else if (minPen === penTop) {
      this.ball.y = expandedTop;
      this.ball.vy = -Math.abs(this.ball.vy);
    } else {
      this.ball.y = expandedBottom;
      this.ball.vy = Math.abs(this.ball.vy);
    }
    this.emitAudio("bounce");
  }

  private scorePoint(side: Side): void {
    if (side === "left") {
      this.score.p1 += 1;
      this.lastScoredOn = "right";
    } else {
      this.score.p2 += 1;
      this.lastScoredOn = "left";
    }
    this.emitAudio("score");

    const lead = Math.abs(this.score.p1 - this.score.p2);
    if ((this.score.p1 >= GOAL_TO_WIN || this.score.p2 >= GOAL_TO_WIN) && lead >= 2) {
      this.winner = this.score.p1 > this.score.p2 ? "left" : "right";
      this.screen = "matchover";
      this.ball.held = true;
      this.ball.vx = 0;
      this.ball.vy = 0;
      this.ball.spin = 0;
      return;
    }

    this.prepareServe(this.lastScoredOn);
  }

  private prepareServe(receiver: Side): void {
    this.lastScoredOn = receiver;
    this.ball.x = 640;
    this.ball.y = 360;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.spin = 0;
    this.ball.held = true;
    this.countdownRemaining = COUNTDOWN_SECONDS;
    this.screen = "countdown";
    this.aiHistory = [];
    this.pushTrail();
  }

  private launchServe(): void {
    const direction = this.lastScoredOn === "left" ? -1 : 1;
    const angleDegrees = 12 + this.rng.next() * 18;
    const signedAngle = (this.rng.next() > 0.5 ? 1 : -1) * angleDegrees;
    const radians = (signedAngle * Math.PI) / 180;
    this.ball.vx = Math.cos(radians) * SERVE_SPEED * direction;
    this.ball.vy = Math.sin(radians) * SERVE_SPEED;
    this.ball.spin = 0;
    this.ball.held = false;
    this.screen = "playing";
    this.aiHistory = [];
  }

  private confirmTitle(): void {
    if (this.titleIndex === 0) {
      this.mode = "solo";
      this.driver.enabled = false;
      this.driver.aiControlRight = false;
      this.score = { p1: 0, p2: 0 };
      this.winner = null;
      this.aiHistory = [];
      this.prepareServe("left");
      return;
    }
    if (this.titleIndex === 1) {
      this.mode = "versus";
      this.driver.enabled = false;
      this.driver.aiControlRight = false;
      this.score = { p1: 0, p2: 0 };
      this.winner = null;
      this.aiHistory = [];
      this.prepareServe("left");
      return;
    }
    this.screen = "howto";
  }

  private confirmPause(): void {
    if (this.pauseIndex === 0) {
      this.screen = this.pausedFrom;
      return;
    }
    if (this.pauseIndex === 1) {
      this.score = { p1: 0, p2: 0 };
      this.winner = null;
      this.paddles.left.cy = 360;
      this.paddles.right.cy = 360;
      this.driver.enabled = false;
      this.driver.aiControlRight = false;
      this.aiHistory = [];
      this.prepareServe("left");
      return;
    }
    this.screen = "title";
  }

  private confirmMatchOver(): void {
    if (this.matchOverIndex === 0) {
      this.score = { p1: 0, p2: 0 };
      this.winner = null;
      this.aiHistory = [];
      this.prepareServe("left");
      return;
    }
    this.screen = "title";
  }

  private pushTrail(): void {
    this.trail.push({ x: this.ball.x, y: this.ball.y, time: this.simTime });
    const cutoff = this.simTime - 0.14;
    while (this.trail.length > 2 && this.trail[0].time < cutoff) {
      this.trail.shift();
    }
    if (this.ball.held && this.trail.length > 8) {
      this.trail = this.trail.slice(-8);
    }
  }

  private emitAudio(event: AudioEvent): void {
    this.onAudioEvent?.(event);
  }
}

export const constants = {
  FIELD_WIDTH,
  FIELD_HEIGHT,
  DT,
  BALL_RADIUS,
  PADDLE_WIDTH,
  PADDLE_HEIGHT,
};
