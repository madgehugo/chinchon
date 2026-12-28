/* =========================================================
   tools/train/solve.c: what is every hand worth? (for the "planner" strategy)
   ---------------------------------------------------------
   Works out the value of EVERY 7-card hand on every turn of a round, by dynamic
   programming, and writes a sample of them for fit.py. See README.md in this folder.
   Written in C because it does tens of billions of table look-ups; it is only needed to
   remake hand_values.js, never to play.

   Build and run (NV = numbers per suit: 10 for the 40-card deck, 12 for the 48-card deck):
       clang -O3 -march=native -DNV=10 -o solve40 solve.c -lm
       ./solve40 <players> <others> <offer> <passes> <out>
     others   how much the others' points count (1 = as much as mine)
     offer    0..1: how strongly to believe the measured odds of the offered card
     passes   how often to measure rounds and solve again
     out      writes <out>.txt (the round's constants) and <out>.bin (sampled hand values)

   With --abuela after these, it works out the values for La Abuela instead (run.js, ROGUELIKE.md):
   two players, of whom player 0 closes by La Abuela's rules and player 1 is you, playing `finish`.
     --abuela plain     you play by the usual rules
     --abuela charms    in every round you own 5 of the 8 charms, as at table 6 (all but Round Trip
                        and Second Look are played here)
     --waits            La Abuela closes only when the values say it beats playing on (else: whenever allowed)

   It repeats two steps:
     1. MEASURE: simulate rounds and note how likely it is that somebody closes after my
        turn t, and what everybody then holds. Pass 1 uses the `finish` strategy, later
        passes the planner from the pass before.
     2. SOLVE: with those numbers, go backwards from the last turn (see solve()).

   A hand is a 64-bit number with one bit per card: card = suit * NV + rank.
   ========================================================= */
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifndef NV
#define NV 10
#endif
#define CARDS   (4 * NV)
#define ALL     ((1ull << CARDS) - 1)
#define SUIT    ((1ull << NV) - 1)
#define TURNS   12            /* own turns covered (PLANNED_TURNS + 1 in ai.js) */
#define THREADS 8
#define CHINCHON 200          /* marks a Chinchón in the points table */
#define CHINCHON_VALUE 30.0   /* what it is worth here, in points */
#define ROUNDS  400000        /* simulated rounds per measurement */
#define SAMPLES 6000000       /* hand values written for fit.py */
#define RESHUFFLES 2

typedef uint64_t Hand;
typedef uint32_t u32;

static inline int lowest(Hand h) { return __builtin_ctzll(h); }
static inline int count(Hand h)  { return __builtin_popcountll(h); }
#define EACH_CARD(c, h) for (Hand m_##c = (h), c; m_##c && (c = lowest(m_##c), 1); m_##c &= m_##c - 1)

static int rankOf(int card)   { return card % NV; }
static int pointsOfCard(int card) {
  int r = rankOf(card);
  return r >= NV - 3 ? 10 : r + 1;       /* the last three are the figures */
}

/* ---- The rules of each player (DEFAULT_RULES in rules.js; the same for everyone, unless --abuela) ---- */
typedef struct { int closeMax, freeClose, figure, early; double cleanClose, penalty; } Rules;
#define USUAL_INIT { 7, -1, 10, 0, -10, 0 }
static const Rules USUAL = USUAL_INIT, ABUELA = { 10, -1, 10, 0, -25, 0 };
static Rules rulesOf[4] = { USUAL_INIT, USUAL_INIT, USUAL_INIT, USUAL_INIT };
static int abuela, charmed, waits;       /* the options on the command line */

/* ---- Numbering the hands ----
   Every set of k cards gets its own number from 0 to choose(CARDS, k) - 1 (the
   "combinatorial number system"), so a table over all hands is a plain array. */
static u32 choose[CARDS + 1][10];
static u32 hands7, hands8;

