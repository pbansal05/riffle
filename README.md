# Riffle ♠

**Can a camera improve a next-card prediction?** With a known deck and one riffle, each card you turn over tells you something about the two packets. I built a model that also watches the cards fall, then tested what that video adds.

[Try the 2.5 replay](https://pbansal05.github.io/riffle/vision25.html) · [Python source, traces and tests](riffle25.py) · [Blackjack lab](https://pbansal05.github.io/riffle/blackjack.html)

The replay draws a schematic from recorded event times. Pick a trial and step through the deal to see how the odds change. The model knows the starting order, split and packet sides. It sees each dealt card only after making its prediction.

**Research preview 2.5.** On three previously seen clean shuffles, the opening-run model and the same model with video both earned 105 of 153 exact-card hits. Video improved mean log loss by 0.016 bits per prediction. The evidence is too limited to establish a camera advantage.

| Sequential model | Hits | Credit | Bits per draw ↓ |
|---|---:|---:|---:|
| Remaining packet counts | 82 | 53.6% | 0.98512 |
| Opening run | 105 | 68.6% | 0.86181 |
| Run + fixed regions (2.3) | 107 | 69.9% | 0.84826 |
| Run + edge tracking (2.4) | 104 | 68.0% | 0.84637 |
| Run + grid (2.5) | 105 | 68.6% | 0.84581 |

The fixed detector led on hits. Differences between camera methods are small. Each prediction is made before revealing that card. The final forced card is excluded. Ties split credit. Log loss is the mean of −log₂ P(actual), which penalizes confident errors. The independent unit is a shuffle. The 153 draws are dependent, and the recordings share a shuffler and deck history. All outcomes informed development. These results cannot establish performance on new shuffles, multiple passes, cuts, or casino games.

## Reproduce

Use Python 3.12 in a virtual environment. The script contains the four trial records. Run it from a writable folder. The benchmark replaces draws.csv beside the script.

```sh
python -m pip install numpy==2.3.5 scipy==1.17.0
python riffle25.py test
python riffle25.py bench
```

The output lists clean trials 07, 08 and 10 together, then stress trial 09 separately. The model names in table order are counts, run, legacy, moving and labels.

The benchmark rebuilds draws.csv from saved event streams, then compares the correct video assignment to all six permutations and circularly shifts the event sequence within each deal. The real assignment ranked **second of six**. Rotations matched or beat the original in 1/35, 9/53 and 4/28 cases. Dropping any single clean trial left a positive total log-loss improvement of 0.50 to 2.36 bits over Run. These are descriptive controls. No test set remained untouched. Original private footage is required to rerun pixel extraction.

Trial 09 had a five-card prefix reversal. It is a separate recovery exercise. The grid earned 38/51 with 1.057 bits per card versus 30.5/51 at 1.102 for Run. Seeing this reversal influenced the recovery logic.

## How it works

1. A person supplies packet membership, orientation and the release window. The camera never reads faces automatically. On 910 × 512 grayscale frames, each side has 20 tiles between rows 250 and 409. A crossing must brighten relative to both earlier and later frames at a lag of one to three frames. Average the three strongest tiles. Require a peak of at least five spaced at least three frames apart. Suppress weak echoes below 40% of the recent maximum over eight preceding frames and the current frame.
2. Reverse the events into deal order. Simultaneous pairs become two unknown-side observations (code 2), preserving their positions without forcing left or right first. This approximation loses the constraint of one event per side. Empty, one-sided and over-100-event streams disable camera advice. A detected flash may represent motion, an individual card or several cards.
3. The Alignment class sums possible event alignments by dynamic programming. State consists of both remaining packet counts and the next event index. Prior side probability equals that packet's remaining fraction. A card can emit zero, one or two labels with probabilities 0.20, 0.76 and 0.04. Label reliability is 0.85. Extra noise events continue with probability 0.05. Unknown labels give equal side likelihood. Reveals update the forward distribution. Future deals are never passed to Predictor.
4. The Run baseline repeats the opening side with 80% probability until the first switch, then uses packet proportions. The camera starts at 25% and updates by Bayes' rule on revealed sides. Both branches share the opening rule after draw one until the switch. All parameters are experimental. Within each packet, 0.2% is uniform and 2% goes to positions two through six when available. The remainder goes to the head. A surprise within the first six reverses the skipped prefix. Deeper surprises remove just the revealed card.
5. The replay sums the probabilities of tens and face cards for a blackjack example. The comparison uses their exact remaining fraction. A Hi-Lo running count adds no new observation once all revealed identities are known. There is no betting strategy or profit estimate.

## Camera checks and limits

Seven source clips supplied eight windows. The four scored windows use IMG_0951, 0959, 0960 and 0961. Window indices are inclusive, with 07 relative to the decoded segment. Events store frame offset, side (0 left, 1 right), strength and tile center x and y. The release detector swapped sides and reflected tile centers on all eight horizontally mirrored windows. This checks symmetry, not correctness.

Additional private calibration windows cover IMG_0956 at 11.5–17.6 s, 0957 at 15–19.95 and 26–33 s, and 0958 at 10.5–27.5 s. The grid returned 6, 9, 10 and 13 candidates respectively. On 0958 the first ten were left-side events. Three more occurred around closing at frames 1963–1970. The old moving region missed most of the lower crossings. Ten reported drops do not identify their exact frames.

The separate brightness-width diagnostic picked the opening side on all four trials, including three right starts. Scaling initial packet size by the ratio of late to initial bright width predicted 15, 18, 21 and 14 cards against observed runs of 8, 12, 5 and 9. Tilt, fingers and glare affect width. This feature is excluded from predictions. Speed-dependent miss rates also remain uncalibrated.

## Optional blind pilot

No new recording is needed for the demo. A single continuous recording can contain multiple shuffles. Use a fixed front view like the development clips, bright even lighting and 120 fps if possible. Keep both inner corners visible. Record the exact starting order and split. Preserve packet order, do one riffle without cutting and stop before revealing the result. For a sequence of trials, keep the deals in a separate record hidden from the evaluator. Select and lock each window before looking at its deal. Treat successive shuffles as related. Use distinct non-overlapping windows with an attempt log. Two or three shuffles can uncover failures but cannot establish general accuracy.

With FFmpeg installed, use a top-first, whitespace-separated deck.txt with codes AS through KC and T for ten. Supply the bottom card of the original top packet, its screen side and zero-based inclusive frames. An example for the Trial 10 setup follows.

```sh
python riffle25.py freeze IMG_0961.mov 1690 1960 deck.txt QS left lock.json
python riffle25.py score lock.json RECORD_SHA256 deal.txt
```

Replace RECORD_SHA256 with the printed lock digest. Timestamp the digest independently before scoring. The digest detects later changes and cannot prove timing alone. A partial deal prints next picks. A complete deal prints hits and mean bits. The CLI calls the grid branch moving. Keep failed attempts and abstentions. Include left and right finishes. Compare against Run and wrong-video controls at the shuffle level. Do not tune on a new evaluation set.

---

## Earlier experiments with mixed shuffles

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
