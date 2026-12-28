# Riffle ♠

**How much order survives a shuffle?** I filmed two mixed shuffles of a known deck. A fixed forecast from the footage got one position right in each trial, the exposed bottom card. When I replayed each deal one card at a time, a simple rule using the original order and every preceding reveal got **29 of 52** right each time.

[Play the interactive replay](https://pbansal05.github.io/riffle/) · [Read the scoring code and trial data](replay.js)

| Exact hits | Trial 3 · exploratory | Trial 4 · rule fixed before reveal |
| --- | ---: | ---: |
| Fixed video forecast | 1/52 | 1/52 |
| Next undealt successor | 29/52 | 29/52 |
| Successor, first half only | 13/26 | 12/26 |
| Successor, excluding the forced last card | 28/51 | 28/51 |
| Cyclic two-packet comparison | 24/52 | 23/52 |
| Expected hits from random remaining cards | 4.54 | 4.54 |

Each hit requires both rank and suit. The fixed and adaptive forecasts have different inputs. The video list gets no updates. Excluding the exposed bottom card, it scored **0/51** in each trial. The successor rule updates after every reveal, so its last card is guaranteed.

## Try card 36 in Trial 4

After 6♣, the rule wraps to the start of the known original deck, skips the already dealt 7♠ and calls 7♦. It gets cards 33–40 right, then misses at 41 by guessing 3♠ when 8♥ turns up. In this shuffle, 26 of the original 51 neighboring pairs stayed together in order.

## Reproduce the experiment

Download the repo and open index.html in a browser. Run **node --test** with Node 22+ for score checks and a test that changes future cards while keeping earlier predictions fixed. No dependencies or user recordings required.

- **Successor** starts with the first blind guess. Each subsequent guess follows the latest reveal in the original circular order, skipping dealt cards.
- **Two packets** splits the original deck into halves and advances each half past its own latest reveal. Guess from the longer remaining half, breaking ties in favor of the first. This comparison was added after both trials.
- **Random** guesses uniformly from unseen cards. The expected hit count is the sum of 1/N over remaining deck sizes, about 0.68 through halfway and 4.54 overall. The shaded 95% range describes random guesses at each step. It says nothing about variation across shufflers. A fixed list averages one hit against a uniform random permutation.

## What the results mean

I chose the successor rule after seeing Trial 3 and kept it fixed for Trial 4. The same person shuffled again, starting with Trial 3's result reversed. That gives one follow-up trial. The code can verify which reveals a prediction used. It cannot independently establish when the rule was chosen.

The replay scores transcribed layouts and fixed forecasts. The two mixed shuffles provide no estimate of camera accuracy, performance on other shufflers or a betting advantage.

## What you can try

- **Home games.** Record the starting order, shuffle, then deal face up. Count how many of the 51 original neighboring pairs stay together in order. Compare one riffle with several. A low score only means this check found little structure.
- **[Prediction lab](https://pbansal05.github.io/riffle/lab.html).** For a single tabletop riffle, record which packet each card fell from. Leave uncertain releases as `?`, lock a forecast before the reveal and export the log. Try removing marks to see how uncertainty changes.
- **[Blackjack practice](https://pbansal05.github.io/riffle/blackjack.html).** Load the example and switch between Random deck and Tracked riffle. Keep 10♠ and 6♥ against 10♦ with dealer blackjack ruled out. The Hi-Lo running count stays at −1. Estimated bust risk changes from 59.1% to 25% because the synthetic packet record changes which draws are likely. Hi-Lo summarizes the exposed cards. Adding it as independent evidence would count those cards twice.

Both labs start with synthetic examples and are separate from the filmed trials. The blackjack exercise models one deck, one player and a hidden dealer card. It compares hit and stand by win probability only. It omits payouts, splits, doubling and surrender.

## Next experiment

Save a dated copy of both rules before collecting data. Run them for 20 fresh shuffles across different people and riffle counts. Include uniform controls, retain every attempt and compare paired differences by shuffle. Track the first half separately to isolate the effect of deck depletion.
