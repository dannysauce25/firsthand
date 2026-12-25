# Firsthand

**A Chrome extension that helps you notice which thinking you hand to AI, so you can decide which to keep.**

It works on ChatGPT, Claude, Gemini and Grok, in English and Korean. Everything it saves stays on your computer.

![The weekly page: a cartoon frog in a pot of warm water at 56 degrees, with the week's skills and time spent with AI (example data)](store/screenshots/1-weekly.png)

## The problem

[Gradual disempowerment](https://arxiv.org/abs/2501.16946) (Kulveit et al., 2025) is the worry that
people lose influence over the systems they depend on through many small handovers to AI, without any
sudden takeover. It is mostly discussed at the level of economies, cultures and states.

Some of those handovers are personal, and hard to see from the inside:

- In a study of 1.5 million Claude conversations, severe disempowerment potential was rare, but
  conversations flagged as moderate or severe got *more* thumbs-ups than average
  ([Sharma et al., 2026](https://arxiv.org/abs/2601.19062)).
- High-school students given plain GPT-4 did 48% better on practice problems, then 17% worse than
  students who never had it once it was taken away
  ([Bastani et al., 2025](https://papers.ssrn.com/abstract=4895486)).

If it feels good while it happens, people need a way to look back. Firsthand is one attempt at that,
for one person's daily habits.

## What it does

1. You pick up to three skills you want to keep, such as essay writing or coding.
2. Each morning it shows up to five of yesterday's AI chats and asks **"Who did the thinking?"** You tap
   *I did it*, *Outsourced* or *Chore*.
3. Your answers set the temperature of the water a cartoon frog is sitting in. Handing over the skills
   you chose to keep warms it. Chores don't count.

It never blocks you or tells you AI use is bad. An optional note, off by default, suggests trying for
two minutes first.

## What testing showed

The first version guessed the labels with keyword rules. A small text model (about 17 KB, English and
Korean) was then trained to do better. Both were tested on 66 real messages from the public
[WildChat](https://huggingface.co/datasets/allenai/WildChat-1M) dataset that the model hadn't seen,
labelled by hand, with the model fixed beforehand:

| | Keywords | Model |
|---|---|---|
| Right, English | 9 of 29 | 20 of 29 |
| Right, Korean | 7 of 37 | 17 of 37 |
| **Right, both** | **16 of 66 (24%)** | **37 of 66 (56%)** |
| People's own work called "Outsourced" | 17 of 25 | 5 of 25 |

The model clearly beat the keywords, and it still wasn't good enough. Always giving the most common
label would get 38%. So neither is used: **Firsthand asks, and shows no suggestion.** A wrong guess
would nudge people toward a wrong picture of themselves, and stopping to judge your own chat is the
reflection the tool is for.

This was a small test with one person's labels. Another 14 messages were left out because the label
wasn't clear from the text, which suggests that who did the thinking often can't be read from a message.

## What isn't known yet

- **Whether it helps.** No user study has been run. A pilot should check whether people keep using it,
  whether the temperature is stable when habits are, and whether it tracks anything beyond self-report.
- **Whether the temperature means anything.** It is a recency-weighted estimate of how often you hand
  over tasks you care about. Its constants are first guesses, and there is no evidence yet linking
  this kind of ratio to losing a skill.
- **Who it misses.** It sees only chats in one browser, and only people who already want to look.

## Privacy

Firsthand makes no network requests and never reads the AI's replies. It saves nothing until you say
yes, deletes message text after 60 days, and doesn't run in incognito windows. Its data isn't
encrypted, so anyone who can use your Chrome profile can see it.
[The full list of what it saves](docs/how-it-works.md#what-it-captures-per-chat).

## Try it

The Chrome Web Store version isn't out yet. To run it from here:

1. Press **Code → Download ZIP** above and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the unzipped folder, the one with `manifest.json` in it.

Tests: `npm test` (Node 20+, nothing to install).
[How it works, the temperature formula and the code map](docs/how-it-works.md).

## How it was built

Claude, an AI model made by Anthropic, wrote the code and drafted this page. The idea, the direction
and the product decisions are Daniel's, including what counts as your own thinking and not showing
guesses. Daniel also labelled the test messages. The
[pull requests](https://github.com/dannysauce25/firsthand/pulls?q=is%3Apr+is%3Aclosed) show how it
changed along the way.

## Licence and credits

The code is under the [MIT licence](LICENSE). These parts keep their own:

- The model was trained partly on 364 messages from [WildChat-1M](https://huggingface.co/datasets/allenai/WildChat-1M)
  by the Allen Institute for AI, under the
  [ODC-BY licence](https://opendatacommons.org/licenses/by/1-0/). 350 of them are in this repo.
  [Details](training/README.md).
- The handwriting font is [Gaegu](shared/fonts/OFL-gaegu.txt), under the SIL Open Font License.

Firsthand is independent and not affiliated with OpenAI, Anthropic, Google or xAI.
