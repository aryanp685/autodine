import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deriveSigningKey, parseB2ListXml, pickNewestArtifactKey, b2ListContinuationToken, decodeB2XmlEntities, b2ConfigFromEnv, b2ErrorReason, b2ObjectKey, signB2Request, sha256Hex } from './lib-b2.mjs';
import { B2HttpError, readB2WithRetry } from './lib-b2-read.mjs';
import { encryptBuffer } from './lib-crypto.mjs';

test('SigV4 signing key matches the published AWS derivation vector', () => {
  // AWS documentation example: secret/date/region/service -> known kSigning.
  const key = deriveSigningKey('wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', '20150830', 'us-east-1', 'iam');
  assert.equal(key.toString('hex'), 'c4afb1cc5771d871763a393e44b703571b55cc28424d1a5e86da6ed3c154a4b9');
});

test('signed B2 request scopes the credential to the bucket region', () => {
  const headers = signB2Request({
    method: 'PUT',
    url: 'https://s3.us-west-004.backblazeb2.com/autodine-backups/autodine-backups/autodine-x.sql.gz.enc',
    payloadHash: sha256Hex(Buffer.from('ciphertext')),
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'test-secret-not-real',
    region: 'us-west-004',
    extraHeaders: { 'x-amz-meta-sha256': sha256Hex(Buffer.from('ciphertext')) },
    now: new Date('2026-01-01T00:00:00Z'),
  });
  assert.match(headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20260101\/us-west-004\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-meta-sha256, Signature=[0-9a-f]{64}$/);
  assert.equal(headers['x-amz-date'], '20260101T000000Z');
});

test('config derives the S3 endpoint from the region and reports missing NAMES only', () => {
  const secretSentinel = 'SENTINEL-SECRET-DO-NOT-LEAK';
  const partial = b2ConfigFromEnv({ B2_SECRET_ACCESS_KEY: secretSentinel });
  assert.equal(partial.ok, false);
  assert.ok(partial.missing.includes('B2_BUCKET'));
  assert.ok(partial.missing.includes('B2_ACCESS_KEY_ID'));
  assert.ok(partial.missing.includes('B2_ENDPOINT|B2_REGION'));
  assert.ok(!JSON.stringify(partial).includes(secretSentinel));

  const full = b2ConfigFromEnv({
    B2_BUCKET: 'autodine-backups',
    B2_ACCESS_KEY_ID: 'id',
    B2_SECRET_ACCESS_KEY: secretSentinel,
    B2_REGION: 'us-west-004',
  });
  assert.equal(full.ok, true);
  assert.equal(full.endpoint, 'https://s3.us-west-004.backblazeb2.com');
  assert.equal(full.region, 'us-west-004');
  assert.ok(!JSON.stringify(full).includes(secretSentinel));

  const explicit = b2ConfigFromEnv({
    B2_BUCKET: 'autodine-backups',
    B2_ACCESS_KEY_ID: 'id',
    B2_SECRET_ACCESS_KEY: secretSentinel,
    B2_ENDPOINT: 'https://s3.eu-central-003.backblazeb2.com',
  });
  assert.equal(explicit.ok, true);
  assert.equal(explicit.region, 'eu-central-003');
});

test('object keys use basenames only (no path traversal)', () => {
  assert.equal(b2ObjectKey('/tmp/../etc/autodine-a.sql.gz.enc'), 'autodine-backups/autodine-a.sql.gz.enc');
  assert.equal(b2ObjectKey('autodine-a.sql.gz.enc', ''), 'autodine-a.sql.gz.enc');
});

