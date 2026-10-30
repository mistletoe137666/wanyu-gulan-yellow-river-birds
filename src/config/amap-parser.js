const cleanValue = (value) => String(value ?? '')
  .replace(/^\uFEFF/, '')
  .trim()
  .replace(/[;；]\s*$/, '')
  .replace(/^['"`]|['"`]$/g, '')
  .trim()

const readMatch = (text, pattern) => cleanValue(text.match(pattern)?.[1] || '')

export const parseAmapCredentials = (text) => {
  const source = String(text ?? '')
  const env = Object.fromEntries(
    source.split(/\r?\n/)
      .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map(([, name, value]) => [name, cleanValue(value)]),
  )
  const jsApiSection = source.match(/web\s*端[\s\S]*?(?=web\s*服务|$)/i)?.[0] || ''
  const webServiceSection = source.match(/web\s*服务[\s\S]*$/i)?.[0] || ''
  const jsApiKey = cleanValue(
    env.VITE_AMAP_JSAPI_KEY || env.AMAP_JSAPI_KEY
      || readMatch(jsApiSection, /key\s*[:=]\s*["'`]?([^"'`\s;；]+)["'`]?/i),
  )
  const securityJsCode = cleanValue(
    env.VITE_AMAP_SECURITY_JSCODE || env.AMAP_SECURITY_JSCODE || env.AMAP_SECURITY_JS_CODE
      || readMatch(jsApiSection, /安全密钥\s*[:=：]\s*["'`]?([^"'`\s;；]+)["'`]?/i),
  )
  const webServiceKey = cleanValue(
    env.AMAP_WEB_KEY || env.VITE_AMAP_WEB_KEY || env.AMAP_KEY
      || readMatch(webServiceSection, /key\s*[:=]\s*["'`]?([^"'`\s;；]+)["'`]?/i)
      || (jsApiSection ? '' : cleanValue(source)),
  )
  return { jsApiKey, securityJsCode, webServiceKey }
}
