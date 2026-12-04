// Essence by text (Frank, 2026-12-04): the server owner (and anyone he names) can hand out 💎 Essence just by typing it,
// in the server or in a DM with the Oracle bot. Everyone else's messages are ignored.
//
//   @Mira +500 essence              give @Mira 1,000 essence          +2k 💎 @Mira @Juno   (each gets 2,000)
//   💎250 to @Mira                   award Mira 300 essence (DM: name lookup)
//   yes / no                        confirm or cancel a big gift (over CONFIRM_OVER in one message)
//   essence log                     the last 10 gifts             granters / add granter @x / remove granter @x (owner)
//
// A gift is paid through the wallet (worker.mjs grantCredit): credits:<id>.items["gift:<messageId>:<userId>"] = amount, so
// the same message can never pay twice, and the member collects it next time they open The Scholar's Path.
// Ledger: KV "gifts:log" (newest first, last LOG_MAX gifts). Extra granters: KV "gifts:granters" = [ids].

export const CONFIRM_OVER = 5000;       // a message giving more than this in total waits for "yes"
export const MAX_EACH = 100000;         // wallet limit per grant (validGrant)
export const MAX_PEOPLE = 10;
export const PENDING_MS = 10 * 60000;
export const LOG_MAX = 500;

const UNIT = "(?:💎|essences?|ess|gems?)";
const NUM = "(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s*(k|m)?";
const VERB = /\b(give|gives|gift|gifts|grant|grants|send|sends|award|awards|tip|tips|add|adds|pay|pays)\b/i;

