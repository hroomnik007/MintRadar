import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

// Node 26 (Active LTS) is the version the project runs on since 2026-12-13 (the backend Docker image, the workflows; it was 22,
// Dependabot PR #259). Node 20 fails the unit suites with "webidl.util.markAsUncloneable is not a function". The declaration is a warning only (no engine-strict anywhere),
// and this test keeps the four places that name a Node major in step.

const root = resolve(__dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf8')
const major = (range: string) => /(\d+)/.exec(range)?.[1]

describe('Node major version', () => {
  const frontend = JSON.parse(read('package.json')) as { engines?: { node?: string } }
  const backend = JSON.parse(read('backend/package.json')) as { engines?: { node?: string } }

  it('both package.json files require Node >=26', () => {
    expect(frontend.engines?.node).toBe('>=26')
    expect(backend.engines?.node).toBe('>=26')
  })

  it('the backend Dockerfile, .nvmrc and both engines name the same major', () => {
    const docker = /^FROM node:(\d+)/m.exec(read('backend/Dockerfile'))?.[1]
    const nvmrc = /^(\d+)(?:\.\d+\.\d+)?\s*$/.exec(read('.nvmrc'))?.[1]
    const majors = [major(frontend.engines?.node ?? ''), major(backend.engines?.node ?? ''), docker, nvmrc]
    expect(majors).toEqual(['26', '26', '26', '26'])
  })

  it('the exact Node version is pinned identically in Dockerfile, .nvmrc and both workflows (bump on every Node security release)', () => {
    const wf = (f: string) => /node-version:\s*(\S+)/.exec(readFileSync(resolve(root, '..', '.github/workflows', f), 'utf8'))?.[1]
    const pins = [
      /^FROM node:(\d+\.\d+\.\d+)-alpine(?:@sha256:[0-9a-f]{64})?\s*$/m.exec(read('backend/Dockerfile'))?.[1],
      /^(\d+\.\d+\.\d+)\s*$/.exec(read('.nvmrc'))?.[1],
      wf('deploy.yml'),
      wf('tests.yml'),
    ]
    expect(pins).toEqual(['26.15.0', '26.15.0', '26.15.0', '26.15.0'])
  })

  it('the backend base image is pinned by digest as well as by tag (2026-12-13 review, L6)', () => {
    expect(read('backend/Dockerfile')).toMatch(/^FROM node:\d+\.\d+\.\d+-alpine@sha256:[0-9a-f]{64}\s*$/m)
  })

  it('the engines field stays a warning (no engine-strict)', () => {
    for (const f of ['package.json', 'backend/package.json']) expect(read(f)).not.toMatch(/engine-strict/)
    for (const f of ['.npmrc', 'backend/.npmrc']) {
      let text = ''
      try { text = read(f) } catch { /* no file is fine */ }
      expect(text).not.toMatch(/engine-strict/)
    }
  })
})
