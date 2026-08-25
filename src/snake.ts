import { asciiBanner } from './banner.js';
import { bold, dim, green, yellow } from './color.js';

type Pt = { x: number; y: number };

export async function runSnakeLoader(
  ready: Promise<void>,
  stdout: NodeJS.WriteStream,
  ascii: boolean,
): Promise<void> {
  let stop = false;
  const work = ready.finally(() => {
    stop = true;
  });

  const width = Math.max(40, stdout.columns ?? 80);
  const height = Math.max(12, stdout.rows ?? 24);
  const cols = Math.max(16, Math.min(36, width - 8));
  const rows = Math.max(6, Math.min(10, height - 12));
  const game = createGame(cols, rows);

  const head = ascii ? 'O' : '●';
  const body = ascii ? 'o' : '■';
  const food = ascii ? '*' : '◆';
  const hBar = ascii ? '-' : '─';
  const vBar = ascii ? '|' : '│';
  const tl = ascii ? '+' : '┌';
  const tr = ascii ? '+' : '┐';
  const bl = ascii ? '+' : '└';
  const br = ascii ? '+' : '┘';

  while (!stop) {
    game.tick();
    stdout.write(`\x1b[H\x1b[J${draw(game, { width, height, head, body, food, hBar, vBar, tl, tr, bl, br })}`);
    await sleep(70);
  }

  await work;
}

function createGame(cols: number, rows: number) {
  const startY = Math.floor(rows / 2);
  const snake: Pt[] = [
    { x: 5, y: startY },
    { x: 4, y: startY },
    { x: 3, y: startY },
    { x: 2, y: startY },
  ];
  let dir: Pt = { x: 1, y: 0 };
  let snack = placeFood(snake, cols, rows);

  function occupied(skipTail = false): Set<string> {
    const set = new Set<string>();
    const end = skipTail ? snake.length - 1 : snake.length;
    for (let i = 0; i < end; i += 1) set.add(key(snake[i]));
    return set;
  }

  function tick(): void {
    dir = pickDir(snake[0], dir, snack, occupied(true), cols, rows);
    const next = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (!inBounds(next, cols, rows) || occupied(true).has(key(next))) {
      snake.length = 4;
      snake[0] = { x: 5, y: startY };
      snake[1] = { x: 4, y: startY };
      snake[2] = { x: 3, y: startY };
      snake[3] = { x: 2, y: startY };
      dir = { x: 1, y: 0 };
      snack = placeFood(snake, cols, rows);
      return;
    }
    snake.unshift(next);
    if (next.x === snack.x && next.y === snack.y) {
      snack = placeFood(snake, cols, rows);
      if (snake.length > 18) snake.pop();
    } else {
      snake.pop();
    }
  }

  return { cols, rows, snake, food: () => snack, tick };
}

function pickDir(head: Pt, dir: Pt, food: Pt, blocked: Set<string>, cols: number, rows: number): Pt {
  const options: Pt[] = [];
  if (food.x > head.x) options.push({ x: 1, y: 0 });
  if (food.x < head.x) options.push({ x: -1, y: 0 });
  if (food.y > head.y) options.push({ x: 0, y: 1 });
  if (food.y < head.y) options.push({ x: 0, y: -1 });
  options.push(dir, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 });

  for (const nextDir of options) {
    if (nextDir.x === -dir.x && nextDir.y === -dir.y && (dir.x !== 0 || dir.y !== 0)) continue;
    const next = { x: head.x + nextDir.x, y: head.y + nextDir.y };
    if (inBounds(next, cols, rows) && !blocked.has(key(next))) return nextDir;
  }
  return dir;
}

function placeFood(snake: Pt[], cols: number, rows: number): Pt {
  const taken = new Set(snake.map(key));
  const empty: Pt[] = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!taken.has(`${x},${y}`)) empty.push({ x, y });
    }
  }
  if (empty.length === 0) return { x: 1, y: 1 };
  return empty[Math.floor(Math.random() * empty.length)];
}

function draw(
  game: { cols: number; rows: number; snake: Pt[]; food: () => Pt },
  look: {
    width: number;
    height: number;
    head: string;
    body: string;
    food: string;
    hBar: string;
    vBar: string;
    tl: string;
    tr: string;
    bl: string;
    br: string;
  },
): string {
  const grid = Array.from({ length: game.rows }, () => Array.from({ length: game.cols }, () => ' '));
  const snack = game.food();
  if (grid[snack.y]) grid[snack.y][snack.x] = yellow(look.food);
  for (let i = game.snake.length - 1; i >= 0; i -= 1) {
    const part = game.snake[i];
    if (!grid[part.y]) continue;
    grid[part.y][part.x] = green(i === 0 ? look.head : look.body);
  }

  const inner = look.hBar.repeat(game.cols);
  const top = ` ${look.tl}${inner}${look.tr}`;
  const bottom = ` ${look.bl}${inner}${look.br}`;
  const mid = grid.map((row) => ` ${look.vBar}${row.join('')}${look.vBar}`);
  const banner = asciiBanner(look.width, look.height).map((line) => bold(line));
  const lines = [
    '',
    ...banner,
    ` ${dim('scanning ports')}`,
    '',
    top,
    ...mid,
    bottom,
  ];
  while (lines.length < Math.max(0, look.height - 2)) lines.push('');
  lines.push(` ${dim('q quit')}`);
  return lines.join('\n');
}

function inBounds(pt: Pt, cols: number, rows: number): boolean {
  return pt.x >= 0 && pt.y >= 0 && pt.x < cols && pt.y < rows;
}

function key(pt: Pt): string {
  return `${pt.x},${pt.y}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
