# Chinchón

[![tests](https://github.com/madgehugo/chinchon/actions/workflows/test.yml/badge.svg)](https://github.com/madgehugo/chinchon/actions/workflows/test.yml)

A browser game of **Chinchón**, the Spanish card game: you against one to three CPU players, or online with friends.
In English and Spanish, on phones, tablets and computers.

### [▶ Play it in your browser](https://madgehugo.github.io/chinchon/)

![Three pictures of the game on a phone: your turn, the results of a round, and a table with three CPU players](docs/screenshots.jpg)

## What it does

* **Classic:** the usual game against 1 to 3 CPUs (easy, medium, hard or mixed), with 40 or 48 cards and adjustable rules.
* **Abuela Takes No Prisoners:** six short tables in a row, each against a rival with a rule of their own. Win a table and
  you choose a charm that bends the rules for you; lose one and the run is over. La Abuela is always the last.
* **Play with friends:** 2 to 4 people, each on their own device, with a room code to share. No accounts.
* **A guided first round** for new players, hints, Suggest a move, and Undo for mistakes.
* **Installs as an app** from the browser and then works offline: on an iPhone, Share → Add to Home Screen; on Android,
  menu (⋮) → Install app.
* **No adverts, no tracking.** See the [privacy page](https://madgehugo.github.io/chinchon/privacy.html).

The full list is in [docs/FEATURES.md](docs/FEATURES.md).

## The game in short

Seven cards each. On your turn, draw a card and discard one. Collect **groups** (3 or 4 cards of the same number) and
**runs** (3 or more in a row of one suit). With at least one of these and at most 7 points left over you may **close** the
round; everybody adds up their leftover points, and whoever goes over 100 is out. Seven cards in one run is a
**Chinchón**, and wins the game at once. All the details are in [docs/RULES.md](docs/RULES.md).

## Run it yourself

The game is plain HTML, CSS and JavaScript, with no build step, no framework and no libraries. Download the repo and open
`index.html` in a browser: it works straight from disk.

Online play needs the small server in `server/`, which also serves the game ([Node.js](https://nodejs.org) needed):

```bash
cd server && npm install && npm start      # then open http://localhost:8080
```

## Tests

```bash
node tools/stress.js 20                            # random games against the engine; takes seconds
npm install && npx playwright install chromium     # once, for the two below
cd server && npm install && cd ..                  # once, for the online tests
node tools/properties.js                           # the rules, on thousands of random hands
npm run test:browser                               # the page itself, with Playwright
cd server && npm test                              # the online server
```

They all run on GitHub for every push to `main` and every pull request. More on them, and on the benchmarks for the CPU
players, in [docs/TESTING.md](docs/TESTING.md).

## Finding your way around

| Read this | For |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The file map, how the pieces connect, how to change things, how it is deployed |
| [docs/RULES.md](docs/RULES.md) | The rules exactly as implemented |
| [docs/FEATURES.md](docs/FEATURES.md) | Everything the game does |
| [docs/TESTING.md](docs/TESTING.md) | The tests and the benchmarks |
| [docs/ONLINE.md](docs/ONLINE.md) | Online play, the server and the feedback reports |
| [docs/APPS.md](docs/APPS.md) | Installing on a phone, and the App Store and Google Play apps |
| [ROGUELIKE.md](ROGUELIKE.md) | The design of "Abuela Takes No Prisoners" |
| [CPU_EXPERIMENTS.md](CPU_EXPERIMENTS.md) | Ideas for a stronger CPU, with their results |
| [CLAUDE.md](CLAUDE.md) | Notes for Claude Code, with which this project is built |

The code is written to be read by people who know some programming but are new to JavaScript, so it is commented more
than usual. Good places to start are `rules.js` (the rules, no display code) and `game.js` (turns and rounds).

## Contributing

Bug reports and ideas are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). For a security problem, see
[SECURITY.md](SECURITY.md).

## Licence

Source available, for non-commercial use: [PolyForm Noncommercial 1.0.0](LICENSE). The name, the icon and the characters
are not included. What that means, in plain words: [NOTICE.md](NOTICE.md).
