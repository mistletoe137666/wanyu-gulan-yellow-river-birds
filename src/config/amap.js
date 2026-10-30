import amapCredentialsText from '../../amapAPI/_key.env?raw'
import { parseAmapCredentials } from './amap-parser.js'

const fileConfig = parseAmapCredentials(amapCredentialsText)
const viteEnv = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {}
const injectedConfig = {
  jsApiKey: String(viteEnv.VITE_AMAP_JSAPI_KEY || viteEnv.AMAP_JSAPI_KEY || fileConfig.jsApiKey || '').trim(),
  securityJsCode: String(viteEnv.VITE_AMAP_SECURITY_JSCODE || viteEnv.AMAP_SECURITY_JSCODE || fileConfig.securityJsCode || '').trim(),
  webServiceKey: String(viteEnv.VITE_AMAP_WEB_KEY || viteEnv.AMAP_WEB_KEY || fileConfig.webServiceKey || '').trim(),
  source: viteEnv.VITE_AMAP_JSAPI_KEY || viteEnv.VITE_AMAP_SECURITY_JSCODE || viteEnv.VITE_AMAP_WEB_KEY ? '.env' : 'amapAPI/_key.env',
}

export const AMAP_JSAPI_KEY = String(injectedConfig.jsApiKey || '').trim()
export const AMAP_SECURITY_JSCODE = String(injectedConfig.securityJsCode || '').trim()
export const AMAP_WEB_KEY = String(injectedConfig.webServiceKey || '').trim()
export const AMAP_CONFIG_SOURCE = injectedConfig.source || 'amapAPI/_key.env'
export const AMAP_IS_CONFIGURED = Boolean(AMAP_JSAPI_KEY && AMAP_SECURITY_JSCODE && AMAP_WEB_KEY)

// JSAPI v2 requires this to exist before its loader is called. This project is
// a local desktop experience; production deployments should use serviceHost.
export const configureAMapSecurity = () => {
  if (typeof window === 'undefined' || !AMAP_SECURITY_JSCODE) return
  window._AMapSecurityConfig = window._AMapSecurityConfig || {
    securityJsCode: AMAP_SECURITY_JSCODE,
  }
}