/** "1,000" / "2.5k" -> whole number, or NaN. */
export function toAmount(num, suffix) {
  let n = Number(String(num).replace(/,/g, ""));
  if (suffix && /k/i.test(suffix)) n *= 1000;
  if (suffix && /m/i.test(suffix)) n *= 1000000;
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const isWord = (t, ...w) => w.includes(clean(t).toLowerCase().replace(/[.!]+$/, ""));

/**
 * Read one message. botId: the Oracle's own id (its mention is ignored). Returns null when the message is not for us, or
 *   { kind: "grant", amount, users: [ids], name }   name = a typed name to look up (no @mention given)
 *   { kind: "take" }                                 "-500 essence": refused (gifts only add)
 *   { kind: "yes" } | { kind: "no" } | { kind: "log" } | { kind: "granters" } | { kind: "granter", op: "add"|"remove", users }
 */
export function parse(text, botId = "") {
  let t = clean(text);
  if (!t) return null;
  const mentioned = [...t.matchAll(/<@!?(\d{5,25})>/g)].map((m) => m[1]).filter((id) => id !== String(botId));
  const users = [...new Set(mentioned)];
  t = clean(t.replace(/<@!?\d{5,25}>/g, " "));
  if (isWord(t, "yes", "y", "confirm", "do it", "yes do it", "ok", "okay")) return { kind: "yes" };
  if (isWord(t, "no", "n", "cancel", "stop", "nevermind", "never mind")) return { kind: "no" };
  if (/^(essence|gift|gifts) (log|ledger|history)$/i.test(t)) return { kind: "log" };
  if (/^(essence )?granters$/i.test(t)) return { kind: "granters" };
  const g = t.match(/^(add|remove|drop) (essence )?granters?$/i);
  if (g && users.length) return { kind: "granter", op: /add/i.test(g[1]) ? "add" : "remove", users };

  const neg = new RegExp(`(?:^|\\s)[-−–]\\s*(?:💎)?\\s*${NUM}\\s*${UNIT}?`, "i");
  const forms = [
    new RegExp(`(\\+)?\\s*💎\\s*${NUM}`, "i"),                       // 💎500, +💎 2k
    new RegExp(`(\\+)?\\s*${NUM}\\s*${UNIT}(?![\\w])`, "i"),           // +500 essence, 1,000 💎, 2.5k gems
  ];
  let m = null;
  for (const re of forms) { m = t.match(re); if (m) break; }
  if (!m) return null;
  const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
  if (neg.test(t) && !m[1] && !VERB.test(t)) return { kind: "take" };
  const amount = toAmount(m[2], m[3]);
  // Only a clear gift counts: a + sign, a giving verb, or "to/for <someone>".
  const signed = !!m[1], verb = VERB.test(before), toWho = /^\s*(to|for)\b/i.test(after);
  if (!signed && !verb && !toWho) return null;
  let name = "";
  if (!users.length) {
    const rest = clean((before + " " + after).replace(VERB, " ").replace(/\b(to|for|please|pls|thanks|thank you)\b/gi, " ").replace(/[!?.,:;💎+]/g, " "));
    if (/^\d{5,25}$/.test(rest)) users.push(rest);
    else if (rest && rest.split(" ").length <= 3) name = rest.replace(/^@/, "");
  }
  if (!users.length && !name) return null;
  return { kind: "grant", amount, users, name };
}

/** Is this amount allowed at all? Returns an error line, or "". */
export function amountError(amount) {
  if (!Number.isInteger(amount) || amount <= 0) return "I couldn't read that amount.";
  if (amount > MAX_EACH) return `That's over the 💎 ${MAX_EACH.toLocaleString("en-US")} limit for one gift.`;
  return "";
}

const fmt = (n) => Number(n).toLocaleString("en-US");
const tag = (id) => `<@${id}>`;

/** Who can give? The server owner, ids in env ESSENCE_GRANTERS, and ids the owner added (KV gifts:granters). */
export function canGrant(userId, { owner, granters = [] }) {
  return !!userId && (String(userId) === String(owner) || granters.map(String).includes(String(userId)));
}

/**
 * Handle one MESSAGE_CREATE. io = {
 *   botId, owner, granters (env + KV list), now,
 *   reply(text, ping)                answer in the same channel (or DM); ping = notify the people tagged
 *   findMember(name) -> [{id, name, bot}]   guild member search (DMs that name someone)
 *   isBot(id) -> bool               (mentions carry this; fallback lookup)
 *   credit({ userId, key, amount }) -> { ok, fresh }
 *   log(entry), readLog(n) -> [entries]
 *   pending: get(key) / set(key, v) / del(key)
 *   setGranters(ids), dm(userId, text)
 * }. Returns what happened (for tests/logs).
 */
export async function handle(msg, io) {
  const author = msg.author || {};
  if (author.bot || !canGrant(author.id, io)) return { ignored: true };
  const p = parse(msg.content, io.botId);
  if (!p) return { ignored: true };
  const where = msg.guild_id ? msg.channel_id : "dm", pk = `${msg.channel_id}:${author.id}`;
  const isDm = !msg.guild_id;

  if (p.kind === "take") { await io.reply("Gifts only add Essence, so nothing was taken. 💎"); return { took: false }; }
  if (p.kind === "no") {
    if (!(await io.pending.get(pk))) return { ignored: true };
    await io.pending.del(pk); await io.reply("Cancelled. No Essence sent."); return { cancelled: true };
  }
  if (p.kind === "log") {
    const rows = await io.readLog(10);
    await io.reply(rows.length ? "**Last Essence gifts**\n" + rows.map((r) => `${new Date(r.at).toISOString().slice(0, 16).replace("T", " ")}Z  💎 ${fmt(r.amount)} → ${tag(r.to)} by ${tag(r.by)}`).join("\n") : "No Essence gifts yet.");
    return { log: rows.length };
  }
  if (p.kind === "granters") {
    await io.reply(`Can give Essence by text: ${[io.owner, ...io.granters].filter(Boolean).map(tag).join(", ")}`);
    return { granters: true };
  }
  if (p.kind === "granter") {
    if (String(author.id) !== String(io.owner)) { await io.reply("Only the server owner can change who gives Essence."); return { denied: true }; }
    const set = new Set((io.extraGranters || []).map(String));
    for (const id of p.users) p.op === "add" ? set.add(String(id)) : set.delete(String(id));
    await io.setGranters([...set]);
    await io.reply(`${p.op === "add" ? "Added" : "Removed"} ${p.users.map(tag).join(", ")}. They ${p.op === "add" ? "can" : "can no longer"} give Essence by text.`);
    return { granter: p.op };
  }

  let gift;
  if (p.kind === "yes") {
    gift = await io.pending.get(pk);
    if (!gift) return { ignored: true };
    if (io.now - gift.at > PENDING_MS) { await io.pending.del(pk); await io.reply("That gift waited too long, so it was dropped. Send it again."); return { expired: true }; }
    await io.pending.del(pk);
  } else {
    const bad = amountError(p.amount);
    if (bad) { await io.reply(bad + " No Essence sent."); return { error: bad }; }
    let users = p.users;
    if (!users.length && p.name) {
      const found = ((await io.findMember(p.name)) || []).filter((u) => !u.bot);
      if (found.length !== 1) {
        await io.reply(found.length ? `More than one member matches "${p.name}" (${found.slice(0, 5).map((u) => tag(u.id)).join(", ")}). Use their @ or id.` : `I couldn't find a member called "${p.name}". Use their @ or id.`);
        return { error: "who" };
      }
      users = [found[0].id];
    }
    const bots = (msg.mentions || []).filter((u) => u.bot).map((u) => String(u.id));
    users = users.filter((id) => !bots.includes(String(id)));
    if (!users.length) { await io.reply("Bots can't hold Essence. No Essence sent."); return { error: "bot" }; }
    if (users.length > MAX_PEOPLE) { await io.reply(`That's more than ${MAX_PEOPLE} people in one message. Split it up.`); return { error: "many" }; }
    gift = { at: io.now, msgId: msg.id, users, amount: p.amount, where, by: author.id };
    const total = p.amount * users.length;
    if (total > CONFIRM_OVER) {
      await io.pending.set(pk, gift);
      await io.reply(`That's 💎 ${fmt(total)} in total (${users.map(tag).join(", ")} 💎 ${fmt(p.amount)} each). Reply **yes** within 10 minutes to send it, or **no** to cancel.`);
      return { pending: total };
    }
  }

  const sent = [];
  for (const id of gift.users) {
    const r = await io.credit({ userId: String(id), key: `gift:${gift.msgId}:${id}`, amount: gift.amount });
    if (r && r.ok && r.fresh) { sent.push(id); await io.log({ at: io.now, by: String(gift.by), to: String(id), amount: gift.amount, where: gift.where, msg: String(gift.msgId) }); }
  }
  if (!sent.length) { await io.reply("Already sent, nothing new was added."); return { sent: 0 }; }
  await io.reply(`💎 **+${fmt(gift.amount)} Essence** for ${sent.map(tag).join(", ")}. It lands next time they open The Scholar's Path.`, true);
  if (isDm || gift.where === "dm") for (const id of sent) if (String(id) !== String(author.id)) await io.dm(id, `💎 **+${fmt(gift.amount)} Essence** from ${tag(author.id)}. Open The Scholar's Path to collect it.`).catch(() => {});
  return { sent: sent.length, amount: gift.amount };
}
