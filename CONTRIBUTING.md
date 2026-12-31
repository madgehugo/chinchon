# Contributing

This is a personal project, made for fun and to learn from. Bug reports and ideas are very welcome, in English or Spanish.

* **A bug or an idea:** [open an issue](https://github.com/madgehugo/chinchon/issues), or, to keep it private, use
  **Report a bug or send an idea** in the game's Settings.
* **A security problem:** please do not open an issue. See [SECURITY.md](SECURITY.md).
* **A pull request:** please open an issue first, so that we can agree on it before you spend time on it. Small fixes
  (a typo, a translation) can come straight away.

## Before you change the code

* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the pieces connect, and [docs/TESTING.md](docs/TESTING.md) the tests.
* The game has no libraries and no build step, and must keep working when `index.html` is opened from disk.
* Every text a player can see goes into `i18n.js`, in English and in Spanish.
* The numbers of the game (rules, charms, rivals, CPU levels) are measured and chosen on purpose: ask before changing them.
* [CLAUDE.md](CLAUDE.md) lists the other constraints and the decisions already made. It is written for Claude Code, but
  holds for people too.
* Run the tests in the [README](README.md#tests) before you open the pull request. GitHub runs them again.