static u32 numberOf(Hand h) {
  u32 n = 0; int k = 1;
  EACH_CARD(c, h) n += choose[c][k++];
  return n;
}
static Hand handNumber(u32 n, int k) {
  Hand h = 0;
  for (int c = CARDS - 1; k > 0; k--, c--) {
    while (choose[c][k] > n) c--;
    h |= 1ull << c;
    n -= choose[c][k];
  }
  return h;
}
/* The next hand of the same size, in order of its number (Gosper's hack) */
static inline Hand nextHand(Hand v) {
  Hand t = v | (v - 1);
  return (t + 1) | (((~t & -~t) - 1) >> (lowest(v) + 1));
}
/* The numbers of the 8 hands left by throwing each card of an 8-card hand */
static inline void throwEach(Hand h, int card[8], u32 left[8]) {
  int n = 0;
  EACH_CARD(c, h) card[n++] = c;
  u32 above[9]; above[8] = 0;
  for (int i = 7; i >= 0; i--) above[i] = above[i + 1] + choose[card[i]][i];
  u32 below = 0;
  for (int i = 0; i < 8; i++) { left[i] = below + above[i + 1]; below += choose[card[i]][i + 1]; }
}

/* ---- Running a job on all cores ---- */
typedef void (*Job)(int thread);
static void *runJob(void *a) { void **p = a; ((Job)p[0])((int)(intptr_t)p[1]); return NULL; }
static void onAllCores(Job job) {
  pthread_t id[THREADS]; void *arg[THREADS][2];
  for (int i = 0; i < THREADS; i++) {
    arg[i][0] = (void *)job; arg[i][1] = (void *)(intptr_t)i;
    pthread_create(&id[i], NULL, runJob, arg[i]);
  }
  for (int i = 0; i < THREADS; i++) pthread_join(id[i], NULL);
}
#define SHARE(total, thread) (u32)((uint64_t)(total) * (thread) / THREADS)
/* Loop over this thread's share of all k-card hands, with number i and hand h */
#define EACH_HAND(i, h, k, total, thread) \
  Hand h = handNumber(SHARE(total, thread), k); \
  for (u32 i = SHARE(total, thread); i < SHARE(total, (thread) + 1); i++, h = nextHand(h))

/* ---- Melds and points (rules.js) ---- */
static struct { Hand cards; int points; } meld[400];
static int melds;
static uint8_t *points;                  /* unmatched points of every 7-card hand, or CHINCHON */

static void addMeld(Hand cards) {
  meld[melds].cards = cards;
  EACH_CARD(c, cards) meld[melds].points += pointsOfCard(c);
  melds++;
}
/* Unmatched points; *melded gets the cards of the best melds (at most two fit in a hand) */
static int unmatchedPoints(Hand h, Hand *melded) {
  int total = 0, fits[60], n = 0, best = 0; Hand used = 0;
  EACH_CARD(c, h) total += pointsOfCard(c);
  for (int i = 0; i < melds; i++) if (!(meld[i].cards & ~h)) fits[n++] = i;
  for (int a = 0; a < n; a++) {
    if (meld[fits[a]].points > best) { best = meld[fits[a]].points; used = meld[fits[a]].cards; }
    for (int b = a + 1; b < n; b++) {
      if (meld[fits[a]].cards & meld[fits[b]].cards) continue;
      int both = meld[fits[a]].points + meld[fits[b]].points;
      if (both > best) { best = both; used = meld[fits[a]].cards | meld[fits[b]].cards; }
    }
  }
  if (melded) *melded = used;
  return total - best;
}
static int isChinchon(Hand h) {
  for (int s = 0; s < 4; s++) {
    Hand x = h >> (s * NV) & SUIT;
    if (count(x) == 7) return x >> lowest(x) == 127;
  }
  return 0;
}
static void pointsJob(int t) {
  EACH_HAND(i, h, 7, hands7, t) points[i] = isChinchon(h) ? CHINCHON : unmatchedPoints(h, NULL);
}
static void setUp(void) {
  for (int n = 0; n <= CARDS; n++) {
    choose[n][0] = 1;
    for (int k = 1; k < 10; k++) choose[n][k] = n ? choose[n - 1][k - 1] + choose[n - 1][k] : 0;
  }
  hands7 = choose[CARDS][7]; hands8 = choose[CARDS][8];
  for (int r = 0; r < NV; r++)
    for (int suits = 0; suits < 16; suits++) if (count(suits) >= 3) {
      Hand group = 0;
      for (int s = 0; s < 4; s++) if (suits >> s & 1) group |= 1ull << (s * NV + r);
      addMeld(group);
    }
  for (int s = 0; s < 4; s++)
    for (int length = 3; length <= 7; length++)
      for (int r = 0; r + length <= NV; r++) addMeld(((1ull << length) - 1) << (s * NV + r));
  points = malloc(hands7);
  onAllCores(pointsJob);
}

