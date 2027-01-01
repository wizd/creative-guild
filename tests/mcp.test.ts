import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { z } from 'zod';
import { authenticateBearer } from '../src/lib/credentials.ts';
import { openDb } from '../src/lib/db.ts';
import { MAX_BATCH, RPC, handleRpc, tokenAllowsWrite } from '../src/lib/mcp.ts';
import { importProjects } from '../src/lib/projects.ts';
import { importRecord } from '../src/lib/schema.ts';

function setup(envToken = 'root-admin-secret') {
  const db = openDb(':memory:');
  importProjects(db, z.array(importRecord).parse(JSON.parse(fs.readFileSync('data/seed/projects.json', 'utf8'))));
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-mcp-test-'));
  const callWith = (authorization: string | null) => {
    const raw = (body: unknown) =>
      handleRpc(body, {
        db,
        siteUrl: 'https://guild.test',
        auth: authenticateBearer(db, authorization, envToken),
        uploadDir,
      }) as any;
    return {
      raw,
      rpc: (method: string, params?: unknown) => raw({ jsonrpc: '2.0', id: 1, method, params }),
    };
  };
  const cleanup = () => fs.rmSync(uploadDir, { recursive: true, force: true });
  return { db, uploadDir, callWith, cleanup, admin: callWith(`Bearer ${envToken}`), anon: callWith(null) };
}

test('core read, create, fork, and get methods work end to end', () => {
  const env = setup();
  try {
    const { rpc } = env.admin;
    const listed = rpc('list_projects', { category: 'plush' }).result;
    assert.equal(listed.total, 1);
    assert.equal(listed.projects[0].url, 'https://guild.test/en/projects/round-bear-plush');
    assert.equal(listed.projects[0].bom, undefined);

    const created = rpc('create_project', {
      title_en: 'Test rig',
      category: 'mechanical',
      license: 'Apache-2.0',
    }).result.project;
    assert.equal(created.slug, 'test-rig');
    assert.equal(created.license, 'Apache-2.0');
    assert.equal(created.author_name, 'Guild Admin');

    const forked = rpc('fork_project', { project: created.id, phase: 'design' }).result.project;
    assert.equal(forked.forked_from, created.id);

    const read = rpc('get_project', { project: 'test-rig' }).result;
    assert.deepEqual(read.forks, [{ id: forked.id, slug: forked.slug, forked_phase: 'design' }]);
  } finally {
    env.cleanup();
  }
});

test('errors use the JSON-RPC codes', () => {
  const env = setup();
  try {
    const { raw, rpc } = env.admin;
    assert.equal(rpc('nope').error.code, RPC.methodNotFound);
    assert.equal(rpc('constructor').error.code, RPC.methodNotFound);
    assert.equal(rpc('get_project', { project: 'nope' }).error.code, RPC.notFound);
    const invalid = rpc('create_project', { category: 'food' }).error;
    assert.equal(invalid.code, RPC.invalidParams);
    assert.ok(invalid.data.some((issue: any) => issue.path === 'category'));
    assert.equal(rpc('list_projects', ['plush']).error.code, RPC.invalidParams);
    for (const body of [null, 1, 'x', {}, [], { id: 1, method: 'ping' }]) {
      const response = raw(body);
      assert.equal(response.error.code, RPC.invalidRequest);
      assert.equal(response.id, null);
    }
  } finally {
    env.cleanup();
  }
});

test('batches answer requests, skip notifications, and are capped', () => {
  const env = setup();
  try {
    const { raw } = env.admin;
    const ping = (id?: number) => ({ jsonrpc: '2.0', method: 'ping', ...(id ? { id } : {}) });
    assert.deepEqual(raw([ping(1), ping(), ping(2)]).map((r: any) => r.id), [1, 2]);
    assert.equal(raw([ping(), ping()]), null);
    assert.equal(raw(ping()), null);
    assert.equal(raw(Array(MAX_BATCH + 1).fill(ping(1))).error.code, RPC.invalidRequest);
  } finally {
    env.cleanup();
  }
});

test('writes need permission, reads and whoami do not', () => {
  const env = setup();
  try {
    const { rpc } = env.anon;
    assert.ok(rpc('list_projects').result);
    const me = rpc('whoami').result;
    assert.equal(me.authenticated, false);
    assert.equal(me.role, 'anonymous');
    assert.deepEqual(me.permissions, ['read']);

    assert.equal(rpc('create_project', { title_en: 'x', category: 'plush' }).error.code, RPC.unauthorized);
    assert.equal(rpc('upsert_project', { slug: 'x', title_en: 'x', category: 'plush' }).error.code, RPC.unauthorized);
    assert.equal(rpc('update_project', { project: 'round-bear-plush', title_en: 'x' }).error.code, RPC.unauthorized);
    assert.equal(rpc('delete_project', { project: 'round-bear-plush' }).error.code, RPC.unauthorized);
    assert.equal(rpc('fork_project', { project: 'round-bear-plush', phase: 'design' }).error.code, RPC.unauthorized);
    assert.equal(rpc('list_credentials').error.code, RPC.unauthorized);

    const viaTool = rpc('tools/call', { name: 'create_project', arguments: { title_en: 'x', category: 'plush' } });
    assert.equal(viaTool.result.isError, true);
    assert.equal(rpc('list_projects').result.total, 7);
  } finally {
    env.cleanup();
  }
});

