# Riffle ♠

**How much order survives a shuffle?** I recorded two mixed shuffles and compared a fixed video forecast with a simple rule that learns from each card as it's dealt.

[Play the interactive replay](https://pbansal05.github.io/riffle/) · [Read the scoring code and trial data](replay.js)

| Exact hits | Trial 3 · exploratory | Trial 4 · rule fixed before reveal |
| --- | ---: | ---: |
| Fixed video forecast | 1/52 | 1/52 |
| Next undealt successor | 29/52 | 29/52 |
| First half only | 13/26 | 12/26 |
| Excluding the forced last card | 28/51 | 28/51 |
| Cyclic two-packet comparison | 24/52 | 23/52 |
| Expected hits from random remaining cards | 4.54 | 4.54 |

## Try card 36 in Trial 4

After 6♣, the rule wraps to the start of the known original deck, skips the already dealt 7♠ and calls 7♦. That hit is part of an eight-card streak. In this shuffle, 26 of the original 51 neighboring pairs stayed together in order.

## Reproduce the experiment

Download the repo and open index.html in a browser. Run **node --test** with Node 22+ for score checks and a test that changes future cards while keeping earlier predictions fixed. No dependencies or user recordings required.

- **Successor** starts with the first blind guess. Each subsequent guess follows the latest reveal in the original circular order, skipping dealt cards.
- **Two packets** splits the original deck into halves and advances each half past its own latest reveal. Guess from the longer remaining half, breaking ties in favor of the first. This comparison was added after both trials.
- **Random** guesses uniformly from unseen cards. The expected hit count is the sum of 1/N over remaining deck sizes, about 0.68 through halfway and 4.54 overall. The chart computes pointwise 95% ranges by convolving Bernoulli guesses. A fixed list averages one hit against a uniform random permutation.

## What the results mean

Trial 3 informed the rule. Trial 4 tested it on one more shuffle by the same person, starting with Trial 3's result reversed. Each adaptive prediction requires the known starting order and every preceding reveal. A video-based list was fixed before each final layout was seen. Its only hit in each trial was a bottom card exposed during handling. This project replays the transcribed predictions, not the original video processing. It establishes neither general camera accuracy nor a betting advantage.

## Next experiment

Freeze both rules for 20 fresh shuffles across different people and riffle counts. Include uniform controls, retain every attempt and compare paired differences by shuffle. Track the first half separately to isolate the effect of deck depletion.