/* ---------------------------------------------------------
   SOLVE
   ---------------------------------------------------------
   value[t][hand]: my expected points minus the others' when I hold this hand after my
   turn t (lower = better). Backwards from the last turn:
     value[t] = closeRisk[t] * (my leftovers - the others' points)
              + (1 - closeRisk[t]) * best use of my next turn, averaged over the cards I may see
   --------------------------------------------------------- */
typedef struct {
  double closeRisk[TURNS], othersIfTheyClose[TURNS], othersIfIClose[TURNS], kept, offerOdds[NV];
  float *value[TURNS];
} Plan;
static Plan plan;
static float *value8, *beforeTurn;       /* scratch tables: 8-card hands; 7 cards at the start of a turn */
static int solving;                      /* the turn being worked out */

/* The best that can be done with 8 cards on turn t: close, or throw a card and play on */
static inline double valueOfEight(int t, Hand h) {
  int card[8]; u32 left[8]; double best = 1e9; int fewest = 99;
  throwEach(h, card, left);
  for (int i = 0; i < 8; i++) {
    double v = plan.value[t][left[i]];
    if (v < best) best = v;
    int p = points[left[i]];
    if (p == CHINCHON && t >= 1) return -CHINCHON_VALUE;
    if (p < fewest) fewest = p;
  }
  if (t >= 1 && fewest <= rulesOf[0].closeMax) {       /* nobody closes in the first lap */
    double v = (fewest == 0 ? rulesOf[0].cleanClose : fewest) - plan.othersIfIClose[t];
    if (v < best) best = v;
  }
  return best;
}
static void eightJob(int th) { EACH_HAND(i, h, 8, hands8, th) value8[i] = valueOfEight(solving, h); }

/* The start of my turn: see the offered card, take it if that beats an average draw */
static void beforeTurnJob(int th) {
  EACH_HAND(i, h, 7, hands7, th) {
    float v[CARDS], odds[CARDS]; double sum = 0, sumOdds = 0, result = 0; int n = 0, k = 0;
    u32 below = 0, above = 0;            /* to number "h plus card c" without starting afresh */
    EACH_CARD(c, h) { k++; above += choose[c][k + 1]; }
    k = 0;
    for (int c = 0; c < CARDS; c++) {
      if (h >> c & 1) { k++; below += choose[c][k]; above -= choose[c][k + 1]; continue; }
      v[n] = value8[below + choose[c][k + 1] + above];
      odds[n] = plan.offerOdds[rankOf(c)];
      sum += v[n]; sumOdds += odds[n]; n++;
    }
    double draw = sum / n;
    for (int j = 0; j < n; j++) result += odds[j] * (v[j] < draw ? v[j] : draw);
    beforeTurn[i] = result / sumOdds;
  }
}
static double leftover(u32 i) { return points[i] == CHINCHON ? 0 : plan.kept * points[i]; }
static void lastTurnJob(int th) {
  for (u32 i = SHARE(hands7, th); i < SHARE(hands7, th + 1); i++)
    beforeTurn[i] = leftover(i) - plan.othersIfTheyClose[TURNS - 1];
}
static void afterTurnJob(int th) {
  double risk = plan.closeRisk[solving], others = plan.othersIfTheyClose[solving];
  for (u32 i = SHARE(hands7, th); i < SHARE(hands7, th + 1); i++)
    plan.value[solving][i] = risk * (leftover(i) - others) + (1 - risk) * beforeTurn[i];
}
static void solve(void) {
  onAllCores(lastTurnJob);
  for (int t = TURNS - 1; t >= 0; t--) {
    solving = t;
    onAllCores(afterTurnJob);
    if (t > 0) { onAllCores(eightJob); onAllCores(beforeTurnJob); }
  }
}

/* ---------------------------------------------------------
   PLAYING ROUNDS (game.js and ai.js, in short)
   --------------------------------------------------------- */
