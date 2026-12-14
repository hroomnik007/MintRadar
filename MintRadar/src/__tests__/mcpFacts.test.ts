// The MCP server's address, limits and tools as /for-wallets (MCP_FACTS), public/llms.txt and
// public/.well-known/mcp.json state them, compared with backend/src/mcp.ts (2026-12-14). The backend file is read as
// text: importing it would pull the backend's whole module graph into the frontend type check.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { MCP_FACTS } from '@/constants/forWalletsPage'

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8')
const src = read('backend/src/mcp.ts')
const constOf = (name: string): string => {
  const m = new RegExp(`export const ${name} = ([^\\n]+)`).exec(src)
  if (!m) throw new Error(`${name} not found in backend/src/mcp.ts`)
  return m[1]!.trim()
}
const num = (name: string): number => Number(constOf(name).replace(/_/g, ''))
const str = (name: string): string => JSON.parse(constOf(name).replace(/^'|'$/g, '"'))
const TOOL_NAMES = [...src.matchAll(/^ {4}name: '([a-z_]+)',$/gm)].map(m => m[1])
const NEWEST_VERSION = /MCP_PROTOCOL_VERSIONS = \['([0-9-]+)'/.exec(src)?.[1]

describe('MCP facts', () => {
  it('/for-wallets numbers and tools equal the server', () => {
    expect(MCP_FACTS.url).toBe(`https://mintradar.org${str('MCP_PATH')}`)
    expect(MCP_FACTS.perMinute).toBe(num('MCP_RATE_LIMIT_PER_IP'))
    expect(MCP_FACTS.globalPerMinute).toBe(num('MCP_RATE_LIMIT_GLOBAL'))
    expect(MCP_FACTS.maxList).toBe(num('MCP_MAX_LIST'))
    expect(MCP_FACTS.compareMax).toBe(num('MCP_COMPARE_MAX'))
    expect(TOOL_NAMES).toHaveLength(6)
    expect(MCP_FACTS.tools.map(t => t.name)).toEqual(TOOL_NAMES)
  })

  it('llms.txt and .well-known/mcp.json name the same address and tools', () => {
    const txt = read('public/llms.txt')
    expect(txt).toContain(MCP_FACTS.url)
    for (const t of TOOL_NAMES) expect(txt).toContain(t)
    const card = JSON.parse(read('public/.well-known/mcp.json'))
    expect(card.name).toBe(str('MCP_SERVER_NAME'))
    expect(card.version).toBe(str('MCP_SERVER_VERSION'))
    expect(card.protocolVersion).toBe(NEWEST_VERSION)
    expect(card.transport).toEqual({ type: 'streamable-http', url: MCP_FACTS.url })
    expect(card.tools).toEqual(TOOL_NAMES)
  })
})
