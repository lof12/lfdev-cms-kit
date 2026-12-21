import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Résout les imports TS sans extension (ex: "./security" dans validation.ts) sous Node 24+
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
  SECURITY_HEADERS,
  createPowChallenge,
  detectSafeImageType,
  escapeHtml,
  hasForbiddenKeys,
  isSafePublicHttpsUrl,
  timingSafeEqualStr,
  verifyPowSolution,
} = await import("../src/powerai-cms/security.ts");

const {
  applyDraftData,
  isValidMediaFilename,
  isValidScope,
  isValidUuid,
  normalizeScope,
  setNestedValue,
} = await import("../src/powerai-cms/validation.ts");

test("isValidScope accepts valid scopes and blocks traversal / invalid characters", () => {
  assert.equal(isValidScope("home"), true);
  assert.equal(isValidScope("siteSettings"), true);
  assert.equal(isValidScope("services/plomberie"), true);
  assert.equal(isValidScope("pages/a-propos_2026"), true);
  assert.equal(isValidScope("../secret"), false);
  assert.equal(isValidScope("/etc/passwd"), false);
  assert.equal(isValidScope("home/"), false);
  assert.equal(isValidScope("a\\b"), false);
  assert.equal(isValidScope("home.json"), false);
  assert.equal(isValidScope(""), false);
});

test("normalizeScope cleans optional .json extension and src/content/ prefix", () => {
  assert.equal(normalizeScope("home.json"), "home");
  assert.equal(normalizeScope("src/content/services/plomberie.json"), "services/plomberie");
  assert.equal(normalizeScope("  siteSettings  "), "siteSettings");
});

test("isValidMediaFilename blocks svg and path traversal", () => {
  assert.equal(isValidMediaFilename("photo.webp"), true);
  assert.equal(isValidMediaFilename("hero.JPG"), true);
  assert.equal(isValidMediaFilename("banner.avif"), true);
  assert.equal(isValidMediaFilename("xss.svg"), false);
  assert.equal(isValidMediaFilename("../photo.png"), false);
  assert.equal(isValidMediaFilename("sub/photo.png"), false);
});

test("isSafePublicHttpsUrl blocks http, loopback, private IPv4/IPv6 and metadata", () => {
  assert.equal(isSafePublicHttpsUrl("https://images.unsplash.com/photo.jpg"), true);
  assert.equal(isSafePublicHttpsUrl("http://example.com/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://localhost/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://127.0.0.1/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isSafePublicHttpsUrl("https://10.0.0.1/internal.png"), false);
  assert.equal(isSafePublicHttpsUrl("https://192.168.1.1/router.png"), false);
  assert.equal(isSafePublicHttpsUrl("https://[::1]/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://[::ffff:127.0.0.1]/a.jpg"), false);
  assert.equal(isSafePublicHttpsUrl("https://[fd00::1]/a.jpg"), false);
});

test("hasForbiddenKeys detects prototype pollution keys", () => {
  const evil = JSON.parse('{"__proto__": {"polluted": true}}');
  assert.equal(hasForbiddenKeys(evil), true);
  assert.equal(hasForbiddenKeys({ nested: { constructor: "x" } }), true);
  assert.equal(hasForbiddenKeys({ nested: { safe: "ok" } }), false);
});

test("detectSafeImageType accepts real PNG/JPEG/WebP magic bytes and rejects SVG", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const webp = Buffer.from("RIFF1234WEBP", "ascii");
  const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
  assert.deepEqual(detectSafeImageType(png), { ext: ".png", mime: "image/png" });
  assert.deepEqual(detectSafeImageType(jpg), { ext: ".jpg", mime: "image/jpeg" });
  assert.deepEqual(detectSafeImageType(webp), { ext: ".webp", mime: "image/webp" });
  assert.equal(detectSafeImageType(svg), null);
});

test("setNestedValue updates valid paths and blocks sparse arrays & prototype keys", () => {
  const obj = { items: [{ title: "A" }] };
  setNestedValue(obj, "items.0.title", "B");
  assert.equal(obj.items[0].title, "B");
  assert.throws(() => setNestedValue(obj, "items.9999", { title: "X" }));
  assert.throws(() => setNestedValue(obj, "__proto__.polluted", true));
  assert.throws(() => setNestedValue(obj, "constructor.prototype.x", true));
});

test("timingSafeEqualStr and escapeHtml behave accurately", () => {
  assert.equal(timingSafeEqualStr("secret-123", "secret-123"), true);
  assert.equal(timingSafeEqualStr("secret-123", "secret-124"), false);
  assert.equal(escapeHtml(`<script>"&'</script>`), "&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;");
  assert.equal(SECURITY_HEADERS["X-Frame-Options"], "DENY");
  assert.equal(SECURITY_HEADERS["X-Content-Type-Options"], "nosniff");
});

test("isValidUuid and applyDraftData merge dot-paths and nested objects safely", () => {
  assert.equal(isValidUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidUuid("not-a-uuid"), false);

  const base = { hero: { title: "Old", subtitle: "Keep" }, phone: "01 00" };
  const merged = applyDraftData(base, {
    "hero.title": "New",
    phone: "04 00",
  });
  assert.deepEqual(merged, {
    hero: { title: "New", subtitle: "Keep" },
    phone: "04 00",
  });
  assert.equal(base.hero.title, "Old");

  const evil = JSON.parse('{"__proto__": {"polluted": true}}');
  assert.throws(() => applyDraftData(base, evil));
});

test("createPowChallenge and verifyPowSolution accept valid nonce and reject invalid/tampered solutions", async () => {
  const { createHash } = await import("node:crypto");
  const secret = "test-pow-secret-at-least-32-chars-long!!";
  const challenge = createPowChallenge(secret, 3);
  const prefix = "0".repeat(challenge.difficulty);

  let validNonce = "";
  for (let i = 0; i < 100_000; i++) {
    const h = createHash("sha256").update(`${challenge.salt}:${i}`).digest("hex");
    if (h.startsWith(prefix)) {
      validNonce = String(i);
      break;
    }
  }
  assert.ok(validNonce !== "", "should find a valid nonce");
  assert.equal(verifyPowSolution({ ...challenge, nonce: validNonce }, secret).ok, true);
  assert.equal(verifyPowSolution({ ...challenge, nonce: "99999999" }, secret).ok, false);
  assert.equal(verifyPowSolution({ ...challenge, signature: "tampered", nonce: validNonce }, secret).ok, false);
  assert.equal(verifyPowSolution({ ...challenge, expiresAt: 1, nonce: validNonce }, secret).ok, false);
  assert.equal(verifyPowSolution(undefined, secret).ok, false);
});
