// demo.js — a made-up example week, shown only during the first-time tour.
// Never saved to storage. Pure, so the tour always looks the same.

export const DEMO_SETTINGS = {
  keepList: [
    { name: "Essay writing", keywords: ["essay", "thesis", "intro", "paragraph"] },
    { name: "Coding", keywords: ["python", "bug", "function", "recursion", "code"] },
    { name: "Math", keywords: ["proof", "lemma", "integral", "prove"] },
  ],
  noticeTime: "09:00", storeFirstMsg: true, deferEnabled: false, onboarded: true,
};

const SAMPLES = [
  ["Essay intro help", "write my essay intro about urban heat", 900, 4000],
  ["Why is my thesis weak?", "explain why my essay thesis feels weak", 0, 240000],
  ["Format references", "format these references as a table", 600, 20000],
  ["Fix my python bug", "fix this python bug for me", 1200, 6000],
  ["Recursion question", "why does my recursion never stop?", 0, 300000],
  ["Lemma proof", "prove this lemma for me", 300, 9000],
  ["Capital of Peru", "capital of peru", 0, 3000],
  ["Check my integral", "check my integral, where did i go wrong", 0, 420000],
];

/** About 20 chats spread over the 7 days before `now`. */
export function demoChats(now) {
  const day = 864e5;
  const chats = {};
  for (let i = 0; i < 20; i++) {
    const [title, firstMsg, paste, think] = SAMPLES[i % SAMPLES.length];
    const t = now - (i % 7) * day - 3600e3 * (1 + (i % 4));
    const key = `chatgpt:demo-${i}`;
    chats[key] = {
      key, site: i % 3 ? "chatgpt" : "claude", title, firstMsg, firstMsgLen: firstMsg.length,
      firstSendAt: t, lastSendAt: t + 9 * 60e3, thinkMs: think, firstPasteChars: paste,
      msgCount: 2 + ((i * 5) % 9), activeMs: (4 + ((i * 7) % 22)) * 60e3, wordsTyped: 60 + ((i * 41) % 260),
    };
  }
  return chats;
}
