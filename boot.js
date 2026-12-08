// Start-up order: the player store first (it redirects the app's saved data to the chosen player), then ask who is
// playing, and only then load the app itself.
import './store.js';
import { ensurePlayer } from './player.js';

await ensurePlayer();
await import('./app.js');