test('B2 list parsing picks the newest artifact and ignores manifests', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
    <Contents><Key>autodine-backups/autodine-a-20260101T000000.sql.gz.enc</Key><LastModified>2026-01-01T00:00:00.000Z</LastModified></Contents>
    <Contents><Key>autodine-backups/autodine-a-20260101T000000.manifest.json</Key><LastModified>2026-01-01T00:00:01.000Z</LastModified></Contents>
    <Contents><Key>autodine-backups/autodine-a-20260102T000000.sql.gz.enc</Key><LastModified>2026-01-02T00:00:00.000Z</LastModified></Contents>
  </ListBucketResult>`;
  const entries = parseB2ListXml(xml);
  assert.equal(entries.length, 3);
  assert.equal(pickNewestArtifactKey(entries), 'autodine-backups/autodine-a-20260102T000000.sql.gz.enc');
  assert.equal(pickNewestArtifactKey([]), null);
  assert.equal(b2ListContinuationToken(xml), null);
  assert.equal(
    b2ListContinuationToken('<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>tok123</NextContinuationToken></ListBucketResult>'),
    'tok123',
  );
});

test('B2 list parsing decodes XML entities in keys and continuation tokens exactly once', () => {
  const xml = `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>tok&amp;en+1</NextContinuationToken>
    <Contents><Key>autodine-backups/autodine-a&amp;b-20260101T000000.sql.gz.enc</Key><LastModified>2026-01-01T00:00:00.000Z</LastModified></Contents>
    <Contents><Key>autodine-backups/literal-&amp;lt;-name.sql.gz.enc</Key><LastModified>2026-01-02T00:00:00.000Z</LastModified></Contents>
  </ListBucketResult>`;
  const entries = parseB2ListXml(xml);
  // `&amp;` in the wire format is a literal `&` in the real key.
  assert.equal(entries[0].key, 'autodine-backups/autodine-a&b-20260101T000000.sql.gz.enc');
  // `&amp;lt;` is the literal text `&lt;` — decoded once, never to `<`.
  assert.equal(entries[1].key, 'autodine-backups/literal-&lt;-name.sql.gz.enc');
  assert.equal(b2ListContinuationToken(xml), 'tok&en+1');
  assert.equal(decodeB2XmlEntities('a&lt;b&gt;c&quot;d&apos;e&#38;f&#x26;g'), 'a<b>c"d\'e&f&g');
  assert.equal(decodeB2XmlEntities('plain-key_1.2'), 'plain-key_1.2');
});

test('download CLI fails closed with missing-config NAMES only', () => {
  const script = path.join(import.meta.dirname, 'download-b2.mjs');
  const run = spawnSync(process.execPath, [script, '--out-dir', '/tmp/autodine-b2-dl-test'], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, B2_SECRET_ACCESS_KEY: 'SENTINEL-SECRET-DO-NOT-LEAK' },
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /B2_BUCKET/);
  assert.ok(!run.stderr.includes('SENTINEL-SECRET-DO-NOT-LEAK'));
});

test('verify-restored refuses any non-loopback target before connecting', () => {
  const script = path.join(import.meta.dirname, 'verify-restored-db.mjs');
  const run = spawnSync(process.execPath, [script, '--manifest', import.meta.filename, '--artifact', import.meta.filename], {
    encoding: 'utf8',
    env: { ...process.env, AUTODINE_RESTORE_TARGET_URL: 'postgresql://user:pass@db.example.invalid:5432/prod' },
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /REFUSING non-disposable target/);
  assert.ok(!run.stderr.includes('user:pass'), 'refusal must not echo credentials');
});

test('upload CLI dry-run verifies manifest SHA-256 and refuses mismatches', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'autodine-b2-test-'));
  try {
    const artifact = path.join(dir, 'autodine-test-20260101T000000.sql.gz.enc');
    const body = encryptBuffer(Buffer.from('synthetic fixture bytes'), 'local-fixture-passphrase-012345');
    writeFileSync(artifact, body);
    const manifest = { file: path.basename(artifact), sha256: sha256Hex(body), format: 'autodine-logical-1' };
    writeFileSync(path.join(dir, 'autodine-test-20260101T000000.manifest.json'), JSON.stringify(manifest));

    const script = path.join(import.meta.dirname, 'upload-b2.mjs');
    const ok = spawnSync(process.execPath, [script, '--file', artifact, '--dry-run'], { encoding: 'utf8', env: { ...process.env, B2_BUCKET: '', B2_ACCESS_KEY_ID: '', B2_SECRET_ACCESS_KEY: '', B2_ENDPOINT: '', B2_REGION: '' } });
    assert.equal(ok.status, 0, ok.stderr);
    const report = JSON.parse(ok.stdout);
    assert.equal(report.sha256, manifest.sha256);
    assert.equal(report.manifestChecked, true);
    assert.equal(report.destination, 'B2 not configured');

    writeFileSync(path.join(dir, 'autodine-test-20260101T000000.manifest.json'), JSON.stringify({ ...manifest, sha256: '0'.repeat(64) }));
    const bad = spawnSync(process.execPath, [script, '--file', artifact, '--dry-run'], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /INTEGRITY FAILURE/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('B2 endpoints must be official HTTPS and match the signing region', () => {
  const base = { B2_BUCKET: 'autodine-backups', B2_ACCESS_KEY_ID: 'id', B2_SECRET_ACCESS_KEY: 'secret', B2_REGION: 'us-west-004' };
  for (const endpoint of ['http://s3.us-west-004.backblazeb2.com', 'https://attacker.example', 'https://s3.us-west-004.backblazeb2.com/path', 'https://s3.eu-central-003.backblazeb2.com']) {
    assert.equal(b2ConfigFromEnv({ ...base, B2_ENDPOINT: endpoint }).ok, false, endpoint);
  }
  assert.equal(b2ConfigFromEnv({ ...base, B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com' }).ok, true);
  assert.equal(b2ConfigFromEnv({ ...base, B2_BUCKET: '../other' }).ok, false);
});

test('upload refuses a missing or incomplete manifest before any network request', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'autodine-b2-manifest-'));
  try {
    const file = path.join(dir, 'autodine-test.sql.gz.enc');
    writeFileSync(file, encryptBuffer(Buffer.from('synthetic fixture'), 'local-fixture-passphrase-012345'));
    const script = path.join(import.meta.dirname, 'upload-b2.mjs');
    const run = () => spawnSync(process.execPath, [script, '--file', file, '--dry-run'], { encoding: 'utf8' });
    assert.equal(run().status, 1);
    const manifest = file.replace(/\.sql\.gz\.enc$/, '.manifest.json');
    for (const value of [{}, { file: path.basename(file) }, { file: path.basename(file), sha256: '' }]) {
      writeFileSync(manifest, JSON.stringify(value));
      const result = run();
      assert.equal(result.status, 1);
      assert.match(result.stderr, /manifest/i);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('B2 read retries an interrupted body and transient HTTP responses with a strict bound', async () => {
  let attempts = 0;
  const delays = [];
  const result = await readB2WithRetry(async () => {
    attempts++;
    if (attempts === 1) return new Response('temporary', { status: 503 });
    if (attempts === 2) return { ok: true, arrayBuffer: async () => { throw new Error('socket interrupted'); }, headers: new Headers() };
    return new Response('complete', { status: 200, headers: { 'x-amz-meta-sha256': 'digest' } });
  }, { delay: async (ms) => { delays.push(ms); } });
  assert.equal(attempts, 3);
  assert.equal(result.bytes.toString(), 'complete');
  assert.equal(result.metadataSha256, 'digest');
  assert.deepEqual(delays, [1000, 2000]);
  let rejected = 0;
  await assert.rejects(readB2WithRetry(async () => { rejected++; return new Response('', { status: 403 }); }, { delay: async () => {} }), B2HttpError);
  assert.equal(rejected, 1);
  let interrupted = 0;
  await assert.rejects(readB2WithRetry(async () => { interrupted++; throw new Error('socket'); }, { delay: async () => {} }));
  assert.equal(interrupted, 3);
});

test('download CLI retries an interrupted object read, verifies pairing and leaves no partial file on failure', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'autodine-b2-download-'));
  try {
    const file = 'autodine-test-20260101T000000.sql.gz.enc';
    const payload = Buffer.from('synthetic encrypted backup bytes, no real data');
    const source = path.join(dir, 'source');
    writeFileSync(source, payload);
    const manifest = path.join(dir, 'manifest');
    writeFileSync(manifest, JSON.stringify({ file, sha256: sha256Hex(payload), format: 'autodine-logical-1' }));
    const mock = path.join(dir, 'mock.mjs');
    writeFileSync(mock, `
      import { readFileSync } from 'node:fs';
      let artifactAttempts = 0;
      globalThis.fetch = async (url) => {
        const u = new URL(url);
        if (u.search) return new Response('<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>autodine-backups/${file}</Key><LastModified>2026-01-01T00:00:00Z</LastModified></Contents></ListBucketResult>');
        if (u.pathname.endsWith('.manifest.json')) return new Response(readFileSync(process.env.MOCK_MANIFEST));
        artifactAttempts++;
        if (artifactAttempts === 1) return { ok: true, arrayBuffer: async () => { throw new Error('interrupted body'); }, headers: new Headers() };
        return new Response(readFileSync(process.env.MOCK_SOURCE), { headers: { 'x-amz-meta-sha256': process.env.MOCK_META } });
      };
    `);
    const run = (out, metadata) => spawnSync(process.execPath, [path.join(import.meta.dirname, 'download-b2.mjs'), '--out-dir', out], {
      encoding: 'utf8', timeout: 15_000,
      env: { ...process.env, NODE_OPTIONS: `--import=${mock}`, B2_ENDPOINT: '', B2_REGION: 'us-west-004', B2_BUCKET: 'test-private', B2_ACCESS_KEY_ID: 'synthetic', B2_SECRET_ACCESS_KEY: 'synthetic', MOCK_SOURCE: source, MOCK_MANIFEST: manifest, MOCK_META: metadata },
    });
    const goodDir = path.join(dir, 'good');
    const good = run(goodDir, sha256Hex(payload));
    assert.equal(good.status, 0, good.stderr);
    assert.equal(JSON.parse(good.stdout).verified, true);
    assert.deepEqual(readFileSync(path.join(goodDir, file)), payload);
    const repeat = run(goodDir, sha256Hex(payload));
    assert.equal(repeat.status, 1, 'existing backup must not be overwritten');
    assert.deepEqual(readFileSync(path.join(goodDir, file)), payload);
    const badDir = path.join(dir, 'bad');
    const bad = run(badDir, '0'.repeat(64));
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /INTEGRITY FAILURE/);
    assert.equal(existsSync(badDir), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('upload rejects plaintext even when its manifest hash matches', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'autodine-b2-plaintext-'));
  try {
    const file = path.join(dir, 'autodine-fixture.sql.gz.enc');
    const body = Buffer.from('plaintext '.repeat(20));
    writeFileSync(file, body);
    writeFileSync(file.replace(/\.sql\.gz\.enc$/, '.manifest.json'), JSON.stringify({ file: path.basename(file), sha256: sha256Hex(body) }));
    const result = spawnSync(process.execPath, [path.join(import.meta.dirname, 'upload-b2.mjs'), '--file', file, '--dry-run'], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /encrypted backup framing/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mocked upload fails closed on interruption, partial publication or metadata mismatch', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'autodine-upload-mock-'));
  try {
    const artifact = path.join(dir, 'autodine-test-20260101T000000.sql.gz.enc');
    const payload = encryptBuffer(Buffer.from('-- synthetic dump'), 'synthetic-test-passphrase');
    writeFileSync(artifact, payload);
    writeFileSync(artifact.replace(/\.sql\.gz\.enc$/, '.manifest.json'), JSON.stringify({ file: path.basename(artifact), sha256: sha256Hex(payload) }));
    const mock = path.join(dir, 'mock.mjs');
    writeFileSync(mock, `import { appendFileSync } from 'node:fs';
globalThis.fetch = async (url, options) => {
  const manifest = String(url).endsWith('.manifest.json');
  appendFileSync(process.env.MOCK_CALLS, options.method + (manifest ? '-manifest' : '-artifact') + '\\n');
  if (process.env.MOCK_MODE === 'interrupted' && options.method === 'PUT' && !manifest) throw new Error('simulated interrupted response');
  if (process.env.MOCK_MODE === 'artifact-error' && options.method === 'PUT' && !manifest) return new Response('<Error><Code>AccessDenied</Code><Message>You do not have permission to write to this bucket</Message><RequestId>SYNTHETICREQUESTID</RequestId></Error>', {status: 403, headers: {'content-type': 'application/xml'}});
  if (process.env.MOCK_MODE === 'manifest-error' && manifest) return new Response('', {status: 503});
  if (options.method === 'HEAD') return new Response(null, {status: 200, headers: {'x-amz-meta-sha256': process.env.MOCK_MODE === 'bad-head' ? 'bad' : process.env.MOCK_SHA}});
  return new Response('', {status: 200});
};`);
    for (const [mode, expectedCalls, expectedStatus] of [
      ['success', ['PUT-artifact', 'PUT-manifest', 'HEAD-artifact'], 0],
      ['interrupted', ['PUT-artifact'], 1],
      ['artifact-error', ['PUT-artifact'], 1],
      ['manifest-error', ['PUT-artifact', 'PUT-manifest'], 1],
      ['bad-head', ['PUT-artifact', 'PUT-manifest', 'HEAD-artifact'], 1],
    ]) {
      const calls = path.join(dir, `calls-${mode}`);
      const result = spawnSync(process.execPath, [path.join(import.meta.dirname, 'upload-b2.mjs'), '--file', artifact], {
        encoding: 'utf8', env: {
          ...process.env, NODE_OPTIONS: `--import=${mock}`, B2_ENDPOINT: '', B2_REGION: 'us-west-004', B2_BUCKET: 'test-private',
          B2_ACCESS_KEY_ID: 'synthetic-id', B2_SECRET_ACCESS_KEY: 'synthetic-secret-do-not-print', MOCK_CALLS: calls, MOCK_MODE: mode, MOCK_SHA: sha256Hex(payload),
        },
      });
      assert.equal(result.status, expectedStatus, `${mode}: ${result.stderr}`);
      assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), expectedCalls, mode);
      assert.doesNotMatch(result.stdout + result.stderr, /synthetic-secret-do-not-print/);
      if (mode === 'artifact-error') {
        assert.match(result.stderr, /remote state is unverified/);
        // A bare 403 is not actionable; the failing CI run showed only the
        // status. The provider's own code and message must reach the operator.
        assert.match(result.stderr, /HTTP 403 — bucket test-private: AccessDenied: You do not have permission to write to this bucket/);
        assert.doesNotMatch(result.stderr, /SYNTHETICREQUESTID/);
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('b2ErrorReason keeps only the provider code and message, one bounded line', () => {
  assert.equal(
    b2ErrorReason('<Error><Code>AccessDenied</Code><Message>Unable to access bucket</Message><RequestId>abc</RequestId></Error>'),
    'AccessDenied: Unable to access bucket',
  );
  assert.equal(b2ErrorReason('<Error>\n  <Code>\n  SignatureDoesNotMatch\n  </Code>\n</Error>'), 'SignatureDoesNotMatch');
  assert.equal(b2ErrorReason(''), null);
  assert.equal(b2ErrorReason('<html><body>403 Forbidden</body></html>'), null);
  assert.equal(b2ErrorReason(`<Error><Code>X</Code><Message>${'a'.repeat(500)}</Message></Error>`), `X: ${'a'.repeat(200)}`);
  assert.doesNotMatch(b2ErrorReason('<Error><Code>A</Code><Message>line\none\n\ttwo</Message></Error>'), /[\n\t]/);
});
