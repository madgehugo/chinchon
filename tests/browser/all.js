// Runs all browser tests, several at a time (needs Playwright; see docs/TESTING.md):
//   npm run test:browser                          every test, one process per two CPU cores
//   npm run test:browser -- --jobs 1              one after the other (npm passes on what follows the --)
//   npm run test:browser -- undo resume           only these
// Every .js file in this folder is a test, except this one and helpers.js, so a new test needs no entry anywhere.
// Each runs in a process of its own with a browser of its own, so they cannot get in each other's way.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NOT_TESTS = ['all.js', 'helpers.js'];
// The slowest ones, to start with: begun last, a slow test would run on alone at the end
const SLOWEST = ['run_screens', 'scoring', 'phone', 'online', 'feel', 'challenges', 'undo', 'layout'];

const LIMIT_MINUTES = 5;      // a test that takes longer hangs: it is stopped, and has failed

const args = process.argv.slice(2);
const jobsAt = args.indexOf('--jobs');
// Half the cores: each browser is busy with more than one process, and some tests measure time
const jobs = jobsAt >= 0 ? Number(args.splice(jobsAt, 2)[1]) : Math.max(2, Math.floor(os.cpus().length / 2));      // (splice takes them out of args)
if (!Number.isInteger(jobs) || jobs < 1) { console.error('--jobs needs a whole number, 1 or more'); process.exit(1); }

const all = fs.readdirSync(__dirname).filter(file => file.endsWith('.js') && !NOT_TESTS.includes(file)).map(file => file.slice(0, -3));
const unknown = args.filter(name => !all.includes(name));
if (unknown.length > 0) { console.error(`No such test: ${unknown.join(', ')}. There are: ${all.join(', ')}`); process.exit(1); }
const rank = name => SLOWEST.includes(name) ? SLOWEST.indexOf(name) : SLOWEST.length;
const waiting = (args.length > 0 ? args : all).sort((a, b) => rank(a) - rank(b));      // (negative: a goes first)

// If this process is stopped (Ctrl+C, or from outside), the tests stop with it
const running = new Set();
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { for (const child of running) child.kill('SIGKILL'); process.exit(1); });

// Run one test. What it prints is kept until it ends, so that the lines of two tests do not mix.
// A test that hangs must not take its name and its lines with it, so it is stopped after a while.
// (A promise is a value that comes later; `await` waits for it.)
const runTest = name => new Promise(resolve => {
  const start = Date.now();
  const child = spawn(process.execPath, [path.join(__dirname, `${name}.js`)]);          // (process.execPath: this same Node)
  running.add(child);
  let output = '';
  const limit = setTimeout(() => { output += `\nError: stopped after ${LIMIT_MINUTES} minutes`; child.kill('SIGKILL'); }, LIMIT_MINUTES * 60000);
  child.stdout.setEncoding('utf8');                       // (text, not bytes: a letter like ñ may arrive in two pieces)
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', text => { output += text; });
  child.stderr.on('data', text => { output += text; });
  child.on('close', code => {                             // (code: 0 = passed; null = it was killed)
    clearTimeout(limit);
    running.delete(child);
    console.log(`\n=== ${name} (${((Date.now() - start) / 1000).toFixed(1)} s)${code === 0 ? '' : ' FAILED'}\n${output.trimEnd()}`);
    resolve({ name, passed: code === 0 });
  });
});

(async () => {
  const start = Date.now(), results = [];
  // Each worker takes the next test from the list until there are none left
  const worker = async () => { while (waiting.length > 0) results.push(await runTest(waiting.shift())); };
  await Promise.all(Array.from({ length: jobs }, worker));

  const failed = results.filter(result => !result.passed).map(result => result.name);
  console.log(`\n${results.length - failed.length} of ${results.length} browser tests passed in ${((Date.now() - start) / 1000).toFixed(0)} s (${jobs} at a time)`);
  if (failed.length > 0) console.log(`FAILED: ${failed.join(', ')}. Run one alone with: node tests/browser/${failed[0]}.js`);
  process.exit(failed.length > 0 ? 1 : 0);
})();
