# Essence by text (2026-12-04)

The server owner can hand out 💎 Essence by typing it, in any server channel or in a DM with the Oracle bot.
Nobody else's messages do anything (owner-named granters excepted).

## Phrasing
| You type | Result |
|---|---|
| `@Mira +500 essence` | Mira gets 💎 500 |
| `give @Mira 1,000 essence` · `+2k 💎 @Mira` · `💎250 to @Mira` | same idea; `k` = thousand |
| `+100 essence @Mira @Juno` | each person gets 💎 100 (max 10 people) |
| DM: `give Mira 300 essence` | looks Mira up by name; asks for an @ or id if 0 or 2+ match |
| `yes` / `no` | confirm or cancel a big gift |
| `essence log` | last 10 gifts |
| `add granter @Juno` · `remove granter @Juno` · `granters` | owner only: who else may give |

A gift needs a `+`, a giving word (give, gift, grant, send, award, tip, add, pay) or "to @someone", plus a unit
(essence, ess, gems or 💎). Chat like "Mira has 500 essence" is ignored. `-500 essence` is refused: gifts only add.

## Safeguards
- Only the server owner (read from Discord), ids in the `ESSENCE_GRANTERS` var, and granters the owner adds.
- Over 💎 5,000 in one message waits for `yes` (10 minutes). Max 💎 100,000 per person per gift. Bots can't receive.
- Each gift is keyed `gift:<message id>:<user id>` in the wallet, so a message can never pay twice. Edits are ignored.
- Ledger: KV `gifts:log` (last 500: time, giver, receiver, amount, channel, message).
- The member collects it in the Oracle Chamber like other wallet credits. DM gifts also DM the receiver.

## How it runs
`activity/gateway.mjs` (Durable Object `Gateway`) keeps the bot's Discord Gateway connection, with an alarm each minute
and a 10-minute cron as backups. `GET /api/gateway` shows `{ connected, ready, messageContent }`.
Without the Message Content intent (Developer Portal > Bot), Discord only shows the bot DMs and messages that
@mention it, so in channels type `@Science is Magic Oracle @Mira +500 essence`. With the intent on, `@Mira +500 essence` works alone.
The listener detects which case applies by itself (it retries Message Content every 30 minutes).
