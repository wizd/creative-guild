import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { openDb } from '../src/lib/db.ts';
import { MAX_BATCH, RPC, handleRpc, tokenAllowsWrite } from '../src/lib/mcp.ts';
import { importProjects } from '../src/lib/projects.ts';
import { importRecord } from '../src/lib/schema.ts';

function client(canWrite = true) {
  const db = openDb(':memory:');
  importProjects(db, z.array(importRecord).parse(JSON.parse(fs.readFileSync('data/seed/projects.json', 'utf8'))));
  const ctx = { db, siteUrl: 'https://guild.test', canWrite };
  const raw = (body: unknown) => handleRpc(body, ctx) as any;
  return { raw, rpc: (method: string, params?: unknown) => raw({ jsonrpc: '2.0', id: 1, method, params }) };
}

test('the four methods work end to end', () => {
  const { rpc } = client();
  const listed = rpc('list_projects', { category: 'plush' }).result;
  assert.equal(listed.total, 1);
  assert.equal(listed.projects[0].url, 'https://guild.test/en/projects/round-bear-plush');
  assert.equal(listed.projects[0].bom, undefined);

  const created = rpc('create_project', { title_en: 'Test rig', category: 'mechanical' }).result.project;
  assert.equal(created.slug, 'test-rig');

  const forked = rpc('fork_project', { project: created.id, phase: 'design' }).result.project;
  assert.equal(forked.forked_from, created.id);

  const read = rpc('get_project', { project: 'test-rig' }).result;
  assert.deepEqual(read.forks, [{ id: forked.id, slug: forked.slug, forked_phase: 'design' }]);
});

test('errors use the JSON-RPC codes', () => {
  const { raw, rpc } = client();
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
});

test('batches answer requests, skip notifications, and are capped', () => {
  const { raw } = client();
  const ping = (id?: number) => ({ jsonrpc: '2.0', method: 'ping', ...(id ? { id } : {}) });
  assert.deepEqual(raw([ping(1), ping(), ping(2)]).map((r: any) => r.id), [1, 2]);
  assert.equal(raw([ping(), ping()]), null);
  assert.equal(raw(ping()), null);
  assert.equal(raw(Array(MAX_BATCH + 1).fill(ping(1))).error.code, RPC.invalidRequest);
});

test('writes need permission, reads do not', () => {
  const { rpc } = client(false);
  assert.ok(rpc('list_projects').result);
  assert.equal(rpc('create_project', { title_en: 'x', category: 'plush' }).error.code, RPC.unauthorized);
  assert.equal(rpc('fork_project', { project: 'round-bear-plush', phase: 'design' }).error.code, RPC.unauthorized);
  const viaTool = rpc('tools/call', { name: 'create_project', arguments: { title_en: 'x', category: 'plush' } });
  assert.equal(viaTool.result.isError, true);
  assert.equal(rpc('list_projects').result.total, 8);
});

test('the token check', () => {
  assert.ok(tokenAllowsWrite('Bearer secret', 'secret'));
  for (const header of [null, '', 'secret', 'Bearer wrong', 'Bearer ']) assert.equal(tokenAllowsWrite(header, 'secret'), false);
  const env = process.env as Record<string, string | undefined>;
  const before = env.NODE_ENV;
  env.NODE_ENV = 'production';
  assert.equal(tokenAllowsWrite('Bearer ', ''), false);
  env.NODE_ENV = before;
});

test('MCP clients can initialize, list and call tools', () => {
  const { rpc } = client();
  assert.equal(rpc('initialize', { protocolVersion: '2025-06-18' }).result.protocolVersion, '2025-06-18');
  const { tools } = rpc('tools/list').result;
  assert.deepEqual(tools.map((tool: any) => tool.name), ['list_projects', 'get_project', 'create_project', 'fork_project']);
  for (const tool of tools) assert.equal(tool.inputSchema.type, 'object');
  const result = rpc('tools/call', { name: 'get_project', arguments: { project: 'round-bear-plush' } }).result;
  assert.equal(JSON.parse(result.content[0].text).project.category, 'plush');
  assert.equal(rpc('tools/call', { name: 'nope' }).error.code, RPC.methodNotFound);
});
