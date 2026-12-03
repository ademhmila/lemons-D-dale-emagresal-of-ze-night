import { Game } from './game/Game';
import './style.css';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const overlayRoot = document.getElementById('overlay-root') as HTMLDivElement;

new Game(canvas, overlayRoot);
