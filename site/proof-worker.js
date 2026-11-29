// Module Web Worker. Messages in: {cmd:'start',seed,total,inject} | {cmd:'stop'}. Messages out: progress objects.
import { runProof } from './proof-core.js';
let stop = false;
self.onmessage = async (e) => {
  if (e.data.cmd === 'stop') { stop = true; return; }
  stop = false;
  try { await runProof(e.data, (p) => self.postMessage(p), () => stop); }
  catch (err) { self.postMessage({ error: String(err && err.stack || err) }); }
};
