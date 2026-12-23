# The small chat model

It guesses one of three labels from the start of a message, in English or Korean.
The question behind every label is: **whose thinking is in the message?**

- `mine` (I did it): you brought an attempt or an idea, or you want to understand something.
- `outsourced`: you asked for the finished thinking, wording or decision, with no attempt shown.
- `chore`: AI only looks up, converts or tidies something.

## Train it

    pip install -r training/requirements.txt
    python training/train.py

`letters.py` counts short letter patterns, `train.py` learns a weight for each one and writes
`src/model-data.js` (about 17 KB). `src/model.js` does the same counting in the extension.

## Files

- `examples.jsonl`: 602 made-up messages. `batch1` labels were corrected by hand; `batch2` ones
  follow the same rules but nobody has checked them.
- `rules.json`: which label each rule gives.
- `set-aside.jsonl`: messages whose label wasn't clear. Not used.
- `real/`: private, ignored by git. Never train on it.

## Should it replace the keywords?

Only if it wins on real messages. Put them in `training/real/messages.jsonl`, one per line:

    {"text": "...", "lang": "en", "label": "mine"}

Then run `node training/compare.mjs training/real/messages.jsonl`. The model has to get more right
in both languages, without calling more of people's own work Outsourced.

People see neither: Firsthand asks for the label (`labelChat()` in `src/classify.js`). If the model
wins, `TEXT_MODEL_ON` alone changes nothing they see; showing a guess again is a separate decision.
