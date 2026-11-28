// Web Worker wrapper so the bot thinks, and reviews, off the page's main thread.
import { analyse, search } from './search.js';

self.addEventListener('message', (event) => {
  const data = event.data || {};
  try {
    if (data.type === 'think') {
      const result = search(data.fen, { level: data.level, seenKeys: data.seenKeys, repeatCounts: data.repeatCounts });
      self.postMessage({ type: 'move', id: data.id, ...result });
    } else if (data.type === 'analyse') {
      const result = analyse(data.fen, { mode: data.mode, seenKeys: data.seenKeys });
      self.postMessage({ type: 'analysis', id: data.id, ...result });
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: data.id, message: String(err && err.message || err) });
  }
});
self.postMessage({ type: 'ready' });
