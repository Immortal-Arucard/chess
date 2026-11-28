// Runs the Queen Checkmate bot in a module Web Worker. If the browser cannot
// start one, it falls back to thinking on the page so the game still works.
// The same worker also scores positions for the game review (analyse).
export function createBot(workerUrl) {
  let worker = null;
  let nextId = 1;
  let waiting = null;
  try {
    worker = new Worker(workerUrl, { type: 'module' });
    worker.addEventListener('message', (event) => {
      const data = event.data || {};
      if (!waiting || data.id !== waiting.id) return;
      const done = waiting; waiting = null;
      if (data.type === done.expect) done.resolve(data);
      else done.reject(new Error(data.message || 'The bot stopped.'));
    });
    worker.addEventListener('error', () => {
      if (waiting) { const done = waiting; waiting = null; done.reject(new Error('The bot worker stopped.')); }
      worker = null;
    });
  } catch (err) { worker = null; }

  async function think(request) {
    cancel();
    const id = nextId++;
    if (!worker) {
      const { search } = await import('./search.js');
      await new Promise((r) => setTimeout(r, 30));
      return Object.assign({ id }, search(request.fen, request));
    }
    return new Promise((resolve, reject) => {
      waiting = { id, resolve, reject, expect: 'move' };
      worker.postMessage(Object.assign({ type: 'think', id }, request));
    });
  }

  // Review one position: returns { lines: [{ uci, score, cp }], depth }.
  async function analyse(fen, options = {}) {
    cancel();
    const id = nextId++;
    if (!worker) {
      const search = await import('./search.js');
      await new Promise((r) => setTimeout(r, 0));
      return Object.assign({ id }, search.analyse(fen, options));
    }
    return new Promise((resolve, reject) => {
      waiting = { id, resolve, reject, expect: 'analysis' };
      worker.postMessage({ type: 'analyse', id, fen, mode: options.mode, seenKeys: options.seenKeys ? [...options.seenKeys] : undefined });
    });
  }

  function cancel() {
    if (waiting) { const done = waiting; waiting = null; done.reject(Object.assign(new Error('cancelled'), { cancelled: true })); }
  }

  return { think, analyse, cancel, usesWorker: () => !!worker };
}