test('the legacy root token helper still works', () => {
  assert.ok(tokenAllowsWrite('Bearer secret', 'secret'));
  for (const header of [null, '', 'secret', 'Bearer wrong', 'Bearer ']) assert.equal(tokenAllowsWrite(header, 'secret'), false);
  const env = process.env as Record<string, string | undefined>;
  const before = env.NODE_ENV;
  env.NODE_ENV = 'production';
  assert.equal(tokenAllowsWrite('Bearer ', ''), false);
  env.NODE_ENV = before;
});

test('MCP clients can initialize, list all 12 tools, and call tools', () => {
  const env = setup();
  try {
    const { rpc } = env.admin;
    assert.equal(rpc('initialize', { protocolVersion: '2025-06-18' }).result.protocolVersion, '2025-06-18');
    const { tools } = rpc('tools/list').result;
    assert.deepEqual(
      tools.map((tool: any) => tool.name),
      [
        'list_projects',
        'get_project',
        'whoami',
        'create_project',
        'update_project',
        'upsert_project',
        'delete_project',
        'fork_project',
        'upload_asset',
        'issue_credential',
        'list_credentials',
        'revoke_credential',
      ],
    );
    for (const tool of tools) assert.equal(tool.inputSchema.type, 'object');
    const result = rpc('tools/call', { name: 'get_project', arguments: { project: 'round-bear-plush' } }).result;
    assert.equal(JSON.parse(result.content[0].text).project.category, 'plush');
    assert.equal(rpc('tools/call', { name: 'nope' }).error.code, RPC.methodNotFound);
  } finally {
    env.cleanup();
  }
});

test('multi-user credentials isolate publisher ownership, allow admin override, and honor revocation', () => {
  const env = setup();
  try {
    // Admin issues two publisher credentials
    const issuedA = env.admin.rpc('issue_credential', {
      label: 'alice-cli',
      author_name: 'Alice Maker',
      author_url: 'https://github.com/alice',
      role: 'publisher',
    }).result;
    const issuedB = env.admin.rpc('issue_credential', {
      label: 'bob-cli',
      author_name: 'Bob Builder',
      role: 'publisher',
    }).result;

    assert.match(issuedA.token, /^cg_live_[0-9a-f]{64}$/);
    assert.equal(issuedA.credential.token_prefix, issuedA.token.slice(0, 14));
    assert.equal(issuedA.credential.token_hash, undefined);

    // list_credentials never leaks token or token_hash
    const listedCreds = env.admin.rpc('list_credentials').result.credentials;
    assert.equal(listedCreds.length, 2);
    for (const cred of listedCreds) {
      assert.equal(cred.token, undefined);
      assert.equal(cred.token_hash, undefined);
      assert.ok(cred.token_prefix.startsWith('cg_live_'));
    }

    const alice = env.callWith(`Bearer ${issuedA.token}`);
    const bob = env.callWith(`Bearer ${issuedB.token}`);

    // whoami returns identity and updates last_used_at
    const meA = alice.rpc('whoami').result;
    assert.equal(meA.authenticated, true);
    assert.equal(meA.role, 'publisher');
    assert.equal(meA.author_name, 'Alice Maker');
    assert.equal(meA.credential_id, issuedA.credential.id);
    const refreshed = env.admin.rpc('list_credentials').result.credentials.find((c: any) => c.id === issuedA.credential.id);
    assert.ok(refreshed.last_used_at);

    // Publishers cannot manage credentials
    assert.equal(alice.rpc('list_credentials').error.code, RPC.forbidden);
    assert.equal(
      alice.rpc('issue_credential', { label: 'x', author_name: 'x', role: 'publisher' }).error.code,
      RPC.forbidden,
    );
    assert.equal(alice.rpc('revoke_credential', { credential: issuedB.credential.id }).error.code, RPC.forbidden);

    // Alice upserts a project twice -> idempotent, no -2 duplicate
    const first = alice.rpc('upsert_project', {
      slug: 'alice-synth',
      title_en: 'Alice Synth v1',
      category: 'electronics',
      license: 'GPL-3.0',
      phases: [{ key: 'design', status: 'done', summary_en: 'Schematic ready' }],
    }).result;
    assert.equal(first.created, true);
    assert.equal(first.project.slug, 'alice-synth');
    assert.equal(first.project.author_name, 'Alice Maker');
    assert.equal(first.project.credential_id, issuedA.credential.id);

    const second = alice.rpc('upsert_project', {
      slug: 'alice-synth',
      title_en: 'Alice Synth v2',
      category: 'electronics',
      phases: [{ key: 'design', status: 'done', summary_en: 'Schematic v2' }],
    }).result;
    assert.equal(second.created, false);
    assert.equal(second.project.id, first.project.id);
    assert.equal(second.project.title_en, 'Alice Synth v2');
    assert.equal(second.project.created_at, first.project.created_at);

    // Alice partial update preserves untouched phases
    const patched = alice.rpc('update_project', {
      project: 'alice-synth',
      difficulty: 4,
      phases: [{ key: 'prototype', status: 'in_progress', summary_en: 'Breadboarded' }],
    }).result.project;
    assert.equal(patched.difficulty, 4);
    assert.equal(patched.phases[0].summary_en, 'Schematic v2');
    assert.equal(patched.phases[1].summary_en, 'Breadboarded');

    // Bob cannot update, upsert, or delete Alice's project
    assert.equal(bob.rpc('update_project', { project: 'alice-synth', title_en: 'Hijack' }).error.code, RPC.forbidden);
    assert.equal(
      bob.rpc('upsert_project', { slug: 'alice-synth', title_en: 'Hijack', category: 'electronics' }).error.code,
      RPC.forbidden,
    );
    assert.equal(bob.rpc('delete_project', { project: 'alice-synth' }).error.code, RPC.forbidden);

    // Bob CAN fork Alice's project
    const bobFork = bob.rpc('fork_project', { project: 'alice-synth', phase: 'design' }).result.project;
    assert.equal(bobFork.author_name, 'Bob Builder');
    assert.equal(bobFork.credential_id, issuedB.credential.id);

    // Admin can update and delete Alice's project
    const adminUpdated = env.admin.rpc('update_project', { project: 'alice-synth', difficulty: 5 }).result.project;
    assert.equal(adminUpdated.difficulty, 5);
    assert.equal(env.admin.rpc('delete_project', { project: 'alice-synth' }).result.deleted, true);

    // Bob can delete his own fork
    assert.equal(bob.rpc('delete_project', { project: bobFork.id }).result.deleted, true);

    // Revoking Alice's credential immediately invalidates it
    const revoked = env.admin.rpc('revoke_credential', { credential: issuedA.credential.token_prefix }).result.credential;
    assert.ok(revoked.revoked_at);
    assert.equal(alice.rpc('whoami').result.authenticated, false);
    assert.equal(alice.rpc('create_project', { title_en: 'After revoke', category: 'hybrid' }).error.code, RPC.unauthorized);
  } finally {
    env.cleanup();
  }
});

