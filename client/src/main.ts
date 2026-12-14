import './ui/menu.css';
import { App } from './app/App';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const menu = document.querySelector<HTMLElement>('#menu');
if (!canvas || !menu) throw new Error('index.html must contain <canvas id="game"> and <div id="menu">');

const app = new App(canvas, menu);
app.start();

// Expose the app in the browser console during development (or with ?debug): try `app.currentGame?.state`.
if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { app: App }).app = app;
}
