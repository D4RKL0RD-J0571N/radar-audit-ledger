import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidPortableHtmlBundle } from './portableExporter';

test('isValidPortableHtmlBundle accepts self-contained singlefile HTML with exact single document tags', () => {
  const payload = `<!doctype html><html lang="es"><head><style>${'a{color:red}'.repeat(2000)}</style><script type="module">${'console.log(1);'.repeat(3000)}</script></head><body><div id="root"></div></body></html>`;
  assert.equal(isValidPortableHtmlBundle(payload), true);
});

test('isValidPortableHtmlBundle rejects dev-server index.html referencing /src/main.tsx', () => {
  const devHtml = `<!doctype html><html><head><style>${'a{}'.repeat(20000)}</style></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`;
  assert.equal(isValidPortableHtmlBundle(devHtml), false);
});

test('isValidPortableHtmlBundle rejects HTML corrupted by proxy script injection or unescaped closing tags in JS', () => {
  const corrupted = `<!doctype html><html><head><style>${'a{}'.repeat(2000)}</style><script type="module">${'var x=1;'.repeat(5000)}var Zy="</head><body><script>injected()</script>";</script></head><body><div id="root"></div></body></html>`;
  assert.equal(isValidPortableHtmlBundle(corrupted), false);
});

test('isValidPortableHtmlBundle rejects tiny or non-HTML responses', () => {
  assert.equal(isValidPortableHtmlBundle('<html><body>Not Found</body></html>'), false);
  assert.equal(isValidPortableHtmlBundle('{"error":"not found"}'), false);
});
