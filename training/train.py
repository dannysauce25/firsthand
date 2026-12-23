"""Trains the small chat classifier and writes it to src/model-data.js.

    pip install -r training/requirements.txt
    python training/train.py

It first prints how well the model does on messages it hasn't seen, then trains
on everything and saves the result.
"""
import base64
import json
import pathlib
import sys

import numpy as np
from scipy.sparse import csr_matrix
from sklearn.linear_model import LogisticRegression

from letters import SIZE, vector

HERE = pathlib.Path(__file__).parent
LABELS = ["chore", "mine", "outsourced"]  # alphabetical, the order scikit-learn uses


def load():
    """The made-up messages, then the published ones. rules.json turns each rule into a label;
    a message that fits no rule carries its own."""
    rules = json.loads((HERE / "rules.json").read_text(encoding="utf-8"))
    rows = []
    for name in ("examples.jsonl", "web-examples.jsonl"):
        lines = (HERE / name).read_text(encoding="utf-8").strip().split("\n")
        rows += [json.loads(line) for line in lines]
    return [{**r, "label": rules[r["rule"]] if r["rule"] else r["label"]} for r in rows]


def numbers(rows):
    return csr_matrix(np.array([vector(r["text"], r.get("chars")) for r in rows]))


def fit(rows):
    X = numbers(rows)
    y = [r["label"] for r in rows]
    # alpha pulls the weights toward zero, so rare patterns can't dominate.
    # "balanced" stops the biggest label from winning just by being common.
    model = LogisticRegression(alpha=0.3, class_weight="balanced", max_iter=1000)
    return model.fit(X, y)


def report(model, rows):
    for lang in ("en", "ko"):
        mine = [r for r in rows if r["lang"] == lang]
        guesses = model.predict(numbers(mine))
        right = sum(g == r["label"] for g, r in zip(guesses, mine))
        own = [g for g, r in zip(guesses, mine) if r["label"] == "mine"]
        print(f"{lang}: {right} of {len(mine)} right; "
              f"own work called Outsourced: {sum(g == 'outsourced' for g in own)} of {len(own)}")


SAMPLES = ["Is step 3 of my proof valid?", "write my essay on Kant", "이 문단 맞춤법만 고쳐줘 ㅋㅋ", "",
           "caf\u00e9 cafe\u0301 \U0001F438 hi", "Line one\nline\ttwo  double", "긴 글 " * 200]


def save_samples(path):
    """Python's answers for a few messages, so a test can check the extension gives the same."""
    text = (HERE.parent / "src" / "model-data.js").read_text(encoding="utf-8")
    data = json.loads(text[text.index("{") : text.rindex("}") + 1])
    small = np.frombuffer(base64.b64decode(data["weights"]), np.int8).reshape(len(LABELS), -1)
    out = []
    for sample in SAMPLES:
        scores = small @ vector(sample) * data["scale"] + data["bias"]
        odds = np.exp(scores - scores.max())
        probs = {k: round(float(p), 6) for k, p in zip(LABELS, odds / odds.sum())}
        out.append({"text": sample, "probs": probs})
    path.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")


def save(model, path):
    """Store each weight as one byte (-127 to 127) and one shared scale."""
    assert list(model.classes_) == LABELS
    scale = np.abs(model.coef_).max() / 127
    small = np.round(model.coef_ / scale).astype(np.int8)
    data = {
        "size": SIZE,
        "labels": LABELS,
        "bias": [round(float(b), 5) for b in model.intercept_],
        "scale": float(scale),
        "weights": base64.b64encode(small.tobytes()).decode(),
    }
    path.write_text("// Made by training/train.py. Don't edit by hand.\n"
                    f"export default {json.dumps(data)};\n", encoding="utf-8")


if __name__ == "__main__":
    rows = load()
    checked = [r for r in rows if r["source"] == "batch1"]  # labels a person corrected
    drafted = [r for r in rows if r["source"] != "batch1"]
    print("Trained on everything else, tested on the hand-corrected batch 1:")
    trial = fit(drafted)
    report(trial, checked)
    if "--trial" in sys.argv:  # save the held-out model somewhere else, for experiments
        save(trial, pathlib.Path(sys.argv[sys.argv.index("--trial") + 1]))
    else:
        save(fit(rows), HERE.parent / "src" / "model-data.js")
        save_samples(HERE.parent / "tests" / "fixtures" / "model-parity.json")
        print(f"Trained on all {len(rows)} and saved src/model-data.js")
