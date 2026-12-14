import { Game } from './core/Game';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Missing <canvas id="game"> in index.html');

const game = new Game(canvas);
game.start();

// Expose the game in the browser console during development: try `game.state.resources`.
if (import.meta.env.DEV) {
  (window as unknown as { game: Game }).game = game;
}