test('upload_asset validates magic bytes, stores in uploadDir, and enforces 6 MB MCP limit', () => {
  const env = setup();
  try {
    // Valid 1x1 PNG
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZcAAAAASUVORK5CYII=';
    const uploaded = env.admin.rpc('upload_asset', {
      kind: 'thumb',
      filename: 'My Cover Image.PNG',
      content_base64: pngBase64,
    }).result;
    assert.match(uploaded.url, /^\/assets\/thumbs\/[0-9a-f]{12}-My-Cover-Image\.png$/);
    assert.equal(uploaded.mime, 'image/png');
    assert.ok(fs.existsSync(path.join(env.uploadDir, 'thumbs', uploaded.filename)));

    // Fake PNG (actually HTML) rejected
    const fakeHtml = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    assert.equal(
      env.admin.rpc('upload_asset', { kind: 'thumb', filename: 'evil.png', content_base64: fakeHtml }).error.code,
      RPC.invalidParams,
    );

    // Executable extension rejected
    assert.equal(
      env.admin.rpc('upload_asset', { kind: 'file', filename: 'run.sh', content_base64: Buffer.from('#!/bin/sh\n').toString('base64') })
        .error.code,
      RPC.invalidParams,
    );

    // > 6 MB decoded rejected with payloadTooLarge and hint for /api/assets
    const big = Buffer.alloc(6 * 1024 * 1024 + 16, 0x41).toString('base64');
    const bigErr = env.admin.rpc('upload_asset', { kind: 'file', filename: 'huge.md', content_base64: big }).error;
    assert.equal(bigErr.code, RPC.payloadTooLarge);
    assert.match(bigErr.message, /POST \/api\/assets/);
  } finally {
    env.cleanup();
  }
});

test('MCP rejects papercraft across create_project, upsert_project, update_project, and list_projects', () => {
  const env = setup();
  try {
    const { rpc } = env.admin;
    const checks = [
      rpc('create_project', { title_en: 'Paper House', category: 'papercraft' }),
      rpc('upsert_project', { slug: 'paper-house', title_en: 'Paper House', category: 'papercraft' }),
      rpc('update_project', { project: 'round-bear-plush', category: 'papercraft' }),
      rpc('list_projects', { category: 'papercraft' }),
    ];
    for (const res of checks) {
      assert.equal(res.error.code, RPC.invalidParams);
      assert.ok(res.error.data.some((issue: any) => issue.path === 'category'));
    }

    // tools/call also returns isError with -32602
    const toolRes = rpc('tools/call', {
      name: 'upsert_project',
      arguments: { slug: 'paper-house', title_en: 'Paper House', category: 'papercraft' },
    }).result;
    assert.equal(toolRes.isError, true);
    assert.equal(JSON.parse(toolRes.content[0].text).code, RPC.invalidParams);
  } finally {
    env.cleanup();
  }
});
