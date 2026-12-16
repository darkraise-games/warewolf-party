import { Village, catalog } from './room.mjs';
import './browser-mic.mjs';
// Godot Web can run the same authority in the page when no party host is available.
let game = null;
window.hollowLocal = {
  catalog: () => JSON.stringify(catalog),
  request(json) {
    try {
      const msg = JSON.parse(json);
      if (msg.type === 'create' && msg.solo) {
        game = new Village('SOLITUDE', msg);
        game.join(msg.name, msg.skin, false, msg.look, msg.outfit, msg.accessory);
      } else if (msg.type === 'leave') {
        game = null;
        return JSON.stringify({ left: true });
      } else game.handle('p0', msg);
      return JSON.stringify({ state: game.snapshot('p0') });
    } catch (e) {
      return JSON.stringify({ error: e.message });
    }
  },
};
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker
    .register('./index.worker.js')
    .catch(() => console.warn('Offline storage unavailable'));
}
