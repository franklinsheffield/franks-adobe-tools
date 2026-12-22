// Choose your pings: opt-in roles for the posts a member wants to hear about, on one card with the other personal switches.
import { btn, card, HOSTS, row } from "./core.js";

export const PINGS = [
  { key: "dispatch", emoji: "🌅", label: "Daily Dispatch", role: "Ping: Dispatch" },
  { key: "tables", emoji: "🪑", label: "Open tables", role: "Ping: Open tables" },
  { key: "night", emoji: "🎲", label: "Game night", role: "Ping: Game night" },
  { key: "cup", emoji: "🏆", label: "House Cup", role: "Ping: House Cup" },
];
export function pingsPost() {
  return { embeds: [card(HOSTS[4], "Choose what you hear about", ["Press a button to turn a ping on. Press it again to turn it off. Nobody is pinged unless they ask to be.", "",
    ...PINGS.map((p) => `${p.emoji} **${p.label}**`), "", "🤝 **Study partners**: share a streak with up to three friends.", "🔔 **Moments**: the card in this server when you level up. On unless you switch it off."])],
  components: [row(...PINGS.map((p) => btn("live:ping:" + p.key, p.label, p.emoji))), row(btn("live:sp", "Study partners", "🤝"), btn("live:mom", "My moments on/off", "🔔"))] };
}
export async function togglePing({ cfg, api, it, key, guild }) {
  const p = PINGS.find((x) => x.key === key), role = p && cfg.roles[key], id = it.member && it.member.user && it.member.user.id;
  if (!p || !role || !id) return "That ping isn't set up yet.";
  const has = (it.member.roles || []).includes(role);
  const r = await api.call(has ? "DELETE" : "PUT", `/guilds/${guild}/members/${id}/roles/${role}`, null, "Member's own ping choice");
  return r.ok ? `${p.emoji} **${p.label}** pings are now **${has ? "off" : "on"}** for you.` : "I couldn't change that just now. Try again in a minute.";
}
