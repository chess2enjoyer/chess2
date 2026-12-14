/* Background engine analysis for Game Review (keeps the board smooth while the engine thinks). */
importScripts('engine.js', 'ai.js');
onmessage = e => {
  const { id, pos, bot } = e.data;
  if (bot) { postMessage({ id, mv: C2AI.bestMove2p(pos, bot) }); return; } // a bot's move, thought out off the main thread
  // depth 4 when it fits in the time budget, otherwise depth 3
  const a = C2AI.analyze(pos, 4, 3000) || C2AI.analyze(pos, 3);
  postMessage({ id, a });
};
