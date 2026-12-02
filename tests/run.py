"""Run the regression suite against the shipped HTML with headless Chromium."""
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import build

GAME = (ROOT / 'index.html').read_text()
GRID = (ROOT / 'src/59-neighbors.js').read_text()
SCENARIOS = (ROOT / 'tests/browser.js').read_text()
REFERENCE = """
class UnitGrid {
  constructor(units) { this.units = units; }
  move() { return false; }
  near(unit, after = -1) {
    const result = [];
    for (let i = after + 1; i < this.units.length; i++) result.push(i);
    return result;
  }
}
"""


class GameTests(unittest.TestCase):
    def run_browser(self, scenario, reference=False):
        chrome = (os.getenv('CHROME') or shutil.which('chrome-headless-shell') or shutil.which('chromium') or
                  shutil.which('google-chrome') or shutil.which('chromium-browser') or
                  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
        game = GAME
        if scenario == 'gridBounds':
            game = game.replace(GRID, GRID + '\nwindow.testGrid = UnitGrid;')
        if scenario == 'crowd':
            # Compare the actual game to an exhaustive, identically ordered search.
            self.assertIn(GRID, game)
            count = """
const near = UnitGrid.prototype.near;
window.candidates = 0;
UnitGrid.prototype.near = function(...args) {
  const list = near.apply(this, args);
  window.candidates += list.length;
  return list;
};
"""
            game = game.replace(GRID, (REFERENCE if reference else GRID) + count)
        game = game.replace('<head>', '<head><script>window.testErrors = []; '
                            'window.addEventListener("error", e => testErrors.push(e.message));</script>')
        runner = """
const report = document.createElement('pre');
report.id = 'test-output';
document.body.append(report);
try {
  const result = scenarios[%s]();
  if (window.testErrors.length) throw Error(window.testErrors.join(' / '));
  report.textContent = JSON.stringify({ result, candidates: window.candidates });
} catch (error) { report.textContent = JSON.stringify({ error: error.stack }); }
""" % json.dumps(scenario)
        with tempfile.TemporaryDirectory() as tmp:
            page = Path(tmp) / 'test.html'
            page.write_text(game.replace('</body>', '<script>\n' + SCENARIOS + runner + '\n</script></body>'))
            args = [chrome, '--headless=new', '--dump-dom', '--disable-dev-shm-usage',
                    '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
                    '--user-data-dir=' + tmp + '/profile']
            if hasattr(os, 'geteuid') and os.geteuid() == 0:
                args.append('--no-sandbox')
            run = subprocess.run(args + [page.as_uri() + '#manual=1&seed=4'],
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, timeout=90, check=True)
        match = re.search(r'<pre id="test-output">(.*?)</pre>', run.stdout, re.S)
        self.assertIsNotNone(match, 'Browser did not run the test: ' + run.stderr[-1500:])
        output = json.loads(html.unescape(match[1]))
        self.assertNotIn('error', output, output.get('error'))
        return output

    def test_release_matches_sources(self):
        shell = (ROOT / 'src/shell.html').read_text()
        built = shell.replace('/*__THREE__*/', build.three_classic()).replace('/*__GAME__*/', build.game())
        self.assertTrue(GAME == built, 'Regenerate index.html with python3 tools/build.py')

    def test_gameplay(self):
        for scenario in ['fatalLeak', 'timeoutLeak', 'surviveLeak', 'overlap',
                         'pressureThresholds', 'bossReinforcements', 'clearTimeout',
                         'summons', 'boardChange', 'shortcuts', 'gridBounds']:
            with self.subTest(scenario=scenario):
                self.run_browser(scenario)

    def test_crowd_matches_exhaustive_search(self):
        optimized = self.run_browser('crowd')
        exhaustive = self.run_browser('crowd', reference=True)
        self.assertEqual(optimized['result'], exhaustive['result'])
        self.assertLess(optimized['candidates'], exhaustive['candidates'] / 2)
        print('Crowd candidates: {} indexed, {} exhaustive'.format(
            optimized['candidates'], exhaustive['candidates']))


if __name__ == '__main__':
    unittest.main(verbosity=2)
