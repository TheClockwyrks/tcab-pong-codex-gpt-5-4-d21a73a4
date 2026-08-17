import { GameCore, constants, type Side } from "./game";

const COLORS = {
  bg: "#0b0e14",
  p1: "#3ae7c4",
  p2: "#ff5c8a",
  ball: "#f2f5f7",
  obstacle: "#ffb454",
  net: "#243044",
  text: "#e6edf3",
  subtext: "#8a94a6",
  panel: "rgba(11, 14, 20, 0.86)",
  panelEdge: "rgba(138, 148, 166, 0.35)",
};

function glow(ctx: CanvasRenderingContext2D, color: string, blur: number): void {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMenuList(
  ctx: CanvasRenderingContext2D,
  items: string[],
  selected: number,
  x: number,
  y: number,
  gap: number,
): void {
  ctx.font = "600 32px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  ctx.textAlign = "center";
  items.forEach((item, index) => {
    const yy = y + index * gap;
    const active = index === selected;
    ctx.fillStyle = active ? COLORS.text : COLORS.subtext;
    if (active) {
      glow(ctx, COLORS.text, 12);
      ctx.fillText(`> ${item} <`, x, yy);
      ctx.shadowBlur = 0;
    } else {
      ctx.fillText(item, x, yy);
    }
  });
}

export class Renderer {
  constructor(private canvas: HTMLCanvasElement, private game: GameCore) {}

  render(): void {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.floor(window.innerWidth * dpr);
    const height = Math.floor(window.innerHeight * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, width, height);

    const scale = Math.min(width / constants.FIELD_WIDTH, height / constants.FIELD_HEIGHT);
    const offsetX = (width - constants.FIELD_WIDTH * scale) / 2;
    const offsetY = (height - constants.FIELD_HEIGHT * scale) / 2;

    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    this.drawField(ctx);
    if (this.game.screen === "title") this.drawTitle(ctx);
    if (this.game.screen === "howto") this.drawHowTo(ctx);
    if (this.game.screen === "countdown" || this.game.screen === "playing" || this.game.screen === "paused" || this.game.screen === "matchover") {
      this.drawHud(ctx);
    }
    if (this.game.screen === "countdown") this.drawCountdown(ctx);
    if (this.game.screen === "paused") this.drawPause(ctx);
    if (this.game.screen === "matchover") this.drawMatchOver(ctx);
    if (this.game.overlayEnabled) this.drawOverlay(ctx);
  }

  private drawField(ctx: CanvasRenderingContext2D): void {
    const gradient = ctx.createLinearGradient(0, 0, constants.FIELD_WIDTH, constants.FIELD_HEIGHT);
    gradient.addColorStop(0, "#0b0e14");
    gradient.addColorStop(0.5, "#101726");
    gradient.addColorStop(1, "#0b0e14");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, constants.FIELD_WIDTH, constants.FIELD_HEIGHT);

    ctx.strokeStyle = COLORS.net;
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 18]);
    ctx.beginPath();
    ctx.moveTo(640, 32);
    ctx.lineTo(640, 688);
    ctx.stroke();
    ctx.setLineDash([]);

    this.drawObstacle(ctx, 490, 220);
    this.drawObstacle(ctx, 790, 500);
    this.drawPaddle(ctx, "left");
    this.drawPaddle(ctx, "right");
    this.drawBallTrail(ctx);
    this.drawBall(ctx);

    ctx.strokeStyle = "rgba(138, 148, 166, 0.2)";
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, constants.FIELD_WIDTH - 28, constants.FIELD_HEIGHT - 28);
  }

  private drawPaddle(ctx: CanvasRenderingContext2D, side: Side): void {
    const paddle = this.game.paddles[side];
    const color = side === "left" ? COLORS.p1 : COLORS.p2;
    roundedRect(ctx, paddle.x - 8, paddle.cy - 55, 16, 110, 8);
    glow(ctx, color, 20);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    roundedRect(ctx, x - 10, y - 70, 20, 140, 10);
    glow(ctx, COLORS.obstacle, 18);
    ctx.fillStyle = COLORS.obstacle;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  private drawBallTrail(ctx: CanvasRenderingContext2D): void {
    const trail = this.game.trail;
    if (trail.length < 2) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 1; i < trail.length; i += 1) {
      const age = i / (trail.length - 1);
      const prev = trail[i - 1];
      const point = trail[i];
      ctx.strokeStyle = `rgba(242, 245, 247, ${0.05 + age * 0.45})`;
      ctx.lineWidth = 1 + age * 10;
      glow(ctx, COLORS.ball, 12);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  private drawBall(ctx: CanvasRenderingContext2D): void {
    glow(ctx, COLORS.ball, 16);
    ctx.fillStyle = COLORS.ball;
    ctx.beginPath();
    ctx.arc(this.game.ball.x, this.game.ball.y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  private drawHud(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 76px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(this.game.score.p1), 520, 108);
    ctx.fillText(String(this.game.score.p2), 760, 108);

    ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = COLORS.subtext;
    ctx.fillText(this.game.mode.toUpperCase(), 36, 44);
    ctx.fillText(this.game.muted ? "MUTED" : "M TO MUTE", 36, 70);
  }

  private drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    roundedRect(ctx, x, y, w, h, 24);
    ctx.fillStyle = COLORS.panel;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.stroke();
  }

  private drawTitle(ctx: CanvasRenderingContext2D): void {
    this.drawPanel(ctx, 300, 138, 680, 444);
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 120px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    glow(ctx, COLORS.p1, 18);
    ctx.fillText("CAROM", 640, 265);
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.subtext;
    ctx.font = "500 24px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("NEON PADDLE DUEL", 640, 316);
    drawMenuList(ctx, ["SOLO", "VERSUS", "HOW TO PLAY"], this.game.titleIndex, 640, 404, 54);
    ctx.font = "500 18px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillStyle = COLORS.subtext;
    ctx.fillText("ARROWS / W S TO NAVIGATE   ENTER TO CONFIRM   M TO MUTE", 640, 532);
  }

  private drawHowTo(ctx: CanvasRenderingContext2D): void {
    this.drawPanel(ctx, 180, 94, 920, 532);
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 54px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("HOW TO PLAY", 640, 162);
    ctx.textAlign = "left";
    ctx.font = "500 25px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillStyle = COLORS.text;
    const lines = [
      "SOLO: LEFT PADDLE USES W/S OR ARROW KEYS.",
      "VERSUS: LEFT PADDLE USES W/S, RIGHT PADDLE USES ARROWS.",
      "THE BALL BOUNCES OFF WALLS, PADDLES, AND TWO MIDFIELD BARS.",
      "PADDLE MOTION AT IMPACT ADDS SPIN, CURVING THE SHOT AFTERWARD.",
      "BANK SHOTS AROUND THE OBSTACLES WIN POINTS.",
      "FIRST TO 11, WIN BY 2. ESC OR P PAUSES. M TO MUTE.",
    ];
    lines.forEach((line, index) => ctx.fillText(line, 238, 252 + index * 52));
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.subtext;
    ctx.font = "600 28px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("> BACK <", 640, 560);
  }

  private drawCountdown(ctx: CanvasRenderingContext2D): void {
    this.drawPanel(ctx, 476, 278, 328, 154);
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.subtext;
    ctx.font = "500 22px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("SERVE IN", 640, 328);
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 72px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText(String(Math.max(1, Math.ceil(this.game.countdownRemaining))), 640, 390);
  }

  private drawPause(ctx: CanvasRenderingContext2D): void {
    this.drawPanel(ctx, 430, 188, 420, 344);
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 58px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("PAUSED", 640, 268);
    drawMenuList(ctx, ["RESUME", "RESTART", "QUIT TO MENU"], this.game.pauseIndex, 640, 344, 54);
  }

  private drawMatchOver(ctx: CanvasRenderingContext2D): void {
    this.drawPanel(ctx, 352, 156, 576, 408);
    const winner = this.game.winner === "left" ? "PLAYER ONE" : "PLAYER TWO";
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 58px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("MATCH OVER", 640, 250);
    ctx.font = "600 32px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillStyle = this.game.winner === "left" ? COLORS.p1 : COLORS.p2;
    ctx.fillText(`${winner} WINS`, 640, 316);
    ctx.fillStyle = COLORS.subtext;
    ctx.fillText(`${this.game.score.p1} - ${this.game.score.p2}`, 640, 362);
    drawMenuList(ctx, ["PLAY AGAIN", "MENU"], this.game.matchOverIndex, 640, 446, 54);
  }

  private drawOverlay(ctx: CanvasRenderingContext2D): void {
    const snapshot = this.game.snapshot();
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "rgba(4, 7, 11, 0.82)";
    ctx.fillRect(18, 18, 360, 226);
    ctx.strokeStyle = "rgba(242, 245, 247, 0.25)";
    ctx.strokeRect(18, 18, 360, 226);
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = "left";
    ctx.font = "500 17px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    const lines = [
      `screen: ${snapshot.screen}`,
      `mode: ${snapshot.mode}`,
      `score: ${snapshot.score.p1} - ${snapshot.score.p2}`,
      `winner: ${snapshot.winner ?? "none"}`,
      `muted: ${snapshot.muted}`,
      `ball: x=${snapshot.ball.x.toFixed(1)} y=${snapshot.ball.y.toFixed(1)}`,
      `ball v: vx=${snapshot.ball.vx.toFixed(1)} vy=${snapshot.ball.vy.toFixed(1)}`,
      `ball s/spin: ${snapshot.ball.speed.toFixed(1)} / ${snapshot.ball.spin.toFixed(1)}`,
      `left paddle: cy=${snapshot.paddles.left.cy.toFixed(1)} vy=${snapshot.paddles.left.vy.toFixed(1)}`,
      `right paddle: cy=${snapshot.paddles.right.cy.toFixed(1)} vy=${snapshot.paddles.right.vy.toFixed(1)}`,
      `simTime: ${snapshot.simTime.toFixed(3)}`,
    ];
    lines.forEach((line, index) => ctx.fillText(line, 34, 44 + index * 18));
    ctx.restore();
  }
}
