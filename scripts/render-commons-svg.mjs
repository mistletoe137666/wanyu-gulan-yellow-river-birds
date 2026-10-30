import fs from 'node:fs'
import { chromium } from 'playwright'

const ids = process.argv.slice(2)
if (!ids.length) throw new Error('Pass one or more SVG basenames.')

const browser = await chromium.launch({ headless: true })
for (const id of ids) {
  const source = fs.readFileSync(`project-data/birds/images/reference-photo/commons/${id}.svg`, 'utf8')
  const page = await browser.newPage({ viewport: { width: 1536, height: 1536 } })
  await page.setContent(`<html><body style="margin:0;background:transparent;display:flex;align-items:center;justify-content:center;width:1536px;height:1536px"><div style="width:1320px;height:1320px;display:flex;align-items:center;justify-content:center">${source}</div></body></html>`)
  await page.screenshot({ path: `project-data/birds/images/generated-plate/${id.replace('-svg', '-plate-v1')}.png`, omitBackground: true })
  await page.close()
}
await browser.close()
