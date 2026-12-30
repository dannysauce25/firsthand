import { test } from "node:test";
import assert from "node:assert/strict";
import { updateChats, applyUpdate, mergeChats } from "../src/store.js";

test("applyUpdate: set overwrites, setOnce fills once, inc adds", () => {
  let c = { key: "x" };
  c = applyUpdate(c, { set: { title: "A" }, setOnce: { firstMsg: "hi" }, inc: { msgCount: 1 } });
  c = applyUpdate(c, { set: { title: "B" }, setOnce: { firstMsg: "second" }, inc: { msgCount: 1, activeMs: 30 } });
  assert.deepEqual(c, { key: "x", title: "B", firstMsg: "hi", msgCount: 2, activeMs: 30 });
});

test("applyUpdate drops message text when storing it is off", () => {
  const c = applyUpdate({}, { setOnce: { firstMsg: "secret", firstSendAt: 6 } }, { storeFirstMsg: false });
  assert.equal(c.firstMsg, undefined);
  assert.equal(c.firstSendAt, 6);
});

test("mergeChats adds counters and keeps first values", () => {
  const m = mergeChats({ msgCount: 1, firstMsg: "hi", firstSendAt: 5 }, { msgCount: 2, title: "T" });
  assert.deepEqual(m, { msgCount: 3, title: "T", firstMsg: "hi", firstSendAt: 5 });
});

test("one failed write is reported, and later writes still save", async (t) => {
  const saved = { chats: {} };
  let failNext = true;
  const before = globalThis.chrome;
  t.after(() => { globalThis.chrome = before; });
  globalThis.chrome = { storage: { local: {
    get: async () => ({ chats: saved.chats }),
    set: async ({ chats }) => {
      if (failNext) { failNext = false; throw new Error("disk full"); }
      saved.chats = chats;
    },
  } } };
  await assert.rejects(updateChats((c) => ({ ...c, a: { key: "a" } })), /disk full/);
  await updateChats((c) => ({ ...c, b: { key: "b" } }));
  assert.deepEqual(saved.chats, { b: { key: "b" } });
});
