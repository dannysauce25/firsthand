// demo.js — a made-up example week, shown only during the first-time tour.
// Yesterday's chats have no label, so the tour can show the check-in.
// Never saved to storage. Pure, so the tour always looks the same.

export const DEMO_SETTINGS = {
  keepList: [
    { name: "Essay writing", keywords: ["essay", "thesis", "intro", "paragraph", "에세이", "서론", "논지"] },
    { name: "Coding", keywords: ["python", "bug", "function", "recursion", "code", "파이썬", "버그", "재귀", "코드"] },
    { name: "Math", keywords: ["proof", "lemma", "integral", "prove", "증명", "보조정리", "적분"] },
  ],
  noticeTime: "09:00", storeFirstMsg: true, deferEnabled: false, onboarded: true,
};

/** The example settings, listening for chats in the tour's language. */
export function demoSettings(lang = "en") {
  return { ...DEMO_SETTINGS, chatLangs: lang === "ko" ? ["ko", "en"] : ["en"] };
}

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

// The same example week, in Korean.
const SAMPLES_KO = [
  ["에세이 서론 도움", "도시 열섬 에세이 서론 써줘", 900, 4000],
  ["내 논지가 약한 이유", "내 에세이 논지가 왜 약한지 설명해줘", 0, 240000],
  ["참고문헌 정리", "이 참고문헌을 표로 만들어줘", 600, 20000],
  ["파이썬 버그 수정", "이 파이썬 버그 고쳐줘", 1200, 6000],
  ["재귀 질문", "내 재귀 함수는 왜 안 멈출까?", 0, 300000],
  ["보조정리 증명", "이 보조정리 증명해줘", 300, 9000],
  ["페루의 수도", "페루 수도", 0, 3000],
  ["적분 풀이 검토", "내 적분 풀이 어디가 틀렸어?", 0, 420000],
];

// How the example person labelled each sample, in the same order.
const LABELS = ["offload", "augment", "delegate", "offload", "augment", "offload", "delegate", "augment"];

/** About 20 chats spread over the 7 days before `now`. */
export function demoChats(now, lang = "en") {
  const samples = lang === "ko" ? SAMPLES_KO : SAMPLES;
  const day = 864e5;
  const chats = {};
  for (let i = 0; i < 20; i++) {
    const [title, firstMsg, paste, think] = samples[i % samples.length];
    const t = now - (i % 7) * day - 3600e3 * (1 + (i % 4));
    const key = `chatgpt:demo-${i}`;
    chats[key] = {
      key, site: i % 3 ? "chatgpt" : "claude", title, firstMsg, firstMsgLen: firstMsg.length,
      firstSendAt: t, lastSendAt: t + 9 * 60e3, thinkMs: think, firstPasteChars: paste,
      ...(i % 7 === 1 ? {} : { self: { override: LABELS[i % samples.length], at: t } }),
      msgCount: 2 + ((i * 5) % 9), activeMs: (4 + ((i * 7) % 22)) * 60e3,
    };
  }
  return chats;
}
