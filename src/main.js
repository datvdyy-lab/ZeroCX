import './style.css';
import { mountGame } from './game.js';

const root = document.querySelector('#app');
mountGame(root);
window.addEventListener('error', (event) => {
  const note = document.querySelector('#boot-error');
  if (note) note.textContent = event.message || 'The city failed to start.';
});
