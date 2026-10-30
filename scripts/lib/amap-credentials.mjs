import fs from 'node:fs'
import path from 'node:path'
import { parseAmapCredentials } from '../../src/config/amap-parser.js'

const CREDENTIAL_FILE_CANDIDATES = [
  path.join('amapAPI', '_key.env'),
  '.env',
  'amapAPI_key.env',
  '高德地图key.txt',
]

export const loadAmapCredentialsSync = (root = process.cwd()) => {
  for (const relativePath of CREDENTIAL_FILE_CANDIDATES) {
    const filePath = path.join(root, relativePath)
    if (!fs.existsSync(filePath)) continue
    const parsed = parseAmapCredentials(fs.readFileSync(filePath, 'utf8'))
    return { ...parsed, source: relativePath }
  }
  return { jsApiKey: '', securityJsCode: '', webServiceKey: '', source: null }
}

export const resolveAmapWebKey = (credentials) => process.env.AMAP_WEB_KEY
  || process.env.AMAP_KEY
  || credentials?.webServiceKey
  || ''

export { parseAmapCredentials }
