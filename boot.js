// Start-up order: the player store first (it redirects the app's saved data to the chosen player), then ask who is
// playing, and only then load the app itself.
import './store.js';
import { ensurePlayer } from './player.js';

// The opening index does not depend on who is playing: build it while they type their name.
import('./openings.js').then((m) => m.loadOpenings()).catch(() => {});
await ensurePlayer();
await import('./app.js');
