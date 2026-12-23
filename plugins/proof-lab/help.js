"use strict";
// Proof Lab hover help: one entry per control.
const AI = require("./js/aiuse.js");
module.exports = {
  "card:Record": "Start, pause and finish a process record of the open document.",
  "start": "Starts a record of the open document. Every history step is noted and a small snapshot is kept while you work.",
  "pause": "Pause stops recording (for breaks or private work). The pause shows on the timeline. Resume carries on.",
  "finish": "Signs the record with your artist key and saves a .proof file next to the finished image.",
  "card:Unfinished record": "Photoshop closed while a record was running. Continue it on the same document, or discard it.",
  "card:Settings": "How often snapshots are kept, how big they are, and which image the record ends with.",
  "gapS": "Snapshots are kept at most once per gap. Every step is still listed; the last change before a pause is always captured.",
  "maxPx": "Longest side of each snapshot. Snapshots never hold your full-size artwork.",
  "finishWith": "Export a PNG: Proof Lab saves a flattened PNG and the record ends with it. My own file: pick the image you exported yourself.",
  "saveTo": "Ask every time: a Save window for the image and the .proof file. My Proof Lab folder: both are saved straight into one folder you pick once, with the date in the name.",
  "saveFolder": "Picks the folder that \"My Proof Lab folder\" saves into. Proof Lab remembers it.",
  "card:AI use": "Say what AI did in this piece. You get wording to post and what each platform asks for, and your statement is signed into the record.",
  "aiMode": "Not stated: the record says nothing about AI. No AI used or Some AI used: your answer is signed into the record when you press Finish.",
  "aiRealistic": "Turn on when someone could mistake the AI part for a real photo, video or recording. Most platforms ask for a label only then.",
  "aiNote": "Added after the wording, for example the tools you used.",
  "ai.save": "Saves a text file with the wording and what YouTube, TikTok, Instagram, Facebook and Etsy ask for.",
  ...Object.fromEntries(AI.USES.map((u) => ["ai_" + u.id, u.help])),
  "card:Artist key": "The key that signs your records. Its short ID shows on every record and process card.",
  "key.export": "Saves your key to a file so you can use it on another computer. Keep it private.",
  "key.import": "Uses a key you backed up earlier, so records from every computer carry the same artist ID.",
  "card:What a record shows": "What a process record can and cannot show.",
};
