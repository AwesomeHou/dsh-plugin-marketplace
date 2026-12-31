import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import plugin from '../lib/index.js'

test('the first keyword page prefers repository names over incidental text matches', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'market-search-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  })

  const repos = ['demo/notes-plus', 'a/quick-notes', 'quick-notes/editor', 'b/Quick_Notes']
  const urls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(new URL(url))
    return Response.json({
      total_count: 10,
      items: repos.map((full_name, i) => ({ full_name, stargazers_count: 30 - i })),
    })
  })
  const routes = new Map()
  const tools = new Map()
  plugin.apply({
    webServer: { register: (r) => routes.set(r.path, r.handler) },
    tools: { register: (tool) => tools.set(tool.name, tool) },
    interval() {},
    effect(fn) { fn() },
  })

  let response
  await routes.get('/api/market/list')({ url: '/api/market/list?q=quick+notes&per_page=4' }, {
    writeHead(status) { assert.equal(status, 200) },
    end(body) { response = JSON.parse(body) },
  })
  const names = (result) => result.items.map((item) => item.fullName)
  const expected = [repos[1], repos[3], repos[0], repos[2]]
  assert.deepEqual(names(response), expected)
  assert.deepEqual(response.items.map((item) => item.stars), [29, 27, 30, 28])
  assert.equal(response.total, 10)
  assert.equal(response.hasMore, true)
  const search = (q, page = 1) => tools.get('market_search').execute({ q, perPage: 4, page })
  assert.deepEqual(names(await search('quick notes')), expected)
  assert.equal(urls.filter((u) => u.searchParams.get('q') === 'topic:dsh-plugin quick notes').length, 1)
  assert.deepEqual(names(await search('Quick_Notes')), expected)
  assert.deepEqual(names(await search('quick notes', 2)), repos)
  assert.deepEqual(names(await search('')), repos)
  assert.deepEqual(names(await search('notes')), repos)
  assert.deepEqual(names(await search('user:quick-notes')), repos)
})