typedef struct { uint64_t s; } Random;
static int randomBelow(Random *r, int n) {               /* splitmix64 */
  uint64_t z = (r->s += 0x9E3779B97F4A7C15ull);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
  return (int)(((z ^ (z >> 31)) >> 32) * n >> 32);
}
static void shuffle(int *a, int n, Random *r) {
  for (int i = n - 1; i > 0; i--) { int j = randomBelow(r, i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
}

typedef struct {
  int players, current, turns, reshuffles;
  Hand hand[4], known[4], discards;                      /* discards: the pile as a set */
  int deck[CARDS], deckSize, pile[CARDS], pileSize;
  int closer, chinchon; double raw[4], final[4];         /* points before and after laying off */
  Rules rules[4];
} Table;

typedef struct { Hand hand; float value; uint8_t turn, players, points, unused; } Sample;
typedef struct { Sample *list; long n, max; Random r; } Sampler;

static int planning;                                     /* 0: play `finish`; 1: play the plan */
static int plans(int p) { return planning && !(abuela && p == 1); }

static double cost(u32 i) { return points[i] == CHINCHON ? -100 : points[i]; }
static double bestOfEight(Hand h) {
  int card[8]; u32 left[8]; double best = 1e9;
  throwEach(h, card, left);
  for (int i = 0; i < 8; i++) best = fmin(best, cost(left[i]));
  return best;
}
static double averageDraw(Hand h, Hand pool) {
  if (!pool) return cost(numberOf(h));
  double sum = 0;
  EACH_CARD(c, pool) sum += bestOfEight(h | 1ull << c);
  return sum / count(pool);
}
static int deckFinished(const Table *t) {
  return t->deckSize == 0 && (t->pileSize <= 1 || t->reshuffles >= RESHUFFLES);
}
static Hand unseen(const Table *t, int p, Hand h) {
  Hand seen = h | t->discards;
  for (int q = 0; q < t->players; q++) if (q != p) seen |= t->known[q];
  return ALL & ~seen;
}

static int takesDiscard(const Table *t, int p) {
  Hand h = t->hand[p], top = 1ull << t->pile[t->pileSize - 1];
  int turn = t->turns / t->players;
  if (deckFinished(t)) return bestOfEight(h | top) < cost(numberOf(h));
  Hand pool = t->deckSize == 0 ? t->discards & ~top : unseen(t, p, h);
  if (!plans(p) || turn >= TURNS - 1) return bestOfEight(h | top) < averageDraw(h, pool);
  double sum = 0;
  EACH_CARD(c, pool) sum += valueOfEight(turn, h | 1ull << c);
  return valueOfEight(turn, h | top) < sum / count(pool);
}

/* valueAfterDiscard in ai.js */
static double valueAfterDiscard(Hand h, int turn, Hand pool) {
  double v[CARDS], sum = 0, odds = 0, result = 0; int n = 0; u32 i = numberOf(h);
  if (!pool) return plan.value[turn][i];
  EACH_CARD(c, pool) { v[n] = valueOfEight(turn + 1, h | 1ull << c); sum += v[n++]; }
  double draw = sum / n; n = 0;
  EACH_CARD(d, pool) { double w = plan.offerOdds[rankOf(d)]; result += w * fmin(v[n++], draw); odds += w; }
  double risk = plan.closeRisk[turn];
  return risk * (leftover(i) - plan.othersIfTheyClose[turn]) + (1 - risk) * result / odds;
}

/* Note the values of a few hands that the look-ahead from hand h would ask for */
static void takeSamples(Sampler *s, Hand h, int turn, Hand pool, int players) {
  for (int k = 0; k < 4 && s->n < s->max; k++) {
    Hand m = pool;
    for (int skip = randomBelow(&s->r, count(pool)); skip > 0; skip--) m &= m - 1;
    Hand eight = h | (m & -m); int card[8]; u32 left[8];
    throwEach(eight, card, left);
    int t = turn + randomBelow(&s->r, 2), j = randomBelow(&s->r, 8);
    if (randomBelow(&s->r, 2))                           /* half the time the best discard: it matters most */
      for (int i = 0; i < 8; i++) if (plan.value[t][left[i]] < plan.value[t][left[j]]) j = i;
    s->list[s->n++] = (Sample){ eight & ~(1ull << card[j]), plan.value[t][left[j]], t, players, points[left[j]], 0 };
  }
}

/* The card to throw; *closes is set if that closes the round */
static int chooseCard(const Table *t, int p, int *closes, Sampler *samples) {
  Hand h = t->hand[p]; int card[8]; u32 left[8]; int turn = t->turns / t->players, pick = 0;
  int closeWith = -1; double closeValue = 0;             /* only if La Abuela may wait: the close not taken yet */
  throwEach(h, card, left);
  if (turn >= 1 || t->rules[p].early) {
    double best = 99;
    for (int i = 0; i < 8; i++) if (cost(left[i]) < best) { best = cost(left[i]); pick = i; }
    if (best <= t->rules[p].closeMax) {
      if (!waits || !plans(p) || best < 0 || turn >= TURNS - 1) { *closes = 1; return card[pick]; }
      closeWith = pick;
      closeValue = (best == 0 ? t->rules[p].cleanClose : best) - plan.othersIfIClose[turn];
    }
  }
  int lastCard = t->reshuffles >= RESHUFFLES && t->deckSize / t->players <= 0;   /* no draw left: points now */
  Hand pool = unseen(t, p, h); double best = 1e9;
  if (lastCard && closeWith >= 0) { *closes = 1; return card[closeWith]; }
  int planned = plans(p) && !lastCard && turn < TURNS - 1;
  for (int i = 0; i < 8; i++) {
    Hand rest = h & ~(1ull << card[i]);
    double v = lastCard ? cost(left[i]) : planned ? valueAfterDiscard(rest, turn, pool) : averageDraw(rest, pool);
    if (v < best - 1e-9 || (fabs(v - best) <= 1e-9 && pointsOfCard(card[i]) > pointsOfCard(card[pick]))) { best = v; pick = i; }
  }
  if (closeWith >= 0 && closeValue <= best) { *closes = 1; return card[closeWith]; }
  if (samples && planned && pool) {
    int i = randomBelow(&samples->r, 3) ? pick : randomBelow(&samples->r, 8);
    takeSamples(samples, h & ~(1ull << card[i]), turn, pool, t->players);
  }
  return card[pick];
}

/* Laying off after a close: every leftover card that fits a meld of another player.
   (Card by card, highest first; rules.js looks for the very best order, which is rarely different.) */
static int fitsMeld(Hand m, int c) {
  Hand x = m | 1ull << c;
  for (int i = 0; i < melds; i++) if (meld[i].cards == x) return 1;
  int s = c / NV;
  if (x & ~(SUIT << (s * NV))) return 0;
  x >>= s * NV; x >>= lowest(x);
  return (x & (x + 1)) == 0;                             /* a run of any length */
}
static int splitMelds(Hand used, Hand out[2]) {
  for (int i = 0; i < melds; i++) if (meld[i].cards == used) { out[0] = used; return 1; }
  for (int i = 0; i < melds; i++) for (int j = 0; j < i; j++)
    if ((meld[i].cards | meld[j].cards) == used && !(meld[i].cards & meld[j].cards)) {
      out[0] = meld[i].cards; out[1] = meld[j].cards; return 2;
    }
  return 0;
}
static void layOff(Table *t) {
  Hand onTable[4][2], left[4]; int n[4];
  for (int p = 0; p < t->players; p++) {
    Hand used; unmatchedPoints(t->hand[p], &used);
    n[p] = splitMelds(used, onTable[p]); left[p] = t->hand[p] & ~used;
  }
  for (int i = 1; i < t->players; i++) {
    int p = (t->closer + i) % t->players, again = 1;
    while (again) {
      again = 0;
      for (int c = CARDS - 1; c >= 0; c--) {
        if (!(left[p] >> c & 1)) continue;
        for (int q = 0; q < t->players && left[p] >> c & 1; q++)
          for (int k = 0; q != p && k < n[q]; k++)
            if (fitsMeld(onTable[q][k], c)) { onTable[q][k] |= 1ull << c; left[p] &= ~(1ull << c); again = 1; break; }
      }
    }
    t->final[p] = 0;
    EACH_CARD(c, left[p]) t->final[p] += pointsOfCard(c) == 10 ? t->rules[p].figure : pointsOfCard(c);
  }
}

static double offered[THREADS][2][NV];                   /* numbers seen on the pile, and expected by chance */

/* You, with 5 of the 8 charms (6 and 7 are Round Trip and Second Look, which this program does not play) */
static Rules withCharms(Random *r) {
  int charm[8]; Rules mine = USUAL;
  for (int i = 0; i < 8; i++) charm[i] = i;
  shuffle(charm, 8, r);
  for (int i = 0; i < 5; i++) switch (charm[i]) {
    case 0: mine.closeMax = 10; break;
    case 1: mine.cleanClose = -25; break;
    case 2: mine.figure = 7; break;                      /* (only in what is left at the end, not in how you play) */
    case 3: mine.freeClose = 7; break;
    case 4: mine.penalty = 5; break;
    case 5: mine.early = 1; break;
  }
  return mine;
}

static void playRound(Table *t, int start, Random *r, int thread, Sampler *samples) {
  for (int p = 0; p < t->players; p++) t->rules[p] = rulesOf[p];
  if (charmed) t->rules[1] = withCharms(r);
  int cards[CARDS], next = 0;
  for (int i = 0; i < CARDS; i++) cards[i] = i;
  shuffle(cards, CARDS, r);
  for (int p = 0; p < t->players; p++) {
    t->hand[p] = t->known[p] = 0;
    for (int i = 0; i < 7; i++) t->hand[p] |= 1ull << cards[next++];
  }
  t->pile[0] = cards[next++]; t->pileSize = 1; t->discards = 1ull << t->pile[0];
  for (t->deckSize = 0; next < CARDS; ) t->deck[t->deckSize++] = cards[next++];
  t->reshuffles = t->turns = t->chinchon = 0; t->closer = -1; t->current = start;

  for (;;) {
    int p = t->current, top = t->pile[t->pileSize - 1], card, closes = 0;
    if (t->turns >= t->players) {                        /* measure what is offered */
      Hand possible = ALL & ~t->hand[p] & ~(t->discards & ~(1ull << top));
      offered[thread][0][rankOf(top)]++;
      EACH_CARD(c, possible) offered[thread][1][rankOf(c)] += 1.0 / count(possible);
    }
    if (t->turns < 60 * t->players && takesDiscard(t, p)) {
      card = top; t->pileSize--; t->discards &= ~(1ull << top); t->known[p] |= 1ull << top;
    } else {
      if (t->deckSize == 0) {
        if (deckFinished(t)) break;                      /* the round ends without a closer */
        t->deckSize = t->pileSize - 1;
        memcpy(t->deck, t->pile, sizeof(int) * t->deckSize);
        shuffle(t->deck, t->deckSize, r);
        t->pile[0] = top; t->pileSize = 1; t->discards = 1ull << top; t->reshuffles++;
      }
      card = t->deck[--t->deckSize];
    }
    t->hand[p] |= 1ull << card;
    int thrown = chooseCard(t, p, &closes, samples);
    t->hand[p] &= ~(1ull << thrown); t->known[p] &= ~(1ull << thrown);
    t->pile[t->pileSize++] = thrown; t->discards |= 1ull << thrown;
    if (closes) { t->closer = p; break; }
    t->turns++; t->current = (p + 1) % t->players;
  }
  for (int p = 0; p < t->players; p++) t->raw[p] = t->final[p] = unmatchedPoints(t->hand[p], NULL);
  if (t->closer < 0) return;
  t->chinchon = isChinchon(t->hand[t->closer]);
  if (t->chinchon) t->final[t->closer] = -25;
  else if (t->raw[t->closer] == 0) t->final[t->closer] = t->rules[t->closer].cleanClose;   /* no laying off after a clean close */
  else layOff(t);
  if (t->raw[t->closer] == t->rules[t->closer].freeClose) t->final[t->closer] = 0;
}

/* ---------------------------------------------------------
   MEASURE: the round's constants, by own turn
   --------------------------------------------------------- */
static int players;
static struct { double reached[TURNS], theyClosed[TURNS], theirPoints[TURNS], iClosed[TURNS], myVictims[TURNS], raw, final; } seen[THREADS];

static void measureJob(int th) {
  memset(&seen[th], 0, sizeof seen[th]); memset(offered[th], 0, sizeof offered[th]);
  Table t; t.players = players;
  for (long d = SHARE(ROUNDS, th); d < SHARE(ROUNDS, th + 1); d++) {
    Random r = { d * 7919 + 999 }; int start = d % players;
    playRound(&t, start, &r, th, NULL);
    for (int p = 0; p < (abuela ? 1 : players); p++) {   /* (the values are La Abuela's, so only what they see counts) */
      double others = 0;
      for (int q = 0; q < players; q++) if (q != p) others += t.final[q] / (players - 1);
      int order = (p - start + players) % players;
      int last = (t.turns - order + players - 1) / players - 1; /* my last finished turn (-1: none) */
      for (int k = 0; k <= last && k < TURNS; k++) seen[th].reached[k]++;
      if (t.closer == p) {
        int k = t.turns / players;
        if (k < TURNS && !t.chinchon) { seen[th].iClosed[k]++; seen[th].myVictims[k] += others; }
      } else if (t.closer >= 0) {
        if (last >= 0 && last < TURNS) { seen[th].theyClosed[last]++; seen[th].theirPoints[last] += others - t.rules[t.closer].penalty; }
        if (!t.chinchon) { seen[th].raw += t.raw[p]; seen[th].final += t.final[p]; }
      }
    }
  }
}
static void measure(double othersWeight, double offerPower) {
  onAllCores(measureJob);
  double risk = 0, they = 0, victims = 0, raw = 0, final = 0, seenRank[NV] = {0}, chance[NV] = {0}, a = 0, b = 0;
#define TOTAL(field) ({ double s = 0; for (int i = 0; i < THREADS; i++) s += seen[i].field; s; })
  for (int k = 0; k < TURNS; k++) {                      /* turns hardly ever reached copy the one before */
    double reached = TOTAL(reached[k]), theyClosed = TOTAL(theyClosed[k]), iClosed = TOTAL(iClosed[k]);
    if (reached > 200) risk = theyClosed / reached;
    if (theyClosed > 200) they = TOTAL(theirPoints[k]) / theyClosed;
    if (iClosed > 200) victims = TOTAL(myVictims[k]) / iClosed;
    plan.closeRisk[k] = risk;
    plan.othersIfTheyClose[k] = othersWeight * they;
    plan.othersIfIClose[k] = othersWeight * victims;
  }
  raw = TOTAL(raw); final = TOTAL(final);
  plan.kept = final / raw;
  for (int i = 0; i < THREADS; i++) for (int v = 0; v < NV; v++) {
    seenRank[v] += offered[i][0][v]; chance[v] += offered[i][1][v]; a += offered[i][0][v]; b += offered[i][1][v];
  }
  for (int v = 0; v < NV; v++) plan.offerOdds[v] = pow(fmax(seenRank[v] / a / (chance[v] / b), 1e-3), offerPower);
}

static Sampler sampler[THREADS];
static void sampleJob(int th) {
  Sampler *s = &sampler[th]; s->max = SAMPLES / THREADS; s->n = 0; s->r.s = th + 777;
  s->list = malloc(s->max * sizeof(Sample));
  Table t; t.players = players;
  for (long d = 0; s->n < s->max; d++) {
    Random r = { 1000000007ull + d * THREADS + th };
    playRound(&t, d % players, &r, th, s);
  }
}

int main(int argc, char **argv) {
  int bad = argc < 6;
  for (int i = 6; i < argc; i++) {
    if (!strcmp(argv[i], "--waits")) waits = 1;
    else if (!strcmp(argv[i], "--abuela") && i + 1 < argc) { abuela = 1; charmed = !strcmp(argv[++i], "charms"); }
    else bad = 1;
  }
  if (bad || (abuela && atoi(argv[1]) != 2)) {
    fprintf(stderr, "usage: solve <players> <others> <offer> <passes> <out> [--abuela plain|charms] [--waits]\n"); return 1;
  }
  players = atoi(argv[1]);
  if (abuela) rulesOf[0] = ABUELA;
  double othersWeight = atof(argv[2]), offerPower = atof(argv[3]); int passes = atoi(argv[4]);
  setUp();
  value8 = malloc(sizeof(float) * hands8); beforeTurn = malloc(sizeof(float) * hands7);
  for (int t = 0; t < TURNS; t++) plan.value[t] = malloc(sizeof(float) * hands7);

  for (int pass = 1; pass <= passes; pass++) {
    measure(othersWeight, offerPower);                   /* pass 1: rounds between `finish` players */
    solve();
    planning = 1;
    printf("%d cards, %d players: pass %d of %d done\n", CARDS, players, pass, passes); fflush(stdout);
  }
  onAllCores(sampleJob);

  char name[300];
  snprintf(name, sizeof name, "%s.txt", argv[5]);
  FILE *f = fopen(name, "w");
  for (int t = 0; t < TURNS; t++) fprintf(f, "%.5f %.4f %.4f\n", plan.closeRisk[t], plan.othersIfTheyClose[t], plan.othersIfIClose[t]);
  for (int v = 0; v < NV; v++) fprintf(f, "%.4f %.4f 0\n", plan.kept, plan.offerOdds[v]);
  fclose(f);
  snprintf(name, sizeof name, "%s.bin", argv[5]);
  f = fopen(name, "wb");
  for (int i = 0; i < THREADS; i++) fwrite(sampler[i].list, sizeof(Sample), sampler[i].n, f);
  fclose(f);
  return 0;
}
