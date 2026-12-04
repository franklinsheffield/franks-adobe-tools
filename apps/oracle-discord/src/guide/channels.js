// Each House's channels (its main channel, then its Wing), as in activity/src/hosts/<house>.js channelIds; tests keep
// them in step. /guide asked in one of these answers in that House's voice. The Oracle's list is not used for this
// (its channels are the fallback for the whole server), so asking anywhere else gets your last pick or the Oracle.
export const HOSTS = [
  { id: "oracle", channelIds: ["1575683489712439467", "1576066679820124261", "1576066681636388954", "1534951390969987253"] },
  { id: "alchemist", channelIds: ["1575967994633396544", "1576066685138641072", "1576066688997261372"] },
  { id: "observatory", channelIds: ["1575975395692642596", "1576066711738908812", "1576066714838499468"] },
  { id: "parlour", channelIds: ["1575977181622829158", "1576066717208281141", "1576066719775072396"] },
  { id: "scriptorium", channelIds: ["1575977195048927232", "1576066730986574006", "1576066733381386383"] },
];
