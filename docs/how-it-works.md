# How Firsthand works

The [README](../README.md) covers why Firsthand exists and what testing it showed. This page has the details.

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

The guessing code (`classify()` and `src/model.js`) stays in the repo for measuring. Nobody using
Firsthand sees its output. See [`training/README.md`](../training/README.md).

## The water temperature

The temperature estimates one probability: when a task you care about comes up, how often do you hand
it to AI without a first try?

    a = 0.6 + sum(r × m × handed over)     r = 2^(-days ago / 7)
    b = 1.4 + sum(r × m × kept)            m = 1 for a keep-list skill, 0.3 otherwise
    temperature = 100 × a / (a + b)

This is the mean of a Beta distribution updated with weighted counts, where old evidence fades.

- **Chores aren't counted**, so asking for more of them can't cool the water.
- **One chat can't read 100°.** The starting guess is 30°, worth two chats, and the popup says
  "Warming up" until there is enough evidence.
- **It's a rate, not an amount.** Ten chats a day and one chat a day can read the same.
- **With no new labels, it drifts back toward 30°.** That means "less is known now", not "you improved".

Treating each task as a choice between doing it yourself and handing it over follows research on
cognitive offloading (Risko & Gilbert, 2016, *Trends in Cognitive Sciences*). The half-life, the 0.3,
the starting guess and the "Warming up" threshold are all first guesses, in `src/temperature.js`. The
0.3 is a value judgment that no study can settle.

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
| `src/look.js`, `shared/card.js`, `shared/look/` | The flea market look: which version today, the weekly card and popup art, the pictures |
| `popup/`, `report/`, `options/` | The three pages |
| `tests/` | `npm test`: unit tests (Node 20+, no installs). `npm run test:e2e`: loads the real extension in Chromium against stand-in ChatGPT, Claude, Gemini and Grok pages (needs Playwright) |

## Known limits

- Capture has been checked on the live ChatGPT, Claude and Gemini sites. Grok has only been tested
  against a stand-in page. A site redesign can break capture; the popup then says it can't find the
  message box.
- Only chats where you send a message in this browser are counted. Phone apps and other browsers
  are invisible, so treat the numbers as a lower bound.
- Titles appear a few seconds after the first message; if you close the tab instantly, the chat may
  have no title.
- Which skill a chat was about comes from your keep-list keywords and can be wrong. Edit them in Settings.
