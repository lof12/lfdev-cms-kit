import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Résout les imports TS sans extension (ex: "./security" dans storage.ts) sous Node 24+
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !specifier.endsWith(".ts") &&
      !specifier.endsWith(".js") &&
      !specifier.endsWith(".mjs")
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  detectSafeImageType,
  hasForbiddenKeys,
  isSafePublicHttpsUrl,
  timingSafeEqualStr,
} = await import("../src/FastEditCMS/security.ts");

const {
  isValidContentPath,
  isValidMediaFilename,
  setNestedValue,
} = await import("../src/FastEditCMS/storage.ts");

test("isValidContentPath blocks path traversal and non-json", () => {
  assert.equal(isValidContentPath("home.json"), true);
  assert.equal(isValidContentPath("pages/about.json"), true);
  assert.equal(isValidContentPath("../secret.json"), false);
  assert.equal(isValidContentPath("/etc/passwd.json"), false);
  assert.equal(isValidContentPath("home.ts"), false);
  assert.equal(isValidContentPath("a\\b.json"), false);
});

test("isValidMediaFilename blocks svg and traversal", () => {
  assert.equal(isValidMediaFilename("photo.webp"), true);
  assert.equal(isValidMediaFilename("hero.JPG"), true);
  assert.equal(isValidMediaFilename("xss.svg"), false);
  assert.equal(isValidMediaFilename("../photo.png"), false);
});

test("isSafePublicHttpsUrl blocks http, loopback, private IPv4/IPv6", () => {
  assert.equal(isSafePublicHttpsUrl("https://images.unsplash.com/photo.jpg"), true);
  assert.equal(isSafePublicHttpsUrl("http://example.com/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://localhost/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://127.0.0.1/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isSafePublicHttpsUrl("https://[::1]/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://[::ffff:127.0.0.1]/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://[fd00::1]/a.jpg"), false);
});

test("hasForbiddenKeys detects prototype pollution keys", () => {
  const evil = JSON.parse('{"__proto__": {"polluted": true}}');
  assert.equal(hasForbiddenKeys(evil), true);
  assert.equal(hasForbiddenKeys({ nested: { safe: "ok" } }), false);
});

test("detectSafeImageType accepts real PNG/JPEG magic bytes and rejects SVG", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
  assert.deepEqual(detectSafeImageType(png), { ext: ".png", mime: "image/png" });
  assert.deepEqual(detectSafeImageType(jpg), { ext: ".jpg", mime: "image/jpeg" });
  assert.equal(detectSafeImageType(svg), null);
});

test("setNestedValue updates valid paths and blocks sparse arrays & prototype keys", () => {
  const obj = { items: [{ title: "A" }] };
  setNestedValue(obj, "items.0.title", "B");
  assert.equal(obj.items[0].title, "B");
  assert.throws(() => setNestedValue(obj, "items.9999", { title: "X" }));
  assert.throws(() => setNestedValue(obj, "__proto__.polluted", true));
});

test("timingSafeEqualStr compares strings accurately", () => {
  assert.equal(timingSafeEqualStr("secret-123", "secret-123"), true);
  assert.equal(timingSafeEqualStr("secret-123", "secret-124"), false);
});
