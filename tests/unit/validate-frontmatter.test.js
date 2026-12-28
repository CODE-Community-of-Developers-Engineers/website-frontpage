const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = path.join(__dirname, '..', '..', 'scripts', 'validate-frontmatter.js');

function validate(posts) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-'));
  for (const [name, body] of Object.entries(posts)) {
    fs.mkdirSync(path.join(directory, name));
    fs.writeFileSync(path.join(directory, name, 'index.md'), `---\ntitle: "Post"\ndate: 2026-11-08\n---\n${body}\n`);
  }
  const result = spawnSync(process.execPath, [script, directory], { encoding: 'utf8' });
  fs.rmSync(directory, { recursive: true });
  return result;
}

test('Gofylo footer and JSON-LD pass the raw HTML check', () => {
  const result = validate({
    gofylo: '<p class="powered-by">Powered by <a href="https://gofylo.io?utm_source=codephilly.com" rel="sponsored">gofylo.io</a></p>\n' +
      '<script type="application/ld+json">[{"@type":"Article","headline":"Post"}]</script>'
  });
  assert.equal(result.status, 0, result.stderr);
});

test('an escaped code sample passes the raw HTML check', () => {
  const result = validate({ sample: '<pre><code>&lt;script&gt;alert(1)&lt;/script&gt;\n&lt;img src="x" onerror="alert(1)"&gt;</code></pre>' });
  assert.equal(result.status, 0, result.stderr);
});

test('text that looks like a handler inside an attribute value passes', () => {
  const result = validate({ link: '<a href="https://example.com/once=1">Link</a> <img alt="onboarding=complete" src="cover.webp">' });
  assert.equal(result.status, 0, result.stderr);
});

test('executable raw HTML in a post fails validation', () => {
  const result = validate({
    script: '<script>alert(1)</script>',
    dataType: '<script data-type="application/ld+json">alert(1)</script>',
    breakout: '<script type="application/ld+json">{}</script><script src="https://evil.example/x.js"></script>',
    iframe: '<iframe src="https://evil.example"></iframe>',
    object: '<object data="https://evil.example/x.swf"></object>',
    embed: '<embed src="https://evil.example/x.swf">',
    handler: '<img src="cover.webp" onerror="alert(1)">',
    slashHandler: '<svg/onload=alert(1)>',
    quoteHandler: '<img src="cover.webp"onerror="alert(1)">',
    hiddenHandler: '<img alt=">" src="cover.webp" onerror="alert(1)">',
    unquotedHandler: "<img alt=it's onerror=alert(1)>",
    link: '[Click](javascript:alert(1))',
    angle: '[Click](<javascript:alert(1)>)',
    reference: '[Click][x]\n\n[x]: javascript:alert(1)',
    autolink: '<javascript:alert(1)>',
    action: '<form action="javascript:alert(1)"></form>',
    formaction: '<form><button formaction="javascript:alert(1)">Go</button></form>'
  });
  assert.equal(result.status, 1);
  const names = ['script', 'dataType', 'breakout', 'iframe', 'object', 'embed', 'handler', 'slashHandler', 'quoteHandler', 'hiddenHandler', 'unquotedHandler', 'link', 'angle', 'reference', 'autolink', 'action', 'formaction'];
  for (const name of names) {
    assert.match(result.stderr, new RegExp(`${name}/index\\.md: Unsafe raw HTML`));
  }
});

test('a missing content directory fails instead of passing', () => {
  const result = spawnSync(process.execPath, [script, path.join(os.tmpdir(), 'no-such-blog-dir')], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
});
