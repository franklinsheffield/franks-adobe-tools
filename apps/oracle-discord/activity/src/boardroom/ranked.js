// The Board Room's Ranked switch (playtest 03/12/2026, fix 15, Frank chose option A: one Board Room with a Ranked
// switch). null = the channel's default: on in #⚔️-battle-grounds, off everywhere else. No imports, so room.js and
// wager-client.js can both read it without an import cycle through hosts/.
let rankedSwitch = null;
/** The switch for this session, or null when it was never touched. */
export const rankedSwitchOf = () => rankedSwitch;
/** Is ranked on, given the channel's default? */
export const rankedOn = (byDefault) => (rankedSwitch == null ? !!byDefault : rankedSwitch);
/** Flip the switch (null resets to the channel's default). Returns the new value given that default. */
export const setRankedSwitch = (on, byDefault = false) => { rankedSwitch = on == null ? null : !!on; return rankedOn(byDefault); };
