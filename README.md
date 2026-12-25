# Firsthand

A Chrome extension that notices how you use ChatGPT, Claude, Gemini and Grok, asks you with one tap whether
each of yesterday's chats was **I did it**, **Outsourced** or **Chore** (5 at most), and shows the frog's
water temperature. Cooler is better.

**Nothing leaves your computer.** The extension makes no network requests. It reads only what you
type, never the AI's replies.

## Install (about 2 minutes)

1. Unzip `firsthand-v0.1.zip` somewhere you won't delete it.
2. In Chrome, open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the unzipped `firsthand` folder.
5. A 30-second tour opens over an example week (skip it any time). Then pick up to 3 skills for your keep-list.
6. Pin the frog icon (puzzle-piece menu → pin).

Then use ChatGPT, Claude, Gemini or Grok as usual. After your first message, click the frog icon: it
should say it is watching this tab. **If it says it can't find the message box, capture is broken on that site.**
Tell whoever gave you the extension, and include the site name.

## What it captures, per chat

Site, chat address, title, your first message (first 500 characters; can be turned off in Settings),
when you sent messages and how many, how long you used the chat, and the label you gave it.

## Privacy and security

Firsthand sits next to private conversations, so it is built to read as little as possible and keep it
safe:

- **No network at all.** No servers, no analytics. The pages' security policy blocks network requests
  (`connect-src 'self'`), and the extension asks for no website access beyond the four chat sites.
- **Only your message box.** It reads the site's own message box when you press send, nothing else on
  the page: not the AI's replies, not custom instructions or other text boxes. Fake key presses made by
  a page script are ignored. Pasting and copying are not tracked.
- **Text is deleted after 60 days.** Your first message (first 500 characters, can be turned off) and
  chat titles are removed after 60 days. Counts and times stay.
- **Checked before saving.** Chat tabs can only report observations, and every field is checked for
  type and size. Only Firsthand's own pages can save check-in answers, change settings or delete data.
- **Never in incognito.** The extension can't be turned on in incognito windows.
- **The shareable image** shows skill names and totals only, never chat titles or messages.
- **What it can't protect against:** anyone who can use your Chrome profile can open the report. Data
  sits in Chrome's local extension storage, which is not encrypted. Use Delete everything in Settings
  before handing over the computer.

## Labels come from you

Firsthand doesn't guess how a chat went. It asks "Who did the thinking?" about up to 5 of yesterday's
chats, and you pick **I did it**, **Outsourced** or **Chore** with one tap. You can also label any chat
from the weekly page. Chats matching your "fine to outsource" list count as Chore on their own.
Chats with no label don't move the temperature. Your keep-list keywords decide which skill a chat
was about.

The guessing code (`classify()` and `src/model.js`) stays for measuring: on 40 real messages the
keywords got 16 right, too few to show anyone. It also reads signals Firsthand no longer saves (think
time, paste and copy counts), so it has to work from the message alone.

Water temperature is a recency-weighted handover rate: of the recent times a task you care about
came up, the share you handed to AI without a first try (offload, reflex, defer) rather than kept
(augment). Chores (delegate) and chats without a label are not counted. Each chat counts by its age (half-life 7 days) and
by whether it touched your keep-list (1) or not (0.3). A weak prior (30°) and a "warming up" state
stop a single chat from reading 100°. Constants are in `src/temperature.js`; they are first guesses. Design doc with the math and the research behind
it: https://claude.ai/artifact/T2e1prHiDza9wPBh4KKRkm

## For developers

No build step. Plain JavaScript; edit a file, then press the reload arrow on `chrome://extensions`.

| File | What it does |
|---|---|
| `manifest.json` | Tells Chrome what the extension is and which sites it runs on |
| `src/sites.js` | **The only site-specific code.** Fix this when a site redesign breaks capture |
| `src/content.js` | Runs in chat tabs; watches the message box and time in use |
| `src/background.js` | Saves data, morning notice, toolbar badge |
| `src/store.js` | Reading and writing local storage |
| `src/classify.js` | Your labels, skill matching, and the guessing rules nobody sees (pure, tested) |
| `src/model.js` | A small text model (English and Korean) that can replace the keyword rules. Off until it wins on real messages |
| `training/` | Example messages, the Python training script and the real-message test for that model |
| `src/temperature.js` | Temperature, daily and weekly summaries, notice text (pure, tested) |
| `shared/` | Styles, the check-in component, small helpers |
| `popup/`, `report/`, `options/` | The three pages |
| `tests/` | `npm test`: unit tests (Node 20+, no installs). `npm run test:e2e`: loads the real extension in Chromium against stand-in ChatGPT, Claude, Gemini and Grok pages (needs Playwright) |

## Known limits of v0.1

- Tested end to end in Chrome against stand-in pages shaped like ChatGPT, Claude, Gemini and Grok, **not yet on
  the live sites**. The first real-world check is the popup's "Watching this tab" line.
- Only chats where you send a message in this browser are counted. Phone apps and other browsers
  are invisible, so treat the numbers as a lower bound.
- Titles appear a few seconds after the first message; if you close the tab instantly, the chat may
  have no title.
- Which skill a chat was about comes from your keep-list keywords and can be wrong. Edit them in Settings.
