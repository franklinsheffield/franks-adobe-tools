// A play-by-post game dressed as a call table: the same methods framed.js uses from net.js joinTable, but each move goes to
// /api/live/post and the board looks for the other player's move every POLL ms while it is open.
import { POST_GAMES } from "../../../src/live/games.js";

export const POLL = 20000;
export const roomOf = (game) => POST_GAMES[game];
export async function joinPost(id, call, { every = (f) => setInterval(f, POLL), stop = clearInterval } = {}) {
  const first = await call({ op: "view", id }); if (!first || first.error) throw new Error((first && first.error) || "Couldn't reach that game.");
  const fns = {}, emit = (k, x) => (fns[k] || []).forEach((f) => f(x)); let seq = -1, left = false, timer = null;
  const show = (r, force) => { if (left || !r) return; if (r.error) return emit("ref", { error: r.error }); if (r.view && (force || r.view.seq !== seq)) { seq = r.view.seq; emit("ref", r.view); } if (r.result && timer) { stop(timer); timer = null; } };
  const t = {
    post: true, over: !!first.result, me: first.players.find((p) => p.id === first.you), members: first.players, host: null, isHost: () => false,
    on(k, f) { (fns[k] ||= []).push(f); return t; }, to() {}, up() {}, snap() {},
    ref(x) { return call(x.move === undefined ? { op: "view", id } : { op: "move", id, move: x.move }).then((r) => { show(r, true); if (r && r.error) return call({ op: "view", id }).then((v) => show(v, true)); return null; }).catch(() => emit("ref", { error: "couldn't reach the game" })); },
    leave() { left = true; if (timer) stop(timer); }, nameOf: (pid) => (first.players.find((p) => p.id === pid) || {}).name || "a seeker",
  };
  if (!first.result) timer = every(() => { call({ op: "view", id }).then((r) => r && !r.error && show(r)).catch(() => {}); });
  return t;
}
