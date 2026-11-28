import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import * as d3 from 'd3'
import wetlandsData from './data/wetlands.json'
import birdsData from './data/birds.json'
import habitatBirdRolesData from './data/habitat-bird-roles.json'
import solarTermsData from './data/solar-terms.json'
import habitatCheckData from './data/habitat-check.json'
import habitatQualityData from './data/habitat-quality.json'
import migrationEnsembleData from './data/migration-ensemble.json'
import migrationEnsemblePointsData from './data/migration-ensemble-points.json'
import migrationEnsembleResearchData from './data/migration-ensemble-research.json'
import migrationRouteEvidenceData from './data/migration-ensemble-route-evidence.json'
import migrationJourneysData from './data/migration-journeys.json' with { type: 'json' }
import migrationThreatEvidenceData from './data/migration-threat-evidence.json' with { type: 'json' }
import eastAsiaMigrationAnnotations from './data/east-asia-migration-annotations.json' with { type: 'json' }
import eastAsiaMigrationCapitals from './data/east-asia-migration-capitals.json' with { type: 'json' }
import eastAsiaProvinceAnnotations from './data/east-asia-province-annotations.json' with { type: 'json' }
import southChinaSeaTenDashLineData from './data/south-china-sea-dash-line.json' with { type: 'json' }
import storkExperienceData from './data/stork-experience.json'
import {
  MIGRATION_DURATION_IN_FRAMES,
  MIGRATION_ZONE_EVENTS,
  MIGRATION_ZONE_LABEL_ANCHORS,
  MIGRATION_FPS,
  buildMigrationZoneLabelAnchors,
  buildMigrationZoneEvents,
  frameForTerm,
  termForFrame,
} from './remotion/migration-timeline.js'
import { AMAP_JSAPI_KEY, AMAP_WEB_KEY, configureAMapSecurity } from './config/amap.js'
import './styles.css'
import { renderWelcomeCover, initializeWelcomeCover } from './welcome.js'
import { createStorkJourneyScore } from './stork-journey-model.js'
import { createStorkZoneEffects } from './stork-journey-zone-effects.js'
import { constrainJourneyCamera } from './journey-camera-extent.js'
import { preloadStorkArtwork, storkBirdMarkup, syncStorkBird, syncStorkBirdCamera } from './stork-journey-bird.js'
import { createApplicationBriefController } from './application-briefs.js'

const storkJourneyScore = createStorkJourneyScore(migrationJourneysData.species['YR-C009'].terms, migrationJourneysData.species['YR-C009'].terms.map((_, index) => frameForTerm(index)))

const AMAP_PLACE_TEXT_ENDPOINT = 'https://restapi.amap.com/v5/place/text'
const AMAP_REVERSE_GEOCODE_ENDPOINT = 'https://restapi.amap.com/v3/geocode/regeo'
const AMAP_LOADER_URL = 'https://webapi.amap.com/loader.js'
configureAMapSecurity()

const wetlands = wetlandsData.wetlands
const wetlandsById = new Map(wetlands.map((wetland) => [wetland.id, wetland]))
const specimenBirds = birdsData.birds
const catalogBirds = birdsData.catalog ?? []
const specimenByLatin = new Map(specimenBirds.map((bird) => [bird.latin, bird]))
const primaryBirds = catalogBirds.filter((bird) => bird.tier === 'primary').map((bird) => {
  const specimen = specimenByLatin.get(bird.latin)
  return specimen && Number.isFinite(specimen.arrival) && Number.isFinite(specimen.departure)
    ? { ...bird, arrival: specimen.arrival, departure: specimen.departure, phenologyStatus: 'demonstration' }
    : bird
})
const catalogLatins = new Set(catalogBirds.map((bird) => bird.latin))
const candidateBirds = specimenBirds.filter((bird) => bird.tier === 'candidate' && !catalogLatins.has(bird.latin))
const explorerBirds = [...catalogBirds, ...candidateBirds]
const birdsById = new Map([...catalogBirds, ...specimenBirds].map((bird) => [bird.id, bird]))
const birdWetlands = (bird) => bird?.mappedWetlandIds ?? bird?.wetlands ?? []
const habitatBirdRoleRecords = habitatBirdRolesData.records ?? []
const habitatBirdRolesByWetland = new Map()
habitatBirdRoleRecords.forEach((record) => {
  if (!habitatBirdRolesByWetland.has(record.wetlandId)) habitatBirdRolesByWetland.set(record.wetlandId, [])
  habitatBirdRolesByWetland.get(record.wetlandId).push(record)
})
const habitatRoleOrder = ['breeding', 'stopover', 'wintering', 'resident']
const habitatRoleLabels = { breeding: '繁殖', stopover: '停歇', wintering: '越冬', resident: '留居' }
const terms = solarTermsData.terms
const termCalendar = solarTermsData.dates ?? terms.map((term) => ({ term, lunar: '', gregorian: '' }))
const termDate = (index = 0) => termCalendar[index] ?? termCalendar[0]
const habitatCheckBirds = catalogBirds.filter((bird) => bird.tier === 'primary')
const habitatCheckByBird = habitatCheckData.birds ?? {}
const primaryBirdById = new Map(primaryBirds.map((bird) => [bird.id, bird]))
const migrationBirds = migrationEnsembleData.birds ?? []
const migrationBirdById = new Map(migrationBirds.map((bird) => [bird.birdId, bird]))
const migrationPointBirds = migrationEnsemblePointsData.birds ?? []
const migrationPointsById = new Map(migrationPointBirds.map((bird) => [bird.birdId, bird]))
const migrationResearchById = new Map((migrationEnsembleResearchData.birds ?? []).map((bird) => [bird.birdId, bird]))
const migrationRouteRecords = migrationRouteEvidenceData.routes ?? []
const migrationRoutesByBirdId = new Map()
migrationRouteRecords.forEach((route) => {
  if (!migrationRoutesByBirdId.has(route.birdId)) migrationRoutesByBirdId.set(route.birdId, [])
  migrationRoutesByBirdId.get(route.birdId).push(route)
})
const migrationRouteSeasonLabels = { spring: '春季', autumn: '秋季' }
const isResidentMigrationBird = (record) => {
  const research = migrationResearchById.get(record?.birdId)
  return research?.profile === 'resident' || research?.stayType === 'resident'
}
const migratoryBirds = migrationBirds.filter((record) => !isResidentMigrationBird(record))
const migrationSharedSources = migrationEnsembleResearchData.sharedSources ?? []
const migrationSpeciesSources = (migrationEnsembleResearchData.birds ?? []).flatMap((bird) => bird.sources ?? [])
const migrationSourceById = new Map(migrationSharedSources.map((source) => [source.id, source]))
migrationSpeciesSources.forEach((source) => { if (!migrationSourceById.has(source.id)) migrationSourceById.set(source.id, source) })
const migrationSourceKindLabels = {
  'species-account': '物种资料',
  'wetland-network': '湿地与种群',
  'flyway-context': '迁飞区背景',
  'tracking-repository': '公开追踪',
  'china-policy': '中国保护资料',
}
const migrationThreatEvidence = migrationThreatEvidenceData.evidence ?? []
const migrationJourneyProfiles = new Map(Object.values(migrationJourneysData.species ?? {}).map((profile) => [profile.birdId, profile]))
const migrationJourneySources = new Map((migrationJourneysData.sources ?? []).map((source) => [source.id, source]))
const journeyContextCities = (() => {
  const overviewDefaults = new Set(['beijing', 'harbin', 'shanghai', 'wuhan', 'guangzhou', 'ulaanbaatar'])
  const provinceStyleCityIds = new Set(['beijing', 'tianjin', 'chongqing'])
  const byId = new Map((migrationJourneysData.contextCities ?? []).map((city) => [city.id, { ...city, showMainLabel: !['xian', 'wuhan'].includes(city.id), showOverviewLabel: overviewDefaults.has(city.id), tier: city.className === 'major' ? 'major' : 'reference' }]))
  ;(eastAsiaMigrationAnnotations.cities ?? []).forEach((city) => {
    const existing = byId.get(city.id)
    byId.set(city.id, { ...existing, ...city, name: city.nameZh, sublabel: city.nameEn, position: city.position })
  })
  return [...byId.values()].filter((city) => !provinceStyleCityIds.has(city.id))
})()
const journeyContextWetlands = eastAsiaMigrationAnnotations.wetlands ?? []
const journeyMountainLabels = eastAsiaMigrationAnnotations.mountainLabels ?? []
const journeySeaLabels = eastAsiaMigrationAnnotations.seaLabels ?? []
const journeyProvinceLabels = eastAsiaProvinceAnnotations.labels ?? []
// Country polygons are closed rings, so China's polygon cannot be used as a
// national-boundary stroke: it would incorrectly style the coastline and
// Taiwan as international borders. China uses a dedicated open land-boundary
// line; Taiwan, Hong Kong and Macao remain province/coastline context only.
const journeyExcludedInternationalBoundaryNames = new Set(['中华人民共和国', '中华民国', '香港', '澳门'])
const journeyCapitalIds = new Set((eastAsiaMigrationCapitals.capitals ?? []).map((capital) => capital.id))
const journeyCapitalAnnotations = (() => {
  return (eastAsiaMigrationCapitals.capitals ?? [])
    .filter((capital) => !capital.provinceLabel)
    .map((capital) => ({ ...capital, position: capital.position, showPoint: true }))
})()
const storkExperienceStages = storkExperienceData.stages ?? []

// These are only search guides. Each Yellow River label is snapped to the
// nearest segment explicitly marked as main_stem in rivers-major.geojson.
const yellowRiverLabelGuides = [
  // Cartographic anchors for repeated river-name labels. The first three
  // follow meaningful hydrologic transitions instead of arbitrary thirds.
  { id: 'upper-source', position: [35.18, 99.25], overview: true },
  { id: 'upper-middle-boundary', position: [40.32, 111.34], overview: true },
  { id: 'middle-lower-boundary', position: [34.9, 113.6], overview: true },
  { id: 'ningxia', position: [37.55, 105.85], overview: false },
  { id: 'lower', position: [36.35, 116.65], overview: true },
  { id: 'estuary', position: [37.72, 118.55], overview: false },
]

const birdImages = {
  'oriental-stork': '/assets/birds/catalog/YR-C009-default-uniform-v1.png',
  swan: '/assets/birds/catalog/YR-C012-default-uniform-v1.png',
  crane: '/assets/birds/catalog/YR-C005-default-uniform-v1.png',
  'black-stork': '/assets/birds/catalog/YR-C010-default-uniform-v1.png',
  spoonbill: '/assets/birds/catalog/YR-C042-default-uniform-v1.png',
  avocet: '/assets/birds/catalog/avocet-default-uniform-v1.png',
}
const ORIENTAL_STORK_FLIGHT_GIF = '/assets/birds/catalog/YR-C009-flight.gif'
const GREAT_BUSTARD_FLIGHT_GIF = '/assets/birds/catalog/YR-C008-flight.gif'
const ORIENTAL_STORK_STATIC_IMAGE = '/assets/birds/catalog/YR-C009-default-uniform-v1.png'
const birdImageStatus = (bird) => bird?.imageStatus || (birdImages[bird?.id] ? 'transparent-specimen' : 'unavailable')
const birdImagePath = (bird, sex = 'male') => {
  const status = birdImageStatus(bird)
  if (status !== 'transparent-specimen' && status !== 'generated-plate') return null
  const variants = bird?.imageVariants || {}
  return variants[sex] || variants[bird?.defaultSex] || variants.default || bird?.imagePath || birdImages[bird?.id] || null
}
const birdGroupColors = {
  '鹤类': '#bd8b48',
  '鹳类': '#d26b4b',
  '雁鸭类': '#3f7f86',
  '鸥类': '#6c8d76',
  '鸻鹬类': '#8b6e62',
  '䴙䴘类': '#648a85',
  '鹭类': '#a56f58',
  '猛禽类': '#735c67',
  '其他珍稀水禽': '#597c83',
  '秧鸡类': '#7d8b5f',
  '鸨类': '#a88a57',
  '翠鸟类': '#3f8f9c',
}
const birdColor = (bird) => bird?.color ?? birdGroupColors[bird?.group] ?? '#6e8c84'
// Developer tools are opt-in and URL-scoped so the public showcase remains clean.
const developerParams = new URLSearchParams(window.location.search)
const developerMode = developerParams.get('dev') || ''
const zoneDrawingDev = developerMode === 'zones'
const zoneDrawingSpecies = developerParams.get('species') || 'YR-C009'
const zoneDrawingSpeciesName = zoneDrawingSpecies === 'YR-C008' ? '大鸨 · Otis tarda' : '东方白鹳 · Ciconia boyciana'
const zoneDrawingStorageKey = `migration-zone-draft-${zoneDrawingSpecies}`
const leaveDeveloperMode = () => {
  const url = new URL(window.location.href)
  url.searchParams.delete('dev')
  window.location.assign(`${url.pathname}${url.search}${url.hash}`)
}

const state = {
  view: 'home',
  viewsCollapsed: false,
  homeSidebarCollapsed: false,
  selectedWetland: null,
  selectedBird: null,
  birdSearch: '',
  birdGroup: 'all',
  birdProtection: 'all',
  birdResidency: 'all',
  birdStatus: 'all',
  // 群像从立春开始；个体迁徙进入时仍会按自身时间轴重置。
  termIndex: 0,
  migrationFrame: frameForTerm(0),
  playing: false,
  migrationMode: 'group',
  migrationModeChooserOpen: false,
  ensembleScoreOpen: false,
  ensembleFocusBirdId: null,
  ensembleContext: null,
  ensembleFilter: 'all',
  ensembleDashboardExpanded: false,
  ensembleMotionPaused: false,
  experienceBirdId: 'YR-C009',
  experienceBirdDataStatus: 'available',
  experienceWetlandId: 'w13',
  experienceScenario: 'current',
  experienceStage: 'yellow-river',
  experienceRouteId: 'ANNUAL',
  experienceProgress: 0,
  experiencePlaying: false,
  experienceJourneyActive: false,
  experienceFollowMode: 'follow',
  showJourneyZones: true,
  showTerrain: true,
  showWater: true,
  showWetlandRasterOutside: true,
  showGeoUnits: true,
  habitatGuideActive: false,
  habitatGuideTargetId: null,
  habitatBirdReturnWetlandId: null,
  habitatCloseupActive: false,
  habitatCloseupWetlandId: null,
  habitatQualityActive: false,
  habitatQualitySiteId: null,
  habitatQualityYear: habitatQualityData.defaultYear,
  journeyZoneState: {
    activeZoneId: null,
    revealedZoneIds: [],
    queuedZoneIds: [],
    lockReason: null,
    pendingFrame: null,
  },
  amapLookup: { wetlandId: null, status: 'idle', records: [], address: '', message: '' },
}
const animatedJourneySpecies = new Set(['YR-C009', 'YR-C008'])
const desktopMigrationTimelineEnabled = () => window.innerWidth >= 901 && animatedJourneySpecies.has(state.experienceBirdId)
const storkBehaviorEnabled = () => desktopMigrationTimelineEnabled() && state.experienceBirdId === 'YR-C009'
const journeyDesktopContextEnabled = () => window.innerWidth >= 901

const app = document.querySelector('#app')
app.innerHTML = `
  ${renderWelcomeCover()}
  <div class="shell">
    <header class="topbar">
      <div class="brand-lockup">
        <div class="brand-mark" aria-hidden="true">
          <span class="brand-mark-lines"><b>YELLOW</b><b>RIVER</b><b>BIRDS</b></span>
        </div>
        <div class="brand-copy">
          <h1>黄河流域候鸟生境与动态迁徙可视化平台</h1>
        </div>
      </div>
      <div class="top-meta">
        <span class="status-dot"></span>
        <span id="top-status-label">全流域浏览</span>
      </div>
    </header>

    <main class="workspace">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-home-bar">
          <span>视角选择</span>
          <button class="sidebar-collapse-button" id="sidebar-collapse" type="button" aria-controls="sidebar" aria-expanded="true" title="收起侧边栏" aria-label="收起侧边栏">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="1.6"/><path d="M9.5 4.5v15M16 9l-3 3 3 3"/></svg>
            <span>收起</span>
          </button>
        </div>
        <div class="sidebar-intro">
          <h2 id="panel-title">黄河流域候鸟生境与迁徙</h2>
          <p id="panel-copy">从节气、湿地与物种三条线索，认识黄河流域的候鸟迁徙。</p>
        </div>

        <div class="sidebar-breadcrumb hidden" id="sidebar-breadcrumb" aria-live="polite">
          <button type="button" id="sidebar-breadcrumb-back" aria-label="返回上一级">←</button>
          <span id="sidebar-breadcrumb-label">视角选择</span>
        </div>

        <nav class="view-switcher" id="view-switcher" aria-label="地图视角">
          <button class="view-button" data-view="bird"><span class="view-index">01</span><span><strong>候鸟</strong><small>物种与关联节点</small></span><span class="arrow">↗</span></button>
          <button class="view-button" data-view="wetland"><span class="view-index">02</span><span><strong>生境</strong><small>沿黄停歇网络</small></span><span class="arrow">↗</span></button>
          <button class="view-button" data-view="solar"><span class="view-index">03</span><span><strong>迁徙</strong><small>节气驱动的移动节律</small></span><span class="arrow">↗</span></button>
          <button class="views-expand-button" id="expand-views" type="button" aria-label="返回视角选择"><span aria-hidden="true">←</span><span><strong>返回上一级</strong><small>视角选择</small></span></button>
        </nav>


        <section class="panel-section map-source-panel" id="map-source-panel" aria-labelledby="map-source-title">
          <div class="map-source-heading">
            <h3 id="map-source-title">地图数据来源</h3>
            <span>资料来源</span>
          </div>
          <div class="map-source-groups" id="map-source-groups" aria-live="polite">
            <p class="map-source-loading">正在读取来源台账…</p>
          </div>
        </section>


        <section class="panel-section hidden" id="wetland-panel">
          <div class="wetland-search-head"><span><strong>生境节点</strong><small>搜索名称或省份</small></span></div>
          <label class="bird-search-wrap"><span class="sr-only">搜索湿地</span><input id="wetland-search" type="search" placeholder="搜索湿地名称或省份" autocomplete="off" /></label>
          <div class="wetland-search-list" id="wetland-search-list"></div>
        </section>

        <section class="panel-section hidden" id="bird-panel">
          <div class="bird-explorer-head">
            <span><strong>候鸟图鉴</strong><small>按名称、类群与保护级别检索</small></span>
            <button class="catalog-fullscreen-toggle" id="toggle-catalog-fullscreen" type="button" aria-pressed="false"><i aria-hidden="true">⤢</i><b>全屏查看</b></button>
          </div>
          <div class="bird-explorer-controls">
            <label class="bird-search-wrap"><span class="sr-only">搜索鸟种</span><input id="bird-search" type="search" placeholder="搜索中文名或拉丁学名" autocomplete="off" /></label>
            <div class="bird-filter-row">
              <select id="bird-group-filter" aria-label="按类群筛选"><option value="all">全部类群</option></select>
              <select id="bird-protection-filter" aria-label="按保护级别筛选"><option value="all">全部保护级别</option></select>
              <select id="bird-residency-filter" aria-label="按居留型筛选"><option value="all">全部居留型</option></select>
            </div>
          <div class="bird-list-summary" id="bird-list-summary"></div>
          </div>
          <div class="bird-list" id="bird-list"></div>
        </section>

        <section class="panel-section bird-detail-panel hidden" id="bird-detail-panel"></section>
        <section class="panel-section detail-panel hidden" id="detail-panel"></section>
        <section class="panel-section migration-panel hidden" id="migration-panel">
          <div class="migration-mode-compact" role="tablist" aria-label="迁徙叙事模式">
            <button class="migration-mode-tab active" type="button" data-migration-mode="group">群像</button>
            <button class="migration-mode-tab" type="button" data-migration-mode="individual">迁徙模拟</button>
          </div>
          <div id="migration-group-content">
            <div class="ensemble-context-line"><span><small>当前节气</small><strong id="ensemble-term-title">立冬</strong></span><em id="ensemble-current-label"></em><span class="ensemble-context-actions"><button class="ensemble-dashboard-toggle" id="open-ensemble-dashboard" type="button" aria-expanded="false">放大总台</button><a class="ensemble-fullscreen-button" id="open-ensemble-video" href="/assets/migration/migration-ensemble-asia.mp4" target="_blank" rel="noopener noreferrer" aria-label="全屏查看迁徙群像"><b>全屏</b></a></span></div>
            <div class="ensemble-dashboard-head" id="ensemble-dashboard-head">
              <button id="close-ensemble-dashboard" type="button">返回迁徙视角</button>
              <span><strong>${migrationBirds.length} 种流域鸟类总台</strong><small id="ensemble-dashboard-summary">当前节气 · 迁徙状态</small></span>
              <em id="ensemble-dashboard-term">立冬</em>
            </div>
            <div class="ensemble-phase-counts" id="ensemble-phase-counts"></div>
            <div class="ensemble-filter-tabs" role="tablist" aria-label="群像鸟种筛选"><button type="button" data-ensemble-filter="all" class="active">全部</button><button type="button" data-ensemble-filter="inside">地图内</button><button type="button" data-ensemble-filter="moving">迁徙中</button><button type="button" data-ensemble-filter="staying">停留中</button></div>
            <div class="ensemble-route-ledger" aria-label="代表性迁徙路线统计"><span><i class="spring"></i>春季实线</span><span><i class="autumn"></i>秋季虚线</span><small id="ensemble-route-count">${migratoryBirds.length} 种 · ${migrationRouteRecords.length} 条代表性路线</small></div>
            <div class="ensemble-roster" id="ensemble-roster"></div>
            <div class="ensemble-focus" id="ensemble-focus" role="region" aria-live="polite" aria-label="鸟种迁徙档案"></div>
            <details class="sidebar-disclosure ensemble-score-disclosure"><summary><span>24节气图谱</span><small>节气与鸟种联动</small></summary><div class="disclosure-content"><button class="ensemble-score-button" id="open-ensemble-score" type="button"><span><strong>打开24节气图谱</strong><small>点击格点定位对应鸟种</small></span><i aria-hidden="true">↗</i></button></div></details>
            <div class="evidence-drawer ensemble-source-drawer" id="ensemble-source-drawer"><details><summary><span>数据来源</span><small>物种资料 · 迁徙研究 · 威胁证据</small></summary><div class="evidence-content"><p class="ensemble-source-intro">状态依据物种分布、季节窗口、迁飞区和黄河湿地资料换算到二十四节气。点位是代表性锚点，用于讲述节律，不等同于单只个体 GPS 航迹；${migratoryBirds.length} 种迁徙鸟另配 ${migrationRouteRecords.length} 条春、秋代表性路线，来源与置信度可逐条查验。威胁数值标注了直接证据与区域代理证据。</p><div class="ensemble-source-list" id="ensemble-source-list"></div></div></details></div>
          </div>
          <div class="hidden" id="migration-individual-content">
            <div class="experience-profile">
              <div class="experience-profile-portrait"><img id="experience-profile-image" src="/assets/birds/catalog/YR-C009-default-uniform-v1.png" alt="东方白鹳透明标本图" /></div>
              <div class="experience-profile-copy"><span class="section-kicker">单一物种观察</span><h3 id="experience-profile-name">东方白鹳</h3><em id="experience-profile-latin">Ciconia boyciana</em><p id="experience-profile-copy">一只东方白鹳的代表性迁徙叙事</p></div>
              <label class="experience-profile-select"><span>选择鸟类</span><select id="experience-bird-select" aria-label="选择鸟类"></select></label>
            </div>
            <details class="experience-disclaimer sidebar-disclosure"><summary><span>叙事说明</span><small>位置为代表性转换</small></summary><div class="disclosure-content"><p>路线依据公开分布与保护区资料概括，不代表某一只真实个体的 GPS 航迹。</p></div></details>
            <div class="experience-stage-nav" id="experience-stage-nav" aria-label="年度迁徙资料"></div>
            <article class="experience-stage-card" id="experience-stage-card"></article>
            <div class="experience-overview-map" id="experience-overview-map"></div>
            <div class="experience-section-title experience-term-index-heading"><span>24 节气位置</span><small>点击节气跳转旅程</small></div>
            <div class="experience-sites" id="experience-sites"></div>
            <section class="migration-risk-dossier" id="migration-risk-dossier" aria-labelledby="migration-risk-title">
              <header class="migration-risk-heading">
                <div>
                  <span class="migration-risk-kicker" id="migration-risk-kicker">迁徙压力资料</span>
                  <h3 id="migration-risk-title">易遭受风险</h3>
                  <p>当前物种在迁徙网络中可能遭遇的风险信号。</p>
                </div>
                <span class="migration-risk-badge">证据汇编</span>
              </header>
              <div class="migration-risk-signals" id="migration-risk-signals" aria-label="风险证据摘要"></div>
              <div class="migration-risk-list" id="migration-risk-list"></div>
              <details class="migration-risk-boundary">
                <summary><span>研究边界</span><small>怎么理解这些数值</small></summary>
                <div>
                  <p>“暴露”表示巢址、湿地或迁飞网络与压力源的空间共现，不等于碰撞、死亡或因果效应。</p>
                  <p>物种直接证据、类群证据与迁飞区代理证据分开标注；节气点仍是代表性季节锚点。</p>
                </div>
              </details>
            </section>
            <div class="evidence-drawer experience-source-drawer" id="evidence-drawer"></div>
            <div class="experience-section-title experience-risk-heading"><span>生境与风险</span><small>随当前位置更新</small></div>
            <div class="experience-metrics" id="experience-metrics"></div>
            <button class="scenario-toggle" id="scenario-toggle" type="button"><span><strong>当前压力</strong><small>切换保护停歇地情景</small></span><i aria-hidden="true">↔</i></button>
          </div>
        </section>

        <div class="sidebar-footer"><span class="footer-rule"></span><span>黄河流域 · WGS 84 · 2026</span></div>
      </aside>

      <section class="map-stage">
        <button class="sidebar-expand-button" id="sidebar-expand" type="button" aria-controls="sidebar" aria-expanded="true" aria-label="展开侧边栏" title="展开侧边栏">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="1.6"/><path d="M9.5 4.5v15M12.5 9l3 3-3 3"/></svg>
        </button>
        <div class="journey-camera-surface" id="journey-camera-surface">
          <div class="amap-group-surface" id="amap-group-map" aria-hidden="true"></div>
          <div class="amap-habitat-surface" id="amap-habitat-map" aria-hidden="true"></div>
          <div id="map" aria-label="黄河候鸟迁徙互动地图"></div>
        </div>
        <section class="habitat-closeup-caption" id="habitat-closeup-caption" aria-hidden="true">
          <span>生境近观</span>
          <strong id="habitat-closeup-name">生境近景</strong>
          <small id="habitat-closeup-context">沿黄候鸟生境</small>
        </section>
        <aside class="habitat-closeup-legend" id="habitat-closeup-legend" aria-label="生境近景图例" aria-hidden="true">
          <header><strong>近景图例</strong><small>近景图册</small></header>
          <div class="habitat-closeup-legend-grid">
            <span><i class="closeup-lake"></i>湖泊</span>
            <span><i class="closeup-river"></i>河流</span>
            <span><i class="closeup-reservoir"></i>水库 / 坑塘</span>
            <span><i class="closeup-marsh"></i>草本沼泽</span>
            <span><i class="closeup-coastal"></i>滨海沼泽</span>
            <span><i class="closeup-buildings"></i>3D 楼块</span>
          </div>
        </aside>
        <div class="map-frame" aria-hidden="true"><span class="frame-label frame-north" id="frame-north">44°N</span><span class="frame-label frame-south" id="frame-south">32°N</span><span class="frame-label frame-west" id="frame-west">90°E</span><span class="frame-label frame-east" id="frame-east">120°E</span></div>
        <section class="habitat-check-overlay" id="habitat-check-overlay" aria-live="polite"></section>
        <section class="habitat-guide" id="habitat-guide" aria-hidden="true">
          <div class="habitat-guide-spotlight" aria-hidden="true"></div>
          <div class="habitat-guide-card" role="dialog" aria-labelledby="habitat-guide-title" aria-describedby="habitat-guide-description">
            <h2 id="habitat-guide-title">从一处生境开始</h2>
            <p id="habitat-guide-description">点击水纹标识，查看水体类型、鸟类记录与代表物种。</p>
            <div class="habitat-guide-actions">
              <span id="habitat-guide-target-name">选择一处生境</span>
              <button id="habitat-guide-skip" type="button">跳过引导</button>
            </div>
          </div>
        </section>
        <section class="ensemble-term-notice" id="ensemble-term-notice" aria-live="assertive" aria-hidden="true">
          <span class="ensemble-term-notice-index" aria-hidden="true"><small id="ensemble-term-notice-season">春季</small><b id="ensemble-term-notice-sequence">01 / 24</b></span>
          <span class="ensemble-term-notice-copy">
            <span><strong id="ensemble-term-notice-name">春分</strong></span>
            <small id="ensemble-term-notice-meta">03 月 20 日 · 农历二月初二</small>
          </span>
          <i class="ensemble-term-notice-progress" aria-hidden="true"></i>
        </section>
        <aside class="ensemble-state-legend" id="ensemble-state-legend" aria-label="群像迁徙科学图例">
          <div class="ensemble-state-legend-head"><strong>迁徙图例</strong><small>季节关系示意</small></div>
          <div class="ensemble-state-legend-grid">
            <span class="legend-symbol-row"><i class="legend-growth-ribbon"></i><b>迁徙路径</b><small>粗端起点，尖端为方向</small></span>
            <span class="legend-symbol-row"><i class="legend-flight-bird"></i><b>当前鸟位</b><small>动画中的实时位置</small></span>
            <span class="legend-symbol-row"><i class="legend-bird-stack"></i><b>湿地节点</b><small>数字为本节气鸟种数</small></span>
          </div>
          <div class="ensemble-state-key" aria-label="迁徙阶段颜色"><span><i class="arrival"></i>迁入</span><span><i class="stay"></i>停留</span><span><i class="departure"></i>迁出</span></div>
          <div class="ensemble-season-key" aria-label="代表性迁徙路线线型"><span><i class="spring"></i>春季 · 实线</span><span><i class="autumn"></i>秋季 · 虚线</span></div>
          <p>${migratoryBirds.length} 种迁徙鸟各配春、秋一条代表性季节路线（共 ${migrationRouteRecords.length} 条），默认不叠加；选中鸟种后显示该鸟种两条路线。路线为物种层面示意，不等同于单只个体 GPS 追踪航迹。</p>
        </aside>
        <section class="ensemble-context-drawer" id="ensemble-context-drawer" aria-live="polite" aria-hidden="true"></section>
        <aside class="journey-zone-legend" id="journey-zone-legend" aria-label="迁徙四分区图例">
          <span>代表性分布区 · 四分区</span>
          <div><i class="breeding"></i><b>繁殖地</b></div>
          <div><i class="stopover"></i><b>停歇地</b></div>
          <div><i class="passage"></i><b>迁徙通道</b></div>
          <div><i class="wintering"></i><b>越冬地</b></div>
          <div><i class="mountains"></i><b>山脉骨架</b></div>
          <div><i class="wetlands"></i><b>重点湿地</b></div>
          <div><i class="seas"></i><b>海域定位</b></div>
        </aside>
        <div class="map-overlay-title"><span class="map-eyebrow">黄河生态图册 · 生境与迁徙</span><span class="map-title">黄河流域 · 候鸟生境与迁徙</span><span class="map-mode-chip" id="map-mode-chip">全流域总览</span></div>
        <div class="map-tools">
          <button class="icon-button" id="reset-map" title="回到全流域范围" aria-label="回到全流域范围"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><rect x="8.5" y="8.5" width="7" height="7" rx="1"/></svg></button>
          <button class="icon-button habitat-closeup-exit hidden" id="exit-habitat-closeup" title="返回流域地图" aria-label="返回流域地图"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5M11 6l-6 6 6 6"/></svg></button>
          <button class="icon-button habitat-guide-tool hidden" id="open-habitat-guide" title="查看生境引导" aria-label="查看生境引导"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.9.7c0 1.7-2.5 2-2.5 3.6"/><path d="M12 17.2h.01"/></svg></button>
          <button class="icon-button journey-tool hidden" id="journey-follow-toggle" title="切换跟踪视角" aria-label="切换跟踪视角"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></button>
          <button class="icon-button journey-tool hidden" id="journey-panorama" title="查看迁徙全景" aria-label="查看迁徙全景"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="M8 10h8M8 13.5h5"/></svg></button>
          <button class="icon-button journey-tool hidden" id="journey-zones-toggle" title="隐藏迁徙分区" aria-label="隐藏迁徙分区" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4 8 8-8 8-8-8 8-8Z"/><path d="M4 12h16M12 4v16"/></svg></button>
          <button class="icon-button journey-tool hidden" id="journey-exit" title="退出迁徙模拟" aria-label="退出迁徙模拟"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
          <button class="icon-button" id="toggle-map-layers" title="打开图层控制" aria-label="打开图层控制" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 4 8 4.5-8 4.5-8-4.5L12 4Z"/><path d="m4 12.5 8 4.5 8-4.5"/><path d="m4 16.5 8 4.5 8-4.5"/></svg></button>
          <div class="map-layer-menu" id="map-layer-menu" hidden>
            <div class="map-layer-menu-heading"><span>图层</span><small>地图背景</small></div>
            <button class="layer-toggle active" id="toggle-terrain" type="button" aria-pressed="true"><i>⌁</i><span>地形纹理</span></button>
            <button class="layer-toggle active" id="toggle-wetland-raster" type="button" aria-pressed="true"><i>▧</i><span>湿地分类</span></button>
            <button class="layer-toggle active" id="toggle-water" type="button" aria-pressed="true"><i>≋</i><span>水体与水系</span></button>
            <button class="layer-toggle active" id="toggle-geo-units" type="button" aria-pressed="true"><i>⌖</i><span>地理单元</span></button>
            <button class="layer-toggle" id="toggle-base-legend" type="button" aria-pressed="false"><i>≡</i><span>底图图例</span></button>
          </div>
        </div>
        ${zoneDrawingDev ? `<aside class="zone-draw-panel" id="zone-draw-panel" aria-label="分区绘制开发工具">
          <div class="zone-draw-heading"><span>DEVELOPER TOOL · LASSO ON</span><strong>${zoneDrawingSpeciesName}四分区套索</strong><small>点击描点，靠近边界自动吸附 · 双击或点击起点闭合</small></div>
          <label class="zone-draw-species">当前绘制物种<select id="zone-draw-species" aria-label="选择绘制物种"><option value="YR-C009" ${zoneDrawingSpecies === 'YR-C009' ? 'selected' : ''}>东方白鹳 · Ciconia boyciana</option><option value="YR-C008" ${zoneDrawingSpecies === 'YR-C008' ? 'selected' : ''}>大鸨 · Otis tarda</option></select></label>
          <div class="zone-draw-zones" role="tablist" aria-label="选择要绘制的分区">
            <button type="button" class="is-active" data-draw-zone="breeding"><i></i>繁殖地</button>
            <button type="button" data-draw-zone="stopover"><i></i>停歇地</button>
            <button type="button" data-draw-zone="passage"><i></i>迁徙通道</button>
            <button type="button" data-draw-zone="wintering"><i></i>越冬地</button>
          </div>
          <div class="zone-draw-actions"><button type="button" id="zone-draw-undo">撤销点</button><button type="button" id="zone-draw-finish">完成闭合</button><button type="button" id="zone-draw-new">新增多边形</button><button type="button" id="zone-draw-clear">清空当前</button><button type="button" class="primary" id="zone-draw-export">导出 GeoJSON</button></div>
          <div class="zone-draw-status" id="zone-draw-status">当前：繁殖地 · 多边形 1 · 0 个控制点</div>
          <div class="zone-draw-footer"><span>启动开关：网址参数 <code>dev=zones</code></span><button type="button" id="zone-draw-exit">退出开发模式</button></div>
        </aside>` : ''}
        <div class="map-legend" id="map-legend">
          <button class="legend-toggle" id="toggle-legend" type="button" aria-expanded="true" aria-controls="legend-content"><span id="map-legend-title">图例 · 全流域</span><span class="legend-toggle-mark">−</span></button>
          <div class="legend-content" id="legend-content">
            <div class="legend-desktop-content">
              <ul class="legend-ordered-list" id="map-legend-list" role="list" aria-label="当前视角地图图例" aria-live="polite"></ul>
            </div>
            <div class="legend-mobile-content">
              <div class="legend-group-title">黄河流域湿地 / 水体分类</div>
              <div class="wetland-water-legend-grid" data-wetland-water-legend aria-live="polite"></div>
              <div class="legend-source-note wetland-water-legend-note">正在读取分类图例…</div>
              <div class="legend-divider"></div>
              <div class="legend-group-title">自然地理单元</div>
              <div class="geo-unit-legend-grid" aria-label="自然地理单元图例">
                <span><i style="--geo-swatch:#d3e1dc"></i>青藏高原</span>
                <span><i style="--geo-swatch:#c6a36c"></i>黄土高原</span>
                <span><i style="--geo-swatch:#a5c887"></i>宁夏平原</span>
                <span><i style="--geo-swatch:#5f9f7d"></i>河套平原</span>
                <span><i style="--geo-swatch:#78adbf"></i>黄河三角洲</span>
              </div>
              <div><span class="legend-line legend-basin-boundary"></span><span>黄河流域实线边界</span></div>
              <div class="legend-source-note">色面为地貌范围提示，边缘采用柔性过渡；流域外弱化，不代表法定范围。</div>
              <div><span class="legend-city-symbol" aria-hidden="true"><i class="major"></i><i class="standard"></i></span><span>菱形省会 · 圆点市级城市</span></div>
              <div class="legend-source-note">市级城市默认点上 / 下居中；发生遮挡时启用引线。</div>
              <div class="legend-divider"></div>
              <div><span class="legend-wetland-button" aria-hidden="true"><i></i><i></i><i></i></span><span>湿地按钮 · 点击查看详情</span></div>
              <div class="legend-note">实色水体面可点击；生境水体与湿地按钮联动。</div>
              <div><span class="legend-wetland-button legend-wetland-context-button" aria-hidden="true"><i></i><i></i><i></i></span><span>流域外迁飞关联湿地</span></div>
              <div><span class="river-rank-sample" aria-hidden="true"><i class="rank-1"></i><i class="rank-2"></i><i class="rank-3"></i><i class="rank-4"></i></span><span>一级至四级水系</span></div>
              <div><span class="legend-line legend-river-outside"></span><span>流域外水系背景</span></div>
              <div><span class="legend-halo"></span><span>当前关联</span></div>
            </div>
          </div>
        </div>
        <div class="map-compass" aria-label="指北针，地图保持北向上" role="img">
          <span class="map-compass-label" aria-hidden="true">N</span>
          <svg class="map-compass-needle" viewBox="0 0 36 56" aria-hidden="true" focusable="false">
            <path class="map-compass-axis" d="M18 4V52" />
            <path class="map-compass-north" d="M18 3 27 32 18 27 9 32Z" />
            <path class="map-compass-south" d="M18 53 9 32 18 37 27 32Z" />
            <circle class="map-compass-hub" cx="18" cy="32" r="2.1" />
          </svg>
        </div>
        <div class="scale-note" id="map-scale" aria-label="动态地图比例尺">
          <span class="scale-distance" id="scale-distance">500 km</span>
          <div class="scale-graphic" id="scale-graphic">
            <span class="scale-zero">0</span>
            <span class="scale-bar" id="scale-bar" aria-hidden="true"><i aria-hidden="true"></i></span>
            <span class="scale-end" id="scale-end">500 km</span>
          </div>
          <span class="scale-caption">动态线性比例尺</span>
        </div>
      </section>
    </main>

    <section class="habitat-bird-transition-layer" id="habitat-bird-transition" aria-hidden="true"></section>

    <section class="ensemble-score-drawer" id="ensemble-score-drawer" aria-hidden="true">
      <div class="ensemble-score-header"><span><small>点击格点定位鸟种与节气</small><strong>24节气迁徙图谱</strong></span><div class="ensemble-score-legend" aria-label="图谱图例"><span><i class="arrival"></i>到达</span><span><i class="stay"></i>停留</span><span><i class="departure"></i>离开</span><span><i class="outside"></i>流域外</span></div><button id="close-ensemble-score" type="button" aria-label="收起24节气图谱"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
      <div class="ensemble-score-grid" id="ensemble-score-grid"></div>
    </section>

    <section class="timeline hidden" id="timeline">
      <div class="timeline-intro"><span class="section-kicker">节气与迁徙</span><strong id="term-name">立冬</strong><span id="term-index">农历九月廿九</span><small id="term-status">当前迁徙阶段 · 关联节点 0</small></div>
      <div class="timeline-track-wrap"><div class="timeline-track" id="term-track"></div><input id="term-slider" type="range" min="0" max="23" value="18" aria-label="候鸟迁徙时间轴" /></div>
      <div class="timeline-actions"><button class="step-button" id="prev-term" title="上一个迁徙阶段">←</button><button class="play-button" id="play-term"><span>▶</span> 演示迁徙节律</button><button class="step-button" id="next-term" title="下一个迁徙阶段">→</button></div>
    </section>
  </div>
`

// The atlas has multiple nested detail levels. Keep those levels in the
// browser history so Back/Escape, the sidebar breadcrumb, and map chrome all
// resolve to the same previous state instead of each inventing its own exit.
const navigationStateKey = 'qianling-atlas'
let restoringNavigation = false
let revealViewChooserAfterRestore = false
const navigationSnapshot = () => ({
  view: state.view,
  selectedBird: state.selectedBird,
  selectedWetland: state.selectedWetland,
  migrationMode: state.migrationMode,
  experienceJourneyActive: state.experienceJourneyActive,
  habitatBirdReturnWetlandId: state.habitatBirdReturnWetlandId,
})
const navigationHash = (route) => {
  if (!route || route.view === 'home') return '#home'
  if (route.view === 'bird') return route.selectedBird ? `#bird/${encodeURIComponent(route.selectedBird)}` : '#bird'
  if (route.view === 'wetland') return route.selectedWetland ? `#wetland/${encodeURIComponent(route.selectedWetland)}` : '#wetland'
  return route.migrationMode === 'individual' ? '#migration/follow' : '#migration'
}
const writeNavigationState = ({ replace = false } = {}) => {
  if (restoringNavigation) return
  const previous = window.history.state?.[navigationStateKey]
  const route = navigationSnapshot()
  const depth = replace ? 0 : Number(previous?.depth || 0) + 1
  const nextState = { [navigationStateKey]: { ...route, depth } }
  const url = new URL(window.location.href)
  url.hash = navigationHash(route)
  window.history[replace ? 'replaceState' : 'pushState'](nextState, '', url)
}
const routeFromLocation = () => {
  const saved = window.history.state?.[navigationStateKey]
  if (saved) return saved
  const [scope, id] = window.location.hash.replace(/^#/, '').split('/')
  if (scope === 'bird') return { view: 'bird', selectedBird: id ? decodeURIComponent(id) : null, selectedWetland: null, migrationMode: 'group' }
  if (scope === 'wetland') return { view: 'wetland', selectedWetland: id ? decodeURIComponent(id) : null, selectedBird: null, migrationMode: 'group' }
  if (scope === 'migration') return { view: 'solar', selectedWetland: null, selectedBird: null, migrationMode: 'group' }
  return { view: 'home', selectedWetland: null, selectedBird: null, migrationMode: 'group' }
}
const syncNavigationLabel = () => {
  const back = document.querySelector('#expand-views')
  if (back) {
    const strong = back.querySelector('strong')
    const small = back.querySelector('small')
    let context = 'default'
    if (state.selectedBird) context = 'bird'
    else if (state.selectedWetland) context = 'wetland'
    else if (state.view === 'solar' && (state.migrationMode === 'individual' || state.experienceJourneyActive)) context = 'solar'
    const labels = {
      wetland: ['查看其它生境', '返回生境列表'],
      bird: ['返回候鸟图鉴', '全部物种'],
      solar: ['返回迁徙总览', '群像与模拟'],
      default: ['切换视角', '候鸟 · 生境 · 迁徙'],
    }
    const [main, sub] = labels[context] || labels.default
    if (strong) strong.textContent = main
    if (small) small.textContent = sub
  }
  const label = document.querySelector('#top-status-label')
  if (!label) return
  if (state.selectedBird) label.textContent = `${birdsById.get(state.selectedBird)?.name || '候鸟'} · 关联节点`
  else if (state.selectedWetland) label.textContent = `${wetlandsById.get(state.selectedWetland)?.name || '生境'} · 节点详情`
  else if (state.view === 'solar') label.textContent = state.migrationMode === 'individual' ? '迁徙旅程 · 跟随模式' : '迁徙群像 · 节气演示'
  else if (state.view === 'wetland') label.textContent = '生境节点模式'
  else if (state.view === 'bird') label.textContent = '候鸟关联模式'
  else label.textContent = '全流域探索模式'
}
const restoreNavigation = (route) => {
  const next = route || { view: 'home', migrationMode: 'group' }
  const view = ['home', 'bird', 'wetland', 'solar'].includes(next.view) ? next.view : 'home'
  restoringNavigation = true
  if (view === 'solar') {
    state.selectedBird = null
    state.selectedWetland = null
    state.habitatBirdReturnWetlandId = null
    const targetMigrationMode = next.migrationMode === 'individual' ? 'individual' : 'group'
    if (targetMigrationMode === 'group' && state.migrationMode === 'individual') {
      state.migrationMode = 'group'
      exitJourneyMode()
    } else if (targetMigrationMode === 'individual' && state.migrationMode !== 'individual') {
      state.migrationMode = 'individual'
      enterJourneyMode()
    }
    switchView(view, { history: false })
    state.migrationModeChooserOpen = false
    renderMigrationPanel({ deferExperience: targetMigrationMode === 'individual' })
    renderTermUI()
  } else {
    state.selectedBird = null
    state.selectedWetland = null
    state.habitatBirdReturnWetlandId = null
    renderDetail(null)
    renderBirdDetail(null)
    switchView(view, { history: false })
    if (view === 'bird' && next.selectedBird && birdsById.has(next.selectedBird)) selectBird(next.selectedBird, { history: false })
    if (view === 'wetland' && next.selectedWetland && wetlandsById.has(next.selectedWetland)) selectWetland(next.selectedWetland, { restore: true, history: false })
  }
  restoringNavigation = false
  syncNavigationLabel()
}

let resolveWelcomeMap
let rejectWelcomeMap
const welcomeMapReady = new Promise((resolve, reject) => {
  resolveWelcomeMap = resolve
  rejectWelcomeMap = reject
})
initializeWelcomeCover({ mapReady: welcomeMapReady })

const studyBounds = L.latLngBounds([[32, 90], [44, 120]])
const studyViewportBounds = studyBounds.pad(-0.002)
const basinBounds = L.latLngBounds([[32.15, 95.75], [41.95, 119.25]])
const map = L.map('map', {
  zoomControl: false,
  attributionControl: false,
  minZoom: 3,
  maxZoom: 10,
  zoomSnap: 0.25,
  maxBounds: studyBounds,
  maxBoundsViscosity: 1,
  wheelDebounceTime: 60,
  wheelPxPerZoomLevel: 110,
  inertiaDeceleration: 3200,
  zoomAnimation: true,
}).fitBounds(studyBounds, { padding: [20, 20] })
const mapStageElement = document.querySelector('.map-stage')
let mapPointerFrame = 0
mapStageElement?.addEventListener('pointermove', (event) => {
  if (mapPointerFrame) return
  mapPointerFrame = window.requestAnimationFrame(() => {
    mapPointerFrame = 0
    const bounds = mapStageElement.getBoundingClientRect()
    mapStageElement.style.setProperty('--map-pointer-x', `${(event.clientX - bounds.left).toFixed(1)}px`)
    mapStageElement.style.setProperty('--map-pointer-y', `${(event.clientY - bounds.top).toFixed(1)}px`)
    mapStageElement.classList.add('pointer-active')
  })
}, { passive: true })
mapStageElement?.addEventListener('pointerleave', () => mapStageElement.classList.remove('pointer-active'))
const studyMinZoom = Math.max(
  map.getBoundsZoom(studyBounds, false, [20, 20]) + 0.5,
  map.getBoundsZoom(studyBounds, true, [0, 0]),
)
map.setMinZoom(studyMinZoom)
map.setZoom(studyMinZoom)
const wholeBasinCenter = [38.15, 108.4]
let clampFocusCenter = null
const setWholeBasinView = (options = {}) => {
  map.stop()
  const center = clampFocusCenter ? clampFocusCenter(wholeBasinCenter, studyMinZoom, L.point(0, 0)) : wholeBasinCenter
  map.setView(center, studyMinZoom, options)
}
// Use the same southeast-biased composition on first load and on reset.
setWholeBasinView({ animate: false })
const syncInitialMapView = () => {
  map.invalidateSize({ pan: false })
  setWholeBasinView({ animate: false })
}
window.requestAnimationFrame(() => window.requestAnimationFrame(syncInitialMapView))

// The ensemble view uses AMap as a quiet geographic substrate while Leaflet
// continues to own the existing, interactive migration overlays. Loading is
// deferred until that view is selected so the other perspectives keep their
// current startup cost and behavior.
let amapGroupMap = null
let amapLoaderPromise = null
let amapInitPromise = null
let amapGroupUnavailable = false
// The original website keeps the Leaflet atlas as its non-fullscreen group
// view. The AMap basemap belongs to the standalone Remotion video project and
// must not replace the interactive map here.
const useAmapGroupBasemap = false
let amapSyncFrame = 0
let amapGroupInitTimerId = 0
const amapGroupSurface = document.querySelector('#amap-group-map')
const loadAmapLoader = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('AMap 仅支持浏览器环境'))
  if (window.AMapLoader) return Promise.resolve(window.AMapLoader)
  if (amapLoaderPromise) return amapLoaderPromise
  amapLoaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${AMAP_LOADER_URL}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(window.AMapLoader), { once: true })
      existing.addEventListener('error', () => reject(new Error('高德地图加载器请求失败')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = AMAP_LOADER_URL
    script.async = true
    script.onload = () => window.AMapLoader ? resolve(window.AMapLoader) : reject(new Error('高德地图加载器未注册'))
    script.onerror = () => reject(new Error('高德地图加载器请求失败'))
    document.head.appendChild(script)
  })
  return amapLoaderPromise
}
const syncAmapGroupView = () => {
  if (!amapGroupMap || !amapGroupSurface?.classList.contains('is-ready')) return
  const center = map.getCenter()
  amapGroupMap.setZoomAndCenter(map.getZoom(), [center.lng, center.lat], false)
}
const scheduleAmapGroupViewSync = () => {
  if (amapSyncFrame) return
  amapSyncFrame = window.requestAnimationFrame(() => {
    amapSyncFrame = 0
    syncAmapGroupView()
  })
}
const initAmapGroupMap = () => {
  if (!useAmapGroupBasemap || !AMAP_JSAPI_KEY || !amapGroupSurface || amapGroupMap) return Promise.resolve(amapGroupMap)
  if (amapInitPromise) return amapInitPromise
  amapGroupSurface.dataset.status = 'loading'
  amapInitPromise = loadAmapLoader()
    .then((AMapLoader) => Promise.race([
      AMapLoader.load({
        key: AMAP_JSAPI_KEY,
        version: '2.0',
        plugins: [],
      }),
      new Promise((_, reject) => window.setTimeout(() => reject(new Error('高德地图鉴权超时')), 6500)),
    ]).then((AMap) => {
      AMap.getConfig().appname = 'amap-jsapi-skill'
      const center = map.getCenter()
      amapGroupMap = new AMap.Map('amap-group-map', {
        viewMode: '3D',
        zoom: map.getZoom(),
        center: [center.lng, center.lat],
        mapStyle: 'amap://styles/whitesmoke',
        features: ['bg', 'road'],
        showBuildingBlock: false,
        pitch: 0,
        rotation: 0,
        resizeEnable: true,
        dragEnable: false,
        zoomEnable: false,
        doubleClickZoom: false,
        keyboardEnable: false,
        scrollWheel: false,
        rotateEnable: false,
        pitchEnable: false,
      })
      amapGroupSurface.classList.add('is-ready')
      amapGroupSurface.dataset.status = 'ready'
      syncAmapGroupView()
      updateMapState()
      return amapGroupMap
    }))
    .catch((error) => {
      amapGroupSurface.dataset.status = 'error'
      amapGroupUnavailable = true
      updateMapState()
      console.warn('高德群像底图暂不可用，将使用本地地图底图。', error)
      return null
    })
  return amapInitPromise
}
const cancelAmapGroupMapInit = () => {
  if (amapGroupInitTimerId) window.clearTimeout(amapGroupInitTimerId)
  amapGroupInitTimerId = 0
}
const scheduleAmapGroupMapInit = () => {
  if (amapGroupMap || amapInitPromise || amapGroupUnavailable || amapGroupInitTimerId) return
  amapGroupInitTimerId = window.setTimeout(() => {
    amapGroupInitTimerId = 0
    if (state.view === 'solar' && state.migrationMode === 'group') initAmapGroupMap()
  }, 6000)
}
map.on('move zoom resize', scheduleAmapGroupViewSync)

let amapHabitatMap = null
let amapHabitatApi = null
let amapHabitatMarker = null
let amapHabitatImageLayer = null
let amapHabitatBuildings = null
let amapHabitatInitPromise = null
let amapHabitatMapReadyPromise = null
let amapHabitatUnavailable = false
let amapHabitatSelectionToken = 0
let amapHabitatCameraContext = null
let amapHabitatCameraCorrectionFrame = 0
let amapHabitatCameraCorrectionActive = false
let amapHabitatCameraEventsBound = false
let amapHabitatCameraLockUntil = 0
let amapHabitatCameraUnlockTimer = 0
let amapHabitatResizeSize = ''
let amapHabitatCameraCorrectionCount = 0
let habitatCloseupManifestPromise = null
const habitatCloseupImagePromises = new Map()
const featuredHabitatCloseupIds = new Set(['w09', 'w13', 'w15', 'w16', 'w19'])
const amapHabitatSurface = document.querySelector('#amap-habitat-map')
const habitatCloseupCaption = document.querySelector('#habitat-closeup-caption')
const habitatCloseupLegend = document.querySelector('#habitat-closeup-legend')
const habitatMotionReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const loadHabitatCloseupManifest = () => {
  if (habitatCloseupManifestPromise) return habitatCloseupManifestPromise
  habitatCloseupManifestPromise = fetch('/data/habitat-closeups.json')
    .then((response) => {
      if (!response.ok) throw new Error(`Habitat close-up manifest HTTP ${response.status}`)
      return response.json()
    })
    .then((data) => {
      const items = Array.isArray(data?.items) ? data.items : []
      const byId = new Map(items.map((item) => [item.wetlandId, item]))
      if (items.length !== featuredHabitatCloseupIds.size || [...featuredHabitatCloseupIds].some((id) => !byId.has(id))) {
        throw new Error('Habitat close-up manifest is incomplete')
      }
      return byId
    })
  return habitatCloseupManifestPromise
}

const preloadHabitatCloseupImage = (url) => {
  if (habitatCloseupImagePromises.has(url)) return habitatCloseupImagePromises.get(url)
  const promise = new Promise((resolve, reject) => {
    const image = new Image()
    let settled = false
    // Preloading only hides the first paint flash; a slow or missing image
    // must never block the close-up from opening.
    const timer = window.setTimeout(() => {
      if (settled) return
      settled = true
      resolve(url)
    }, 4500)
    image.onload = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      if (image.naturalWidth < 2 || image.naturalHeight < 2) reject(new Error('Habitat close-up image is empty'))
      else resolve(url)
    }
    image.onerror = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(url)
    }
    image.src = url
  })
  habitatCloseupImagePromises.set(url, promise)
  return promise
}

const convertHabitatPoint = (AMap, point) => new Promise((resolve, reject) => {
  const [longitude, latitude] = point
  let settled = false
  const timer = window.setTimeout(() => {
    if (settled) return
    settled = true
    reject(new Error('AMap coordinate conversion timed out'))
  }, 3600)
  AMap.convertFrom([longitude, latitude], 'gps', (status, result) => {
    if (settled) return
    settled = true
    window.clearTimeout(timer)
    const location = result?.locations?.[0]
    if (status !== 'complete' || String(result?.info || '').toLowerCase() !== 'ok' || !location) {
      reject(new Error('AMap coordinate conversion failed'))
      return
    }
    resolve([location.getLng(), location.getLat()])
  })
})

const convertHabitatCloseupGeometry = async (AMap, wetland, closeup) => {
  const { west, south, east, north } = closeup.bounds ?? {}
  if (![west, south, east, north].every(Number.isFinite)) throw new Error('Invalid habitat close-up bounds')
  const focusPoint = Array.isArray(closeup.focusCenter) ? closeup.focusCenter : [(west + east) / 2, (south + north) / 2]
  const [focusCenter, markerCenter, southWest, northEast] = await Promise.all([
    convertHabitatPoint(AMap, focusPoint),
    convertHabitatPoint(AMap, wetlandCoordinates(wetland)),
    convertHabitatPoint(AMap, [west, south]),
    convertHabitatPoint(AMap, [east, north]),
  ])
  return {
    focusCenter,
    markerCenter,
    imageSouthWest: southWest,
    imageNorthEast: northEast,
    imageBounds: new AMap.Bounds(southWest, northEast),
  }
}

const mercatorWorldY = (latitude) => {
  const limited = Math.max(-85.05112878, Math.min(85.05112878, latitude))
  const radians = limited * Math.PI / 180
  return (1 - Math.log(Math.tan(radians) + (1 / Math.cos(radians))) / Math.PI) / 2
}

const habitatViewportCoverZoom = (southWest, northEast, pitch = 42, rotation = 8) => {
  const width = Math.max(1, amapHabitatSurface?.clientWidth || 1)
  const height = Math.max(1, amapHabitatSurface?.clientHeight || 1)
  const longitudeSpan = Math.max(1e-7, Math.abs(northEast[0] - southWest[0]) / 360)
  const latitudeSpan = Math.max(1e-7, Math.abs(mercatorWorldY(northEast[1]) - mercatorWorldY(southWest[1])))
  const rotationRadians = Math.abs(rotation % 90) * Math.PI / 180
  const rotationSafety = Math.abs(Math.cos(rotationRadians)) + Math.abs(Math.sin(rotationRadians))
  const pitchSafety = 1 / Math.max(.58, Math.cos(pitch * Math.PI / 180))
  const horizontalZoom = Math.log2((width * rotationSafety) / (256 * longitudeSpan))
  const verticalZoom = Math.log2((height * pitchSafety) / (256 * latitudeSpan))
  // AMap projects an ImageLayer onto the pitched ground plane. The far edge
  // becomes a narrower trapezoid, so a planar cover zoom still exposes the
  // basemap at the upper corners. One additional level keeps the full desktop
  // viewport inside the rendered atlas at the fixed 42-degree pitch.
  return Math.max(7, Math.min(18, Math.max(horizontalZoom, verticalZoom) + 1.06))
}

const amapLngLatPair = (value) => {
  if (Array.isArray(value)) return [Number(value[0]), Number(value[1])]
  if (!value) return null
  const longitude = typeof value.getLng === 'function' ? value.getLng() : value.lng
  const latitude = typeof value.getLat === 'function' ? value.getLat() : value.lat
  return [Number(longitude), Number(latitude)]
}

const clearAmapHabitatCameraLock = () => {
  if (amapHabitatCameraUnlockTimer) window.clearTimeout(amapHabitatCameraUnlockTimer)
  amapHabitatCameraUnlockTimer = 0
  amapHabitatCameraLockUntil = 0
  amapHabitatCameraCorrectionActive = false
}

const lockAmapHabitatCamera = (duration = 800) => {
  amapHabitatCameraCorrectionActive = true
  amapHabitatCameraLockUntil = Date.now() + duration
  if (amapHabitatCameraUnlockTimer) window.clearTimeout(amapHabitatCameraUnlockTimer)
  amapHabitatCameraUnlockTimer = window.setTimeout(() => {
    amapHabitatCameraUnlockTimer = 0
    amapHabitatCameraLockUntil = 0
    amapHabitatCameraCorrectionActive = false
  }, duration)
}

const amapHabitatCameraBusy = () => amapHabitatCameraCorrectionActive || Date.now() < amapHabitatCameraLockUntil

const constrainAmapHabitatViewport = () => {
  if (!state.habitatCloseupActive || !amapHabitatMap || !amapHabitatCameraContext || amapHabitatCameraBusy()) return
  const context = amapHabitatCameraContext
  const pitch = Number(amapHabitatMap.getPitch?.()) || 42
  const rotation = Number(amapHabitatMap.getRotation?.()) || 0
  const requiredZoom = habitatViewportCoverZoom(context.imageSouthWest, context.imageNorthEast, pitch, rotation)
  const currentZoom = Number(amapHabitatMap.getZoom?.(2))
  if (Number.isFinite(currentZoom) && currentZoom < requiredZoom - .02) {
    if (amapHabitatCameraCorrectionCount >= 2) return
    amapHabitatCameraCorrectionCount += 1
    const center = amapLngLatPair(amapHabitatMap.getCenter?.()) || context.focusCenter
    lockAmapHabitatCamera(700)
    amapHabitatMap.setZoomAndCenter?.(requiredZoom, center, true, 0)
    if (amapHabitatSurface) {
      amapHabitatSurface.dataset.minimumZoom = requiredZoom.toFixed(2)
      amapHabitatSurface.dataset.actualZoom = requiredZoom.toFixed(2)
    }
    return
  }

  const visibleBounds = amapHabitatMap.getBounds?.()
  const visibleSouthWest = amapLngLatPair(visibleBounds?.getSouthWest?.())
  const visibleNorthEast = amapLngLatPair(visibleBounds?.getNorthEast?.())
  const currentCenter = amapLngLatPair(amapHabitatMap.getCenter?.())
  if (!visibleSouthWest || !visibleNorthEast || !currentCenter) return
  const [imageWest, imageSouth] = context.imageSouthWest
  const [imageEast, imageNorth] = context.imageNorthEast
  // Clamp the current centre into the interval that still keeps the atlas
  // covering the viewport. Unlike hard-centring this leaves a valid user pan
  // (and the focus centre chosen by fitAmapHabitatViewport) untouched, so the
  // fit and the constraint cannot push the camera back and forth.
  const halfWidth = Math.abs(visibleNorthEast[0] - visibleSouthWest[0]) / 2
  const halfHeight = Math.abs(visibleNorthEast[1] - visibleSouthWest[1]) / 2
  const minLongitude = imageWest + halfWidth
  const maxLongitude = imageEast - halfWidth
  const minLatitude = imageSouth + halfHeight
  const maxLatitude = imageNorth - halfHeight
  // During an intermediate pitch/rotation frame the projected viewport can be
  // wider than the atlas. Do not create an inverted clamp interval that would
  // push the camera to one side; the zoom correction above owns that case.
  if (minLongitude > maxLongitude || minLatitude > maxLatitude) return
  const tolerance = 5e-5
  const nextLongitude = Math.min(maxLongitude, Math.max(minLongitude, currentCenter[0]))
  const nextLatitude = Math.min(maxLatitude, Math.max(minLatitude, currentCenter[1]))
  if (Math.abs(nextLongitude - currentCenter[0]) < tolerance && Math.abs(nextLatitude - currentCenter[1]) < tolerance) return
  if (amapHabitatCameraCorrectionCount >= 2) return
  amapHabitatCameraCorrectionCount += 1
  lockAmapHabitatCamera(700)
  amapHabitatMap.setCenter?.([nextLongitude, nextLatitude], true, 0)
}


const scheduleAmapHabitatViewportConstraint = () => {
  if (amapHabitatCameraCorrectionFrame) window.cancelAnimationFrame(amapHabitatCameraCorrectionFrame)
  amapHabitatCameraCorrectionFrame = window.requestAnimationFrame(() => {
    amapHabitatCameraCorrectionFrame = 0
    constrainAmapHabitatViewport()
  })
}

const bindAmapHabitatCameraEvents = () => {
  if (!amapHabitatMap || amapHabitatCameraEventsBound || typeof amapHabitatMap.on !== 'function') return
  ;['moveend', 'zoomend', 'rotateend', 'resize'].forEach((eventName) => amapHabitatMap.on(eventName, scheduleAmapHabitatViewportConstraint))
  amapHabitatCameraEventsBound = true
}

const unbindAmapHabitatCameraEvents = () => {
  if (!amapHabitatMap || !amapHabitatCameraEventsBound || typeof amapHabitatMap.off !== 'function') return
  ;['moveend', 'zoomend', 'rotateend', 'resize'].forEach((eventName) => amapHabitatMap.off(eventName, scheduleAmapHabitatViewportConstraint))
  amapHabitatCameraEventsBound = false
}

const AMAP_HABITAT_PITCH = 42
const AMAP_HABITAT_ROTATION = 8

const fitAmapHabitatViewport = (context, immediately = true, force = false) => {
  if (!amapHabitatMap || !context) return null
  const { focusCenter, imageSouthWest, imageNorthEast } = context
  const coverZoom = habitatViewportCoverZoom(imageSouthWest, imageNorthEast, AMAP_HABITAT_PITCH, AMAP_HABITAT_ROTATION)
  context.coverZoom = coverZoom
  const currentZoom = Number(amapHabitatMap.getZoom?.(2))
  const currentPitch = Number(amapHabitatMap.getPitch?.())
  const currentRotation = Number(amapHabitatMap.getRotation?.())
  const currentCenter = amapLngLatPair(amapHabitatMap.getCenter?.())
  const aligned = Boolean(currentCenter)
    && Math.abs(currentCenter[0] - focusCenter[0]) < 1e-5
    && Math.abs(currentCenter[1] - focusCenter[1]) < 1e-5
    && Number.isFinite(currentZoom) && Math.abs(currentZoom - coverZoom) < .02
    && Number.isFinite(currentPitch) && Math.abs(currentPitch - AMAP_HABITAT_PITCH) < .5
    && Number.isFinite(currentRotation) && Math.abs(currentRotation - AMAP_HABITAT_ROTATION) < .5
  if (!force && aligned) {
    if (amapHabitatSurface && Number.isFinite(currentZoom)) amapHabitatSurface.dataset.actualZoom = currentZoom.toFixed(2)
    return coverZoom
  }
  amapHabitatMap.clearLimitBounds?.()
  lockAmapHabitatCamera(900)
  amapHabitatMap.setPitch?.(AMAP_HABITAT_PITCH, immediately)
  amapHabitatMap.setRotation?.(AMAP_HABITAT_ROTATION, immediately)
  if (typeof amapHabitatMap.setZoomAndCenter === 'function') amapHabitatMap.setZoomAndCenter(coverZoom, focusCenter, immediately, 0)
  else {
    amapHabitatMap.setCenter(focusCenter, immediately)
    amapHabitatMap.setZoom(coverZoom, immediately)
  }
  if (amapHabitatSurface) {
    amapHabitatSurface.dataset.coverZoom = coverZoom.toFixed(2)
    window.setTimeout(() => {
      const actualZoom = amapHabitatMap?.getZoom?.(2)
      if (Number.isFinite(actualZoom) && amapHabitatSurface) amapHabitatSurface.dataset.actualZoom = actualZoom.toFixed(2)
    }, 160)
  }
  return coverZoom
}


const createAmapHabitatMarker = (AMap, wetland, center) => {
  amapHabitatMarker?.setMap(null)
  const color = habitatWaterClasses[wetland.waterClass]?.color || '#3f7778'
  const markerElement = document.createElement('div')
  markerElement.className = 'amap-habitat-marker'
  markerElement.style.setProperty('--habitat-marker-color', color)
  markerElement.innerHTML = `<span class="amap-habitat-marker-symbol"><i></i><i></i><i></i></span><strong>${escapeHtml(wetlandLabelText(wetland))}</strong>`
  amapHabitatMarker = new AMap.Marker({
    position: center,
    content: markerElement,
    offset: new AMap.Pixel(-28, -28),
    zIndex: 120,
    clickable: false,
  })
  amapHabitatMarker.setMap(amapHabitatMap)
}

const createAmapHabitatBuildings = (AMap) => {
  if (amapHabitatBuildings || !AMap.Buildings || !amapHabitatMap) return
  amapHabitatBuildings = new AMap.Buildings({
    zooms: [15, 20],
    zIndex: 12,
    heightFactor: 0.9,
  })
  amapHabitatBuildings.setStyle?.({
    hideWithoutStyle: false,
    areas: [{
      color1: '#e8e3d4',
      color2: '#3d7a80',
      path: [[70, 10], [140, 10], [140, 55], [70, 55]],
    }],
  })
  amapHabitatMap.add(amapHabitatBuildings)
}

const updateAmapHabitatImageLayer = (AMap, closeup, imageBounds) => {
  if (!amapHabitatImageLayer) {
    amapHabitatImageLayer = new AMap.ImageLayer({
      url: closeup.imageUrl,
      bounds: imageBounds,
      zooms: [7, 20],
      zIndex: 6,
      opacity: 0.86,
    })
    amapHabitatMap.add(amapHabitatImageLayer)
  } else {
    amapHabitatImageLayer.setImageUrl(closeup.imageUrl)
    amapHabitatImageLayer.setBounds(imageBounds)
    amapHabitatImageLayer.setOpacity?.(0.86)
    amapHabitatImageLayer.show?.()
  }
  amapHabitatBuildings?.show?.()
}

const initAmapHabitatMap = (wetland, closeup) => {
  if (!featuredHabitatCloseupIds.has(wetland?.id) || !AMAP_JSAPI_KEY || !amapHabitatSurface || amapHabitatUnavailable) return Promise.resolve(null)
  if (!amapHabitatInitPromise) {
    amapHabitatSurface.dataset.status = 'loading'
    amapHabitatInitPromise = Promise.race([
      loadAmapLoader().then((AMapLoader) => AMapLoader.load({ key: AMAP_JSAPI_KEY, version: '2.0', plugins: [] })),
      new Promise((_, reject) => window.setTimeout(() => reject(new Error('AMap loading timed out')), 6500)),
    ])
      .then((AMap) => {
        AMap.getConfig().appname = 'amap-jsapi-skill'
        amapHabitatApi = AMap
        return AMap
      })
      .catch(() => {
        amapHabitatUnavailable = true
        amapHabitatSurface.dataset.status = 'error'
        clearAmapHabitatCameraLock()
        amapHabitatResizeSize = ''
        amapHabitatCameraCorrectionCount = 0
        if (amapHabitatCameraCorrectionFrame) window.cancelAnimationFrame(amapHabitatCameraCorrectionFrame)
        amapHabitatCameraCorrectionFrame = 0
        return null
      })
  }
  return amapHabitatInitPromise.then(async (AMap) => {
    if (!AMap) return null
    const geometry = await convertHabitatCloseupGeometry(AMap, wetland, closeup)
    if (!amapHabitatMap) {
      amapHabitatMap = new AMap.Map('amap-habitat-map', {
        viewMode: '3D',
        zooms: [7, 20],
        zoom: Number(closeup.suggestedZoom?.initial || 10),
        center: geometry.focusCenter,
        pitch: 42,
        rotation: 8,
        mapStyle: 'amap://styles/whitesmoke',
        features: ['bg', 'road', 'point'],
        showLabel: true,
        showBuildingBlock: false,
        skyColor: '#e7eeea',
        resizeEnable: true,
        animateEnable: true,
        dragEnable: false,
        zoomEnable: true,
        doubleClickZoom: false,
        keyboardEnable: false,
        scrollWheel: false,
        rotateEnable: false,
        pitchEnable: false,
      })
      bindAmapHabitatCameraEvents()
      amapHabitatMapReadyPromise = new Promise((resolve) => {
        if (typeof amapHabitatMap.on !== 'function') {
          resolve()
          return
        }
        let settled = false
        const complete = () => {
          if (settled) return
          settled = true
          window.clearTimeout(timeout)
          amapHabitatMap.off?.('complete', complete)
          resolve()
        }
        const timeout = window.setTimeout(complete, 2800)
        amapHabitatMap.on('complete', complete)
      })
      createAmapHabitatBuildings(AMap)
    }
    await amapHabitatMapReadyPromise
    return { AMap, ...geometry, map: amapHabitatMap }
  }).catch(() => null)
}

const setHabitatCloseupChrome = (wetland, visible) => {
  const stage = document.querySelector('.map-stage')
  stage?.classList.toggle('habitat-closeup-mode', visible)
  habitatCloseupCaption?.classList.toggle('is-visible', visible)
  habitatCloseupCaption?.setAttribute('aria-hidden', String(!visible))
  habitatCloseupLegend?.classList.toggle('is-visible', visible)
  habitatCloseupLegend?.setAttribute('aria-hidden', String(!visible))
  document.querySelector('#exit-habitat-closeup')?.classList.toggle('hidden', !visible)
  if (wetland) {
    const title = document.querySelector('#habitat-closeup-name')
    const context = document.querySelector('#habitat-closeup-context')
    if (title) title.textContent = wetland.name
    if (context) context.textContent = `${wetland.province} · ${wetland.type || '候鸟生境'}`
  }
}

const closeHabitatCloseup = () => {
  amapHabitatSelectionToken += 1
  state.habitatCloseupActive = false
  state.habitatCloseupWetlandId = null
  amapHabitatCameraContext = null
  clearAmapHabitatCameraLock()
  amapHabitatResizeSize = ''
  if (amapHabitatCameraCorrectionFrame) window.cancelAnimationFrame(amapHabitatCameraCorrectionFrame)
  amapHabitatCameraCorrectionFrame = 0
  amapHabitatCameraCorrectionCount = 0
  amapHabitatMap?.clearLimitBounds?.()
  amapHabitatMap?.setZooms?.([7, 20])
  amapHabitatMarker?.setMap(null)
  amapHabitatMarker = null
  amapHabitatImageLayer?.hide?.()
  amapHabitatBuildings?.hide?.()
  amapHabitatSurface?.classList.remove('is-ready')
  amapHabitatSurface?.setAttribute('aria-hidden', 'true')
  if (amapHabitatSurface) delete amapHabitatSurface.dataset.closeupWetlandId
  setHabitatCloseupChrome(null, false)
}

const rollbackHabitatCloseup = (wetlandId, token) => {
  if (
    token !== amapHabitatSelectionToken
    || state.selectedWetland !== wetlandId
    || state.view !== 'wetland'
  ) return
  // Leave no navigation residue: closing only the AMap layer used to keep
  // #wetland/<id> selected, so the next resize or history restore reopened the
  // same failing close-up again.
  closeHabitatCloseup()
  returnToHabitatOverview({ history: false })
  if (!restoringNavigation) writeNavigationState({ replace: true })
}

const openHabitatCloseup = (wetland, { animate = true } = {}) => {
  if (!wetland) return
  if (!featuredHabitatCloseupIds.has(wetland.id)) {
    closeHabitatCloseup()
    return
  }
  // A repeated tap on the same habitat must not restart AMap loading. Besides
  // flickering, that created overlapping ready/error callbacks and could leave
  // the close-up half-open.
  if (state.habitatCloseupActive && state.habitatCloseupWetlandId === wetland.id) return
  clearHabitatQuality()
  amapHabitatCameraCorrectionCount = 0
  const token = ++amapHabitatSelectionToken
  state.habitatCloseupActive = true
  state.habitatCloseupWetlandId = wetland.id
  setHabitatCloseupChrome(wetland, false)
  loadHabitatCloseupManifest()
    .then((manifest) => {
      const closeup = manifest.get(wetland.id)
      if (!closeup) throw new Error('Habitat close-up is not configured')
      return Promise.all([
        preloadHabitatCloseupImage(closeup.imageUrl),
        initAmapHabitatMap(wetland, closeup),
      ]).then(([, context]) => ({ closeup, context }))
    })
    .then(({ closeup, context }) => {
      if (!context || token !== amapHabitatSelectionToken || state.selectedWetland !== wetland.id) {
        if (!context) rollbackHabitatCloseup(wetland.id, token)
        return
      }
      const { AMap, markerCenter, imageBounds } = context
      amapHabitatCameraContext = context
      amapHabitatMap.resize()
      // The close-up surface is still non-interactive here, but the camera APIs
      // must remain enabled or JSAPI ignores the programmatic cover zoom.
      amapHabitatMap.setStatus({ dragEnable: false, zoomEnable: true, doubleClickZoom: false, scrollWheel: false, rotateEnable: true, pitchEnable: true })
      updateAmapHabitatImageLayer(AMap, closeup, imageBounds)
      fitAmapHabitatViewport(context, true)
      createAmapHabitatMarker(AMap, wetland, markerCenter)
      amapHabitatSurface.classList.add('is-ready')
      amapHabitatSurface.dataset.status = 'ready'
      amapHabitatSurface.dataset.closeupWetlandId = wetland.id
      amapHabitatSurface.setAttribute('aria-hidden', 'false')
      setHabitatCloseupChrome(wetland, true)
      const reduced = habitatMotionReduced() || !animate
      window.setTimeout(() => {
        if (token !== amapHabitatSelectionToken || !state.habitatCloseupActive || state.selectedWetland !== wetland.id) return
        // One deferred refit after layout settles. It is idempotent, so when the
        // camera already matches the cover view no extra move/zoom event is
        // emitted and no feedback loop can start.
        fitAmapHabitatViewport(context, true)
        amapHabitatMap.setStatus({ dragEnable: true, zoomEnable: true, doubleClickZoom: true, scrollWheel: true, rotateEnable: true, pitchEnable: true })
      }, reduced ? 0 : 650)
    }).catch(() => {
      rollbackHabitatCloseup(wetland.id, token)
    })
}

/* ---------- 生境质量 ----------
   Four evaluated sites share one cartographic language: a clipped InVEST
   raster on the paper map, a quiet five-class legend, and a compact reading
   card in the sidebar. The module deliberately keeps the existing wetland
   identity, navigation and close-up paths untouched. */
const habitatQualitySites = Array.isArray(habitatQualityData.sites) ? habitatQualityData.sites : []
const habitatQualitySiteByWetlandId = new Map(habitatQualitySites.map((site) => [site.wetlandId, site]))
const habitatQualityYears = Array.isArray(habitatQualityData.years) && habitatQualityData.years.length
  ? habitatQualityData.years.map(Number)
  : [2016, 2020, 2024]
const habitatQualityClasses = Array.isArray(habitatQualityData.classes) ? habitatQualityData.classes : []
const habitatQualityReadouts = {
  w12: '湖面滩涂为高值核心，近年略有回升。',
  w26: '中等质量为主，近八年小幅下降。',
  w16: '高值区主导，整体良好，近年略降。',
  w09: '低值占比高，近八年下降明显。',
  w35: '中等质量为主，三期基本稳定，低值区不足3%。',
}
let habitatQualityLayer = null

const habitatQualitySiteFor = (wetlandId) => habitatQualitySiteByWetlandId.get(wetlandId) ?? null
const habitatQualityRecordFor = (site, year = state.habitatQualityYear) => {
  if (!site) return null
  return site.years?.[String(year)] ?? site.years?.[String(site.defaultYear)] ?? Object.values(site.years ?? {})[0] ?? null
}
const habitatQualityBoundsFor = (record) => record
  ? L.latLngBounds([[record.bounds.south, record.bounds.west], [record.bounds.north, record.bounds.east]])
  : null
const habitatQualityIsActive = () => Boolean(
  state.habitatQualityActive
  && state.habitatQualitySiteId
  && habitatQualitySiteByWetlandId.has(state.habitatQualitySiteId),
)
const habitatQualityClassColor = (label) => habitatQualityClasses.find((item) => item.label === label)?.color ?? '#9fc08f'
const formatQualityPercent = (share, digits = 1) => `${(Math.max(0, Number(share) || 0) * 100).toFixed(digits)}%`
const habitatQualityTrendText = (site) => {
  const value = Number(site?.trend?.meanDeltaPct) || 0
  if (Math.abs(value) < 0.15) return '基本持平'
  return `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(1)}%`
}
const habitatQualityTrendClass = (site) => {
  const value = Number(site?.trend?.meanDeltaPct) || 0
  if (Math.abs(value) < 0.15) return 'is-neutral'
  return value > 0 ? 'is-up' : 'is-down'
}

const removeHabitatQualityLayer = () => {
  if (!habitatQualityLayer) return
  map.removeLayer(habitatQualityLayer)
  habitatQualityLayer = null
}
const drawHabitatQualityLayer = () => {
  const site = habitatQualitySiteFor(state.habitatQualitySiteId)
  if (!site || !state.habitatQualityActive) return
  const record = habitatQualityRecordFor(site)
  const bounds = habitatQualityBoundsFor(record)
  if (!record || !bounds) return
  removeHabitatQualityLayer()
  habitatQualityLayer = L.imageOverlay(record.imageUrl, bounds, {
    pane: 'habitatQualityPane',
    opacity: 0.82,
    interactive: false,
    className: 'habitat-quality-overlay',
    alt: `${site.shortName} ${record.year} 年生境质量分布`,
  }).addTo(map)
  habitatQualityLayer.getElement()?.setAttribute('aria-hidden', 'true')
}
const focusHabitatQualityView = (site, { animate = true } = {}) => {
  const record = habitatQualityRecordFor(site)
  const bounds = habitatQualityBoundsFor(record)
  if (!bounds) return
  const mapSize = map.getSize()
  const mapRect = map.getContainer().getBoundingClientRect()
  const legend = document.querySelector('#map-legend')
  const legendStyle = legend ? window.getComputedStyle(legend) : null
  const legendVisible = Boolean(
    legend
    && legendStyle
    && legendStyle.display !== 'none'
    && legendStyle.visibility !== 'hidden'
    && Number(legendStyle.opacity || 1) > 0,
  )
  // Park the raster to the right of the sidebar and the quality legend so the
  // distribution never sits under a reading surface. The legend's live right
  // edge is used instead of a fixed offset, keeping phone-to-desktop layouts
  // aligned; the relative cap still protects narrow desktop map space.
  const safeLeft = legendVisible
    ? Math.round(legend.getBoundingClientRect().right - mapRect.left + 26)
    : Math.round((document.querySelector('.sidebar')?.getBoundingClientRect().right ?? 0) - mapRect.left + 74)
  // Desktop always clears the legend, even at 1024 px where the sidebar and
  // legend together occupy more than half the map. The compact layout keeps a
  // proportional cap because its legend starts collapsed into a small toggle.
  const compactLayout = window.matchMedia('(max-width: 900px)').matches
  const leftInset = compactLayout
    ? Math.max(44, Math.min(safeLeft, Math.round(mapSize.x * 0.46)))
    : Math.max(44, safeLeft)
  const topInset = Math.min(96, Math.round(mapSize.y * 0.18))
  const options = {
    paddingTopLeft: [leftInset, topInset],
    paddingBottomRight: [44, 62],
    maxZoom: 10,
    animate,
    duration: animate ? 0.9 : undefined,
    easeLinearity: 0.2,
  }
  if (animate) map.flyToBounds(bounds, options)
  else map.fitBounds(bounds, options)
}
const clearHabitatQuality = ({ keepSite = false } = {}) => {
  removeHabitatQualityLayer()
  state.habitatQualityActive = false
  if (!keepSite) state.habitatQualitySiteId = null
  document.querySelector('.map-stage')?.classList.remove('habitat-quality-mode')
}
const openHabitatQuality = (siteId, { year = state.habitatQualityYear, fit = true } = {}) => {
  const site = habitatQualitySiteFor(siteId)
  if (!site) return false
  closeHabitatCloseup()
  state.habitatQualitySiteId = site.wetlandId
  const requestedYear = Number(year)
  state.habitatQualityYear = habitatQualityYears.includes(requestedYear)
    ? requestedYear
    : Number(site.defaultYear) || habitatQualityData.defaultYear
  state.habitatQualityActive = true
  document.querySelector('.map-stage')?.classList.add('habitat-quality-mode')
  drawHabitatQualityLayer()
  if (fit) focusHabitatQualityView(site)
  return true
}
const setHabitatQualityYear = (year) => {
  const nextYear = Number(year)
  if (!habitatQualityYears.includes(nextYear)) return
  state.habitatQualityYear = nextYear
  const site = habitatQualitySiteFor(state.habitatQualitySiteId)
  if (site && state.habitatQualityActive) drawHabitatQualityLayer()
  if (site && state.selectedWetland === site.wetlandId) renderDetail(wetlandsById.get(site.wetlandId))
  updateMapState()
}

const habitatQualityProfileMarkup = (wetland) => {
  const site = habitatQualitySiteFor(wetland?.id)
  if (!site) return ''
  const record = habitatQualityRecordFor(site)
  if (!record) return ''
  const trendTone = habitatQualityTrendClass(site)
  const classes = Array.isArray(record.classes) ? record.classes : []
  const bar = classes.map((item) => `<i style="width:${(Math.max(0, Number(item.share) || 0) * 100).toFixed(2)}%;--hq-segment:${habitatQualityClassColor(item.label)}" title="${escapeHtml(item.label)} ${formatQualityPercent(item.share)}"></i>`).join('')
  const labels = classes.map((item) => `<span><i style="--hq-segment:${habitatQualityClassColor(item.label)}"></i>${escapeHtml(item.label)} <b>${Number(item.share * 100).toFixed(1)}</b></span>`).join('')
  const years = habitatQualityYears.map((year) => `<button type="button" class="${state.habitatQualityYear === year ? 'is-active' : ''}" data-quality-year="${year}" aria-pressed="${String(state.habitatQualityYear === year)}">${year}</button>`).join('')
  const closeupButton = featuredHabitatCloseupIds.has(wetland.id)
    ? '<button type="button" data-quality-closeup>查看生境近景</button>'
    : ''
  return `<section class="hq-profile" aria-label="生境质量">
    <header class="hq-profile-head"><strong>生境质量</strong><div class="hq-year-switch" role="group" aria-label="生境质量评估年份">${years}</div></header>
    <div class="hq-profile-subhead"><span>区域相对指数</span></div>
    <div class="hq-profile-score"><b>${Number(record.meanQuality).toFixed(3)}</b><em class="hq-trend ${trendTone}">2016–2024 ${habitatQualityTrendText(site)}</em></div>
    <div class="hq-classbar" role="img" aria-label="生境质量五级分布">${bar}</div>
    <div class="hq-classlabels">${labels}</div>
    <p class="hq-readout"><span>解读</span>${escapeHtml(habitatQualityReadouts[site.wetlandId] || '')}</p>
    <div class="hq-profile-actions"><button type="button" data-quality-focus>${state.habitatQualityActive ? '定位质量分布' : '显示质量分布'}</button>${closeupButton}</div>
    <details class="hq-method"><summary>数据与方法</summary><p>${escapeHtml(habitatQualityData.method)} · ${escapeHtml(habitatQualityData.source)}。评估面积 ${Number(record.evaluatedAreaKm2).toLocaleString('zh-CN')} km²。${escapeHtml(habitatQualityData.indexNote)}不代表实时监测。${site.frameNote ? escapeHtml(site.frameNote) : ''}</p></details>
  </section>`
}

window.addEventListener('beforeunload', () => {
  amapHabitatMarker?.setMap(null)
  if (amapHabitatMap) {
    unbindAmapHabitatCameraEvents()
    const removableLayers = [amapHabitatImageLayer, amapHabitatBuildings].filter(Boolean)
    if (removableLayers.length) amapHabitatMap.remove?.(removableLayers)
  }
  amapHabitatImageLayer?.destroy?.()
  amapHabitatBuildings?.destroy?.()
  amapHabitatMap?.destroy()
  amapHabitatMap = null
  amapHabitatApi = null
  amapHabitatImageLayer = null
  amapHabitatBuildings = null
  amapHabitatMapReadyPromise = null
  amapHabitatCameraContext = null
  clearAmapHabitatCameraLock()
  amapHabitatResizeSize = ''
  amapHabitatCameraCorrectionCount = 0
  if (amapHabitatCameraCorrectionFrame) window.cancelAnimationFrame(amapHabitatCameraCorrectionFrame)
  amapHabitatCameraCorrectionFrame = 0
  amapHabitatCameraCorrectionActive = false
})

window.addEventListener('resize', () => {
  if (!state.habitatCloseupActive || !amapHabitatCameraContext || !amapHabitatMap) return
  const width = amapHabitatSurface?.clientWidth || 0
  const height = amapHabitatSurface?.clientHeight || 0
  const sizeKey = `${width}x${height}`
  if (!width || !height || sizeKey === amapHabitatResizeSize) return
  amapHabitatResizeSize = sizeKey
  window.requestAnimationFrame(() => {
    if (!state.habitatCloseupActive || !amapHabitatCameraContext || !amapHabitatMap) return
    amapHabitatMap.resize?.()
    fitAmapHabitatViewport(amapHabitatCameraContext, true)
  })
})

// Keep animated focus views inside the DEM study frame. The viewport itself,
// rather than only the clicked point, must remain within 32-44N / 90-120E.
const focusPadding = L.point(24, 24)
const focusMaxZoom = Math.max(studyMinZoom, Math.min(map.getMaxZoom(), studyMinZoom + 1.25))
clampFocusCenter = (center, zoom, padding = focusPadding) => {
  const southWest = map.project(studyViewportBounds.getSouthWest(), zoom)
  const northEast = map.project(studyViewportBounds.getNorthEast(), zoom)
  const halfViewport = map.getSize().divideBy(2).add(padding)
  const minCenter = L.point(southWest.x + halfViewport.x, northEast.y + halfViewport.y)
  const maxCenter = L.point(northEast.x - halfViewport.x, southWest.y - halfViewport.y)
  const target = map.project(center, zoom)
  const x = minCenter.x > maxCenter.x ? (southWest.x + northEast.x) / 2 : Math.min(maxCenter.x, Math.max(minCenter.x, target.x))
  const y = minCenter.y > maxCenter.y ? (northEast.y + southWest.y) / 2 : Math.min(maxCenter.y, Math.max(minCenter.y, target.y))
  return map.unproject(L.point(x, y), zoom)
}

// Leaflet's maxBounds can leave a sub-pixel sliver outside the study frame
// after an abrupt pan or a very fast wheel gesture. Correct only those
// out-of-frame states, and guard the correction so moveend cannot recurse.
let correctingStudyBounds = false
const enforceStudyBounds = () => {
  // The expanded migration dashboard intentionally zooms out beyond the
  // study frame so the whole basin can sit beside the floating sidebar.
  if (state.ensembleDashboardExpanded) return
  if (state.experienceJourneyActive) return
  if (correctingStudyBounds) return
  const current = map.getBounds()
  if (studyBounds.contains(current.getSouthWest()) && studyBounds.contains(current.getNorthEast())) return
  correctingStudyBounds = true
  const center = clampFocusCenter(map.getCenter(), map.getZoom(), L.point(0, 0))
  map.setView(center, map.getZoom(), { animate: false })
  correctingStudyBounds = false
}
map.on('moveend', enforceStudyBounds)

const terrainBounds = [[32.160770655545, 95.87703717901591], [41.86027947891739, 119.06564329049041]]

// Keep every geographic background layer out of Leaflet's shared overlayPane.
// The explicit stack prevents an opaque reference layer from covering rasters.
const createMapPane = (name, zIndex) => {
  const pane = map.createPane(name)
  pane.style.zIndex = zIndex
}

createMapPane('paperPane', 200)
createMapPane('terrainContextPane', 208)
createMapPane('terrainMaskPane', 212)
createMapPane('gridPane', 225)
createMapPane('terrainPane', 210)
createMapPane('surfacePane', 214)
createMapPane('riparianPane', 218)
createMapPane('geoUnitTransitionPane', 219)
createMapPane('geoUnitSurfacePane', 220)
createMapPane('geoUnitTexturePane', 221)
createMapPane('wetlandRasterPane', 228)
createMapPane('geoUnitBoundaryPane', 229)
createMapPane('basinPane', 230)
createMapPane('lakeAllPane', 234)
createMapPane('tributaryPane', 238)
createMapPane('waterPane', 240)
createMapPane('classifiedLakePane', 242)
createMapPane('representativeWaterPane', 243)
createMapPane('habitatSurfacePane', 244)
// Keep the primary river above every water-surface polygon. Some named
// lake polygons overlap the generalized river line at this scale.
createMapPane('mainRiverPane', 245)
createMapPane('geoUnitPane', 252)
// Habitat quality sits above geographic tints but beneath labels and wetland
// markers, so the raster reads as a cartographic layer rather than a modal.
createMapPane('habitatQualityPane', 258)
createMapPane('labelPane', 260)
createMapPane('amapPane', 266)
createMapPane('ensembleSeasonRoutePane', 408)
createMapPane('connectionPane', 410)
createMapPane('migrationRoutePane', 414)
createMapPane('habitatRoutePane', 420)
createMapPane('wetlandLeaderPane', 424)
createMapPane('habitatPane', 430)
createMapPane('migrationBirdPane', 440)
createMapPane('journeyContextPane', 445)
createMapPane('journeyReliefPane', 447)
createMapPane('journeyProvincePane', 448)
createMapPane('journeyWetlandPane', 449)
createMapPane('journeyDistributionPane', 450)
createMapPane('journeySovereigntyPane', 451)
createMapPane('journeyAnnotationPane', 452)
createMapPane('journeyRoutePane', 455)
createMapPane('journeyBirdPane', 465)
createMapPane('journeyZoneRevealPane', 468)

const paperLayer = L.rectangle(studyBounds, { pane: 'paperPane', stroke: false, fillColor: '#ffffff', fillOpacity: 0, interactive: false }).addTo(map)
const gridGroup = L.layerGroup().addTo(map)
const gridLineStyle = { color: '#6e817b', weight: 0.55, opacity: 0.18, dashArray: '2 7', pane: 'gridPane', interactive: false }
const gridSteps = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 45, 90]
const gridStepFor = (span, targetLines) => gridSteps.find((step) => step >= span / targetLines) ?? 90
const coordinateDecimals = (step) => Number.isInteger(step) ? 0 : Number.isInteger(step * 10) ? 1 : 2
const formatCoordinate = (value, axis, decimals = 1) => {
  const direction = axis === 'latitude' ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E')
  return `${Math.abs(value).toFixed(decimals)}°${direction}`
}
const gridValues = (minimum, maximum, step) => {
  const first = Math.ceil((minimum - step * 1e-6) / step) * step
  const values = []
  for (let value = first; value <= maximum + step * 1e-6; value += step) values.push(Number(value.toFixed(8)))
  return values
}
const renderDynamicGrid = () => {
  gridGroup.clearLayers()
  if (state.experienceJourneyActive) return
  const bounds = map.getBounds()
  const west = bounds.getWest()
  const east = bounds.getEast()
  const south = bounds.getSouth()
  const north = bounds.getNorth()
  const longitudeStep = gridStepFor(east - west, map.getSize().x < 560 ? 4 : 7)
  const latitudeStep = gridStepFor(north - south, map.getSize().y < 480 ? 3 : 6)
  const longitudeDecimals = coordinateDecimals(longitudeStep)
  const latitudeDecimals = coordinateDecimals(latitudeStep)
  const labelSouth = south + (north - south) * 0.018
  const labelWest = west + (east - west) * 0.006

  gridValues(west, east, longitudeStep).forEach((longitude) => {
    L.polyline([[south, longitude], [north, longitude]], gridLineStyle).addTo(gridGroup)
    L.marker([labelSouth, longitude], { pane: 'gridPane', icon: L.divIcon({ className: 'coordinate-label longitude-label', html: formatCoordinate(longitude, 'longitude', longitudeDecimals), iconSize: [48, 14], iconAnchor: [24, 0] }), interactive: false }).addTo(gridGroup)
  })
  gridValues(south, north, latitudeStep).forEach((latitude) => {
    L.polyline([[latitude, west], [latitude, east]], gridLineStyle).addTo(gridGroup)
    L.marker([latitude, labelWest], { pane: 'gridPane', icon: L.divIcon({ className: 'coordinate-label latitude-label', html: formatCoordinate(latitude, 'latitude', latitudeDecimals), iconSize: [48, 14], iconAnchor: [0, 7] }), interactive: false }).addTo(gridGroup)
  })
}

const niceScaleDistance = (meters) => {
  if (!Number.isFinite(meters) || meters <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(meters))
  const normalized = meters / magnitude
  const factor = normalized >= 5 ? 5 : normalized >= 2 ? 2 : 1
  return factor * magnitude
}
const scaleDistanceLabel = (meters) => meters >= 1000
  ? `${Number((meters / 1000).toPrecision(3))} km`
  : `${Math.round(meters)} m`
let mapFurnitureFrame = null
const updateMapFurniture = () => {
  mapFurnitureFrame = null
  const bounds = map.getBounds()
  const latitudeSpan = bounds.getNorth() - bounds.getSouth()
  const longitudeSpan = bounds.getEast() - bounds.getWest()
  const latitudeDecimals = latitudeSpan > 8 ? 0 : latitudeSpan > 2 ? 1 : 2
  const longitudeDecimals = longitudeSpan > 15 ? 0 : longitudeSpan > 4 ? 1 : 2
  const labels = {
    '#frame-north': formatCoordinate(bounds.getNorth(), 'latitude', latitudeDecimals),
    '#frame-south': formatCoordinate(bounds.getSouth(), 'latitude', latitudeDecimals),
    '#frame-west': formatCoordinate(bounds.getWest(), 'longitude', longitudeDecimals),
    '#frame-east': formatCoordinate(bounds.getEast(), 'longitude', longitudeDecimals),
  }
  Object.entries(labels).forEach(([selector, label]) => {
    const element = document.querySelector(selector)
    if (element) element.textContent = label
  })

  const mapSize = map.getSize()
  const sampleY = Math.max(0, Math.min(mapSize.y - 1, mapSize.y / 2))
  const sampleWidth = Math.max(1, Math.min(100, mapSize.x - 1))
  const metersPerPixel = map.distance(
    map.containerPointToLatLng([0, sampleY]),
    map.containerPointToLatLng([sampleWidth, sampleY]),
  ) / sampleWidth
  const maximumWidth = mapSize.x < 560 ? 86 : 118
  const distance = niceScaleDistance(metersPerPixel * maximumWidth)
  const barWidth = Math.max(34, Math.min(maximumWidth, distance / metersPerPixel))
  const bar = document.querySelector('#scale-bar')
  const graphic = document.querySelector('#scale-graphic')
  const distanceLabel = document.querySelector('#scale-distance')
  const endLabel = document.querySelector('#scale-end')
  if (bar) bar.style.width = `${barWidth.toFixed(1)}px`
  if (graphic) graphic.style.width = `${barWidth.toFixed(1)}px`
  if (distanceLabel) distanceLabel.textContent = scaleDistanceLabel(distance)
  if (endLabel) endLabel.textContent = scaleDistanceLabel(distance)
  const scaleNote = document.querySelector('#map-scale')
  if (scaleNote) scaleNote.setAttribute('aria-label', `地图比例尺：${scaleDistanceLabel(distance)}`)
}
const scheduleMapFurnitureUpdate = () => {
  if (state.experienceJourneyActive) return
  if (mapFurnitureFrame !== null) return
  mapFurnitureFrame = requestAnimationFrame(updateMapFurniture)
}
map.on('move zoom resize', scheduleMapFurnitureUpdate)
map.on('moveend zoomend resize', renderDynamicGrid)
updateMapFurniture()
renderDynamicGrid()

// Geographic-unit polygons are source-derived cartographic context. Labels
// remain independently placed so they can avoid hydrology and wetland nodes.
const geoUnitBoundaryGroup = L.layerGroup().addTo(map)
let geoUnitBoundaryData = null
const geoUnitGroup = L.layerGroup().addTo(map)
const capitalGroup = L.layerGroup().addTo(map)
const cityGroup = L.layerGroup().addTo(map)
let geoUnits = []
let capitalFeatures = []
let cityFeatures = []
let occupiedGeoLabelBoxes = []
let occupiedCapitalLabelBoxes = []
let occupiedCityLabelBoxes = []
const geoUnitPatternConfigs = {
  qinghai_tibet_plateau: { color: '#d3e1dc', stroke: '#668b83', kind: 'ridge' },
  loess_plateau: { color: '#c6a36c', stroke: '#8e6c43', kind: 'grain' },
  ningxia_plain: { color: '#a5c887', stroke: '#5e8f65', kind: 'irrigation' },
  hetao_plain: { color: '#5f9f7d', stroke: '#3f7e6e', kind: 'canal-grid' },
  yellow_river_delta: { color: '#78adbf', stroke: '#3d7b88', kind: 'marsh' },
}
let geoUnitPatternHolder = null
const geoUnitTextureBand = (zoom = map.getZoom()) => {
  if (zoom < 6.65) return { size: 42, shapeOpacity: 0.9, coreOpacity: 0.52, outsideOpacity: 0.12 }
  if (zoom < 7.75) return { size: 31, shapeOpacity: 0.78, coreOpacity: 0.38, outsideOpacity: 0.09 }
  return { size: 23, shapeOpacity: 0.62, coreOpacity: 0.22, outsideOpacity: 0.06 }
}
const ensureGeoUnitPatternDefs = () => {
  if (!geoUnitPatternHolder) {
    geoUnitPatternHolder = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    geoUnitPatternHolder.id = 'geo-unit-pattern-defs'
    geoUnitPatternHolder.setAttribute('aria-hidden', 'true')
    geoUnitPatternHolder.setAttribute('focusable', 'false')
    geoUnitPatternHolder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;'
    geoUnitPatternHolder.innerHTML = '<defs></defs>'
    document.body.appendChild(geoUnitPatternHolder)
  }
  const defs = geoUnitPatternHolder.querySelector('defs')
  if (!defs || defs.children.length) return
  Object.entries(geoUnitPatternConfigs).forEach(([unitId, config]) => {
    const id = `geo-unit-pattern-${unitId}`
    const shape = config.kind === 'ridge'
      ? `<path d="M-8 32L32-8M10 42L42 10" fill="none" stroke="${config.stroke}" stroke-width="1.15" stroke-linecap="round"/>`
      : config.kind === 'grain'
        ? `<circle cx="6" cy="6" r="1.15" fill="${config.stroke}"/><circle cx="22" cy="12" r="0.9" fill="${config.stroke}"/><circle cx="12" cy="25" r="1.05" fill="${config.stroke}"/><circle cx="29" cy="29" r="0.75" fill="${config.stroke}"/>`
        : config.kind === 'irrigation'
          ? `<path d="M0 7H32M0 17H32M0 27H32" fill="none" stroke="${config.stroke}" stroke-width="0.9" stroke-linecap="round"/>`
          : config.kind === 'canal-grid'
            ? `<path d="M-2 8H9L15 3H30M15 3V13M9 8V16M-2 27H9L15 22H33M15 22V34M9 27V34" fill="none" stroke="${config.stroke}" stroke-width="0.78" stroke-linecap="round" stroke-linejoin="round"/>`
            : config.kind === 'watercourse'
            ? `<path d="M-4 9C3 5 9 13 16 9S29 5 36 9M-4 25C3 21 9 29 16 25S29 21 36 25" fill="none" stroke="${config.stroke}" stroke-width="0.8" stroke-linecap="round"/>`
            : `<path d="M3 8h6M19 5h3M9 22h4M24 27h5" fill="none" stroke="${config.stroke}" stroke-width="1.4" stroke-linecap="round"/><circle cx="17" cy="16" r="1" fill="${config.stroke}"/>`
    defs.insertAdjacentHTML('beforeend', `<pattern id="${id}" width="32" height="32" patternUnits="userSpaceOnUse"><g class="geo-unit-pattern-shapes">${shape}</g></pattern>`)
  })
}
const updateGeoUnitPatternScale = () => {
  ensureGeoUnitPatternDefs()
  const band = geoUnitTextureBand()
  Object.keys(geoUnitPatternConfigs).forEach((unitId) => {
    const pattern = document.querySelector(`#geo-unit-pattern-${unitId}`)
    const shapes = pattern?.querySelector('.geo-unit-pattern-shapes')
    if (!pattern || !shapes) return
    pattern.setAttribute('width', String(band.size))
    pattern.setAttribute('height', String(band.size))
    const scale = band.size / 32
    shapes.setAttribute('transform', `scale(${scale})`)
    shapes.setAttribute('opacity', String(band.shapeOpacity))
  })
}
const geoUnitDesktopTextureEnabled = () => window.matchMedia('(min-width: 901px)').matches
const geoUnitFillOpacity = (props, key) => {
  const value = Number(props[key] ?? 0)
  if (!geoUnitDesktopTextureEnabled()) return value
  const zoom = map.getZoom()
  const multiplier = zoom < 6.65 ? 1.45 : zoom < 7.75 ? 1.3 : 1.15
  return Math.min(0.25, value * multiplier)
}
let geoUnitFillLayer = null
let geoUnitTextureLayer = null
let geoUnitOutlineLayer = null
const geoUnitFeatureStyle = (feature) => {
  const role = feature.properties?.display_role
  const props = feature.properties || {}
  const color = props.color || '#d3e1dc'
  const isOverlap = props.is_overlap_transition === true
  const isTransition = role === 'transition_inside' || role === 'transition_outside' || isOverlap
  if (isTransition) {
    const opacity = isOverlap
      ? Number(props.transition_opacity ?? 0.075)
      : Number(props.transition_opacity ?? 0.04) * (props.transition_band === 'outer' ? 0.62 : 0.92)
    return { stroke: false, fillColor: props.transition_color || color, fillOpacity: opacity, interactive: false }
  }
  if (role === 'fill_inside') return { stroke: false, fillColor: color, fillOpacity: geoUnitFillOpacity(props, 'core_opacity'), interactive: false }
  if (role === 'fill_outside') return { stroke: false, fillColor: color, fillOpacity: geoUnitFillOpacity(props, 'outside_opacity'), interactive: false }
  return { stroke: false, fill: false, opacity: 0, interactive: false }
}
const geoUnitTextureStyle = (feature) => {
  if (!geoUnitDesktopTextureEnabled()) return { stroke: false, fill: false, fillOpacity: 0, interactive: false }
  const props = feature.properties || {}
  const patternId = `geo-unit-pattern-${props.unit_id}`
  if (!geoUnitPatternConfigs[props.unit_id] || !document.getElementById(patternId)) return { stroke: false, fill: false, fillOpacity: 0, interactive: false }
  const band = geoUnitTextureBand()
  return {
    stroke: false,
    fill: true,
    fillColor: `url(#${patternId})`,
    fillOpacity: props.display_role === 'fill_inside' ? band.coreOpacity : band.outsideOpacity,
    interactive: false,
  }
}
const geoUnitBoundaryStyle = (feature) => {
  const props = feature.properties || {}
  const context = props.display_role === 'boundary_context'
  return {
    pane: 'geoUnitBoundaryPane',
    color: props.line_color || props.color || '#607d76',
    weight: context ? 0.7 : 1.08,
    opacity: context ? 0.36 : 0.72,
    fill: false,
    fillOpacity: 0,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false,
  }
}
const renderGeoUnitBoundaries = () => {
  geoUnitBoundaryGroup.clearLayers()
  geoUnitFillLayer = null
  geoUnitTextureLayer = null
  geoUnitOutlineLayer = null
  if (!state.showGeoUnits || !geoUnitBoundaryData) return
  ensureGeoUnitPatternDefs()
  updateGeoUnitPatternScale()
  const transitions = geoUnitBoundaryData.features.filter((feature) => {
    const role = feature.properties?.display_role
    return role === 'transition_inside' || role === 'transition_outside' || feature.properties?.is_overlap_transition === true
  })
  const fills = geoUnitBoundaryData.features.filter((feature) => feature.properties?.display_role?.startsWith('fill_') && !feature.properties?.is_overlap_transition)
  const transitionLayer = L.geoJSON({ type: 'FeatureCollection', features: transitions }, {
    pane: 'geoUnitTransitionPane',
    style: geoUnitFeatureStyle,
    interactive: false,
  }).addTo(geoUnitBoundaryGroup)
  geoUnitFillLayer = L.geoJSON({ type: 'FeatureCollection', features: fills }, {
    pane: 'geoUnitSurfacePane',
    style: geoUnitFeatureStyle,
    interactive: false,
  }).addTo(geoUnitBoundaryGroup)
  if (geoUnitDesktopTextureEnabled()) {
    geoUnitTextureLayer = L.geoJSON({ type: 'FeatureCollection', features: fills }, {
      pane: 'geoUnitTexturePane',
      style: geoUnitTextureStyle,
      interactive: false,
    }).addTo(geoUnitBoundaryGroup)
  }
  const boundaryFeatures = geoUnitBoundaryData.features.filter((feature) => ['boundary_inside', 'boundary_context'].includes(feature.properties?.display_role))
  geoUnitOutlineLayer = L.geoJSON({ type: 'FeatureCollection', features: boundaryFeatures }, {
    pane: 'geoUnitBoundaryPane',
    style: geoUnitBoundaryStyle,
    interactive: false,
  }).addTo(geoUnitBoundaryGroup)
}
const updateGeoUnitTextureStyles = () => {
  updateGeoUnitPatternScale()
  geoUnitFillLayer?.setStyle(geoUnitFeatureStyle)
  geoUnitTextureLayer?.setStyle(geoUnitTextureStyle)
  geoUnitOutlineLayer?.setStyle(geoUnitBoundaryStyle)
}
const desktopGeoUnitVertical = (unit) => Boolean(unit.verticalLabel) && window.matchMedia('(min-width: 901px)').matches
const geoUnitIcon = (unit, size, angle, spacing, opacity) => {
  const vertical = desktopGeoUnitVertical(unit)
  const label = vertical
    ? [...unit.name].map((character) => `<b>${escapeHtml(character)}</b>`).join('')
    : escapeHtml(unit.name)
  return L.divIcon({
    className: `geo-unit-label geo-unit-${unit.rank} geo-unit-${unit.id} geo-unit-${unit.labelClass ?? unit.type ?? 'region'}${vertical ? ' geo-unit-label-vertical' : ''}`,
    html: `<span style="--geo-unit-size:${size}px;--geo-unit-angle:${vertical ? 0 : angle}deg;--geo-unit-spacing:${spacing}em;--geo-unit-opacity:${opacity}">${label}</span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}
const geoUnitLabelPosition = (unit) => {
  if (Array.isArray(unit.labelPosition)) return L.latLng(unit.labelPosition)
  const bounds = unit.approximateBounds
  if (!Array.isArray(bounds) || bounds.length !== 2) return L.latLng(unit.position)
  const [[south, west], [north, east]] = bounds
  return L.latLng((south + north) / 2, (west + east) / 2)
}
const capitalIcon = (feature, size) => {
  const name = feature.properties?.name ?? ''
  const [dx, dy] = feature.properties?.label_offset ?? [10, -12]
  const leaderLength = Math.max(7, Math.hypot(dx, dy) - 4)
  const leaderAngle = Math.atan2(dy, dx) * 180 / Math.PI
  return L.divIcon({
    className: 'capital-marker-wrap',
    html: `<span class="capital-marker" style="--capital-dx:${dx}px;--capital-dy:${dy}px;--capital-leader-length:${leaderLength}px;--capital-leader-angle:${leaderAngle}deg;--capital-label-size:${size}px"><i class="capital-point" aria-hidden="true"></i><i class="capital-leader" aria-hidden="true"></i><span class="capital-name">${name}</span></span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}
const cityIcon = (feature, size) => {
  const name = feature.properties?.name ?? ''
  const [dx, dy] = feature.properties?.label_offset ?? [9, -10]
  const leaderLength = Math.max(6, Math.hypot(dx, dy) - 3)
  const leaderAngle = Math.atan2(dy, dx) * 180 / Math.PI
  const labelMode = feature.properties?.label_mode === 'leader' ? 'leader' : 'centered'
  const showLeader = labelMode === 'leader'
  return L.divIcon({
    className: `city-marker-wrap city-label-${labelMode}`,
    html: `<span class="city-marker" style="--city-dx:${dx}px;--city-dy:${dy}px;--city-leader-length:${leaderLength}px;--city-leader-angle:${leaderAngle}deg;--city-label-size:${size}px"><i class="city-point" aria-hidden="true"></i>${showLeader ? '<i class="city-leader" aria-hidden="true"></i>' : ''}<span class="city-name">${escapeHtml(name)}</span></span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}
const boxesOverlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
const screenLabelBox = (center, name, fontSize, spacing, angle = 0, paddingX = 7, paddingY = 5) => {
  const point = map.latLngToContainerPoint(center)
  const width = Math.max(fontSize * 2.2, fontSize * [...name].length * (1 + spacing))
  const height = fontSize * 1.48
  const radians = Math.abs(angle) * Math.PI / 180
  const rotatedWidth = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians))
  const rotatedHeight = Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians))
  return {
    left: point.x - rotatedWidth / 2 - paddingX,
    right: point.x + rotatedWidth / 2 + paddingX,
    top: point.y - rotatedHeight / 2 - paddingY,
    bottom: point.y + rotatedHeight / 2 + paddingY,
  }
}
const clampLabelCenter = (center, name, fontSize, spacing, angle, margin = 14) => {
  const size = map.getSize()
  const box = screenLabelBox(center, name, fontSize, spacing, angle)
  const dx = box.left < margin ? margin - box.left : box.right > size.x - margin ? size.x - margin - box.right : 0
  const dy = box.top < margin ? margin - box.top : box.bottom > size.y - margin ? size.y - margin - box.bottom : 0
  if (!dx && !dy) return center
  return map.containerPointToLatLng(map.latLngToContainerPoint(center).add([dx, dy]))
}
const visibleWetlandExclusionBoxes = (padding = 8) => {
  const bounds = map.getBounds().pad(0.04)
  return wetlands
    .filter((wetland) => bounds.contains(wetlandLatLng(wetland)))
    .map((wetland) => {
      const point = map.latLngToContainerPoint(wetlandLatLng(wetland))
      const placement = wetlandButtonPlacements.get(wetland.id)
      if (placement) return [placement.buttonBox, placement.anchorBox]
      const radius = wetland.featured ? 19 + padding : 16 + padding
      return [{ left: point.x - radius, right: point.x + radius, top: point.y - radius, bottom: point.y + radius }]
    })
    .flat()
}
const visibleInterfaceExclusionBoxes = () => {
  const mapRect = map.getContainer().getBoundingClientRect()
  return [...document.querySelectorAll('.map-overlay-title, .map-tools, .map-legend, .map-compass, .scale-note')]
    .filter((element) => {
      const style = window.getComputedStyle(element)
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0
    })
    .map((element) => {
      const rect = element.getBoundingClientRect()
      return { left: rect.left - mapRect.left - 8, right: rect.right - mapRect.left + 8, top: rect.top - mapRect.top - 8, bottom: rect.bottom - mapRect.top + 8 }
    })
}
const visibleGeoUnitExclusionBoxes = (padding = 8) => {
  const mapRect = map.getContainer().getBoundingClientRect()
  return [...document.querySelectorAll('.geo-unit-label span')]
    .filter((element) => {
      const style = window.getComputedStyle(element)
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0
    })
    .map((element) => {
      const rect = element.getBoundingClientRect()
      return {
        left: rect.left - mapRect.left - padding,
        right: rect.right - mapRect.left + padding,
        top: rect.top - mapRect.top - padding,
        bottom: rect.bottom - mapRect.top + padding,
      }
    })
}
const renderCapitalLabels = () => {
  capitalGroup.clearLayers()
  occupiedCapitalLabelBoxes = []
  if (!capitalFeatures.length) return
  const zoom = map.getZoom()
  const size = zoom < 6.65 ? 11.8 : zoom < 7.75 ? 12.3 : 12.8
  const bounds = map.getBounds().pad(0.08)
  const mapSize = L.point(map.getContainer().clientWidth, map.getContainer().clientHeight)
  const occupied = [...visibleInterfaceExclusionBoxes()]
  capitalFeatures
    .slice()
    .sort((a, b) => Number(b.properties?.priority ?? 0) - Number(a.properties?.priority ?? 0))
    .forEach((feature) => {
      const [longitude, latitude] = feature.geometry?.coordinates ?? []
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
      const point = L.latLng(latitude, longitude)
      if (!bounds.contains(point)) return
      const name = String(feature.properties?.name ?? '').trim()
      if (!name) return
      const sourcePixel = map.latLngToContainerPoint(point)
      // Do not leave a clipped label for a city whose point is outside the
      // current responsive viewport. It will reappear after the user pans.
      if (sourcePixel.x < 0 || sourcePixel.x > mapSize.x || sourcePixel.y < 0 || sourcePixel.y > mapSize.y) return
      const [offsetX, offsetY] = feature.properties?.label_offset ?? [10, -12]
      const pointBox = { left: sourcePixel.x - 5, right: sourcePixel.x + 5, top: sourcePixel.y - 5, bottom: sourcePixel.y + 5 }
      const offsets = [[offsetX, offsetY], [offsetX, -offsetY], [-offsetX, offsetY], [-offsetX, -offsetY]]
      let selectedOffset = null
      let box = null
      for (const [candidateX, candidateY] of offsets) {
        const candidateCenter = map.containerPointToLatLng(sourcePixel.add([candidateX, candidateY]))
        const candidateBox = screenLabelBox(candidateCenter, name, size, 0.1, 0, 5, 4)
        if (candidateBox.left < 7 || candidateBox.top < 7 || candidateBox.right > mapSize.x - 7 || candidateBox.bottom > mapSize.y - 7) continue
        if (occupied.some((other) => boxesOverlap(candidateBox, other) || boxesOverlap(pointBox, other))) continue
        selectedOffset = [candidateX, candidateY]
        box = candidateBox
        break
      }
      // Keep the point and label visible in a dense composition; use a leader
      // when every preferred placement is occupied.
      if (!box) {
        selectedOffset = [offsetX, offsetY]
        const fallbackCenter = clampLabelCenter(map.containerPointToLatLng(sourcePixel.add(selectedOffset)), name, size, 0.1, 0, 10)
        const fallbackPixel = map.latLngToContainerPoint(fallbackCenter)
        selectedOffset = [fallbackPixel.x - sourcePixel.x, fallbackPixel.y - sourcePixel.y]
        box = screenLabelBox(fallbackCenter, name, size, 0.1, 0, 5, 4)
      }
      const [selectedX, selectedY] = selectedOffset
      feature.properties.label_offset = [selectedX, selectedY]
      occupied.push(box, pointBox)
      occupiedCapitalLabelBoxes.push(box, pointBox)
      L.marker(point, {
        pane: 'labelPane',
        icon: capitalIcon(feature, size),
        interactive: false,
        keyboard: false,
      }).addTo(capitalGroup)
    })
}
const renderCityLabels = () => {
  cityGroup.clearLayers()
  occupiedCityLabelBoxes = []
  if (!cityFeatures.length) return
  const zoom = map.getZoom()
  const size = zoom < 6.65 ? 9.4 : zoom < 7.75 ? 9.8 : 10.2
  const bounds = map.getBounds().pad(0.08)
  const mapSize = L.point(map.getContainer().clientWidth, map.getContainer().clientHeight)
  const occupied = [
    ...occupiedCapitalLabelBoxes,
    ...visibleGeoUnitExclusionBoxes(),
    ...visibleWetlandExclusionBoxes(7),
    ...visibleInterfaceExclusionBoxes(),
  ]
  const capitalNames = new Set(capitalFeatures.map((feature) => String(feature.properties?.name ?? '').trim()))
  cityFeatures
    .filter((feature) => !capitalNames.has(String(feature.properties?.name ?? '').trim()))
    .slice()
    .sort((a, b) => Number(b.properties?.priority ?? 0) - Number(a.properties?.priority ?? 0) || String(a.properties?.name ?? '').localeCompare(String(b.properties?.name ?? ''), 'zh-CN'))
    .forEach((feature) => {
      const [longitude, latitude] = feature.geometry?.coordinates ?? []
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
      const point = L.latLng(latitude, longitude)
      if (!bounds.contains(point)) return
      const name = String(feature.properties?.name ?? '').trim()
      if (!name) return
      const sourcePixel = map.latLngToContainerPoint(point)
      if (sourcePixel.x < 0 || sourcePixel.x > mapSize.x || sourcePixel.y < 0 || sourcePixel.y > mapSize.y) return
      const verticalGap = Math.max(9, Math.round(size * 1.18))
      const leaderGap = Math.max(12, Math.round(size * 1.35))
      const pointBox = { left: sourcePixel.x - 4, right: sourcePixel.x + 4, top: sourcePixel.y - 4, bottom: sourcePixel.y + 4 }
      const candidates = [
        { offset: [0, -verticalGap], mode: 'centered' },
        { offset: [0, verticalGap], mode: 'centered' },
        { offset: [leaderGap, -verticalGap], mode: 'leader' },
        { offset: [-leaderGap, -verticalGap], mode: 'leader' },
        { offset: [leaderGap, verticalGap], mode: 'leader' },
        { offset: [-leaderGap, verticalGap], mode: 'leader' },
        { offset: [leaderGap, 0], mode: 'leader' },
        { offset: [-leaderGap, 0], mode: 'leader' },
      ]
      let selectedOffset = null
      let selectedMode = 'leader'
      let box = null
      for (const candidate of candidates) {
        const [candidateX, candidateY] = candidate.offset
        const candidateCenter = map.containerPointToLatLng(sourcePixel.add([candidateX, candidateY]))
        const candidateBox = screenLabelBox(candidateCenter, name, size, 0.04, 0, 4, 3)
        if (candidateBox.left < 7 || candidateBox.top < 7 || candidateBox.right > mapSize.x - 7 || candidateBox.bottom > mapSize.y - 7) continue
        if (occupied.some((other) => boxesOverlap(candidateBox, other) || boxesOverlap(pointBox, other))) continue
        selectedOffset = [candidateX, candidateY]
        selectedMode = candidate.mode
        box = candidateBox
        break
      }
      if (!box) {
        selectedOffset = [leaderGap, -verticalGap]
        const fallbackCenter = clampLabelCenter(map.containerPointToLatLng(sourcePixel.add(selectedOffset)), name, size, 0.04, 0, 8)
        const fallbackPixel = map.latLngToContainerPoint(fallbackCenter)
        selectedOffset = [fallbackPixel.x - sourcePixel.x, fallbackPixel.y - sourcePixel.y]
        box = screenLabelBox(fallbackCenter, name, size, 0.04, 0, 4, 3)
        selectedMode = 'leader'
      }
      feature.properties.label_offset = selectedOffset
      feature.properties.label_mode = selectedMode
      occupied.push(box, pointBox)
      occupiedCityLabelBoxes.push(box, pointBox)
      cityGroup.addLayer(L.marker(point, {
        pane: 'labelPane',
        icon: cityIcon(feature, size),
        interactive: false,
        keyboard: false,
      }))
    })
}
const segmentIntersectsBox = (start, end, box) => {
  const inside = (point) => point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom
  if (inside(start) || inside(end)) return true
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const intersects = (a, b, c, d) => {
    if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x)
      || Math.max(a.y, b.y) < Math.min(c.y, d.y) || Math.max(c.y, d.y) < Math.min(a.y, b.y)) return false
    const abC = cross(a, b, c)
    const abD = cross(a, b, d)
    const cdA = cross(c, d, a)
    const cdB = cross(c, d, b)
    return abC * abD <= 0 && cdA * cdB <= 0
  }
  const corners = [
    L.point(box.left, box.top), L.point(box.right, box.top),
    L.point(box.right, box.bottom), L.point(box.left, box.bottom),
  ]
  return corners.some((corner, index) => intersects(start, end, corner, corners[(index + 1) % corners.length]))
}
const boxCrossesPriorityRiver = (box) => riverLabelFeatures.some((feature) => {
  if (feature.properties?.inside_basin === false) return false
  const level = riverFeatureLevel(feature)
  const isPriority = feature.properties?.main_stem === true || level <= 2 || feature.properties?.major_tributary === true
  if (!isPriority) return false
  const coordinates = feature.geometry?.coordinates ?? []
  const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
  return lines.some((line) => line.slice(1).some((coordinate, index) => {
    const start = map.latLngToContainerPoint([line[index][1], line[index][0]])
    const end = map.latLngToContainerPoint([coordinate[1], coordinate[0]])
    return segmentIntersectsBox(start, end, box)
  }))
})
const renderGeoUnitLabels = () => {
  geoUnitGroup.clearLayers()
  occupiedGeoLabelBoxes = []
  if (!state.showGeoUnits) return
  const zoom = map.getZoom()
  const bounds = map.getBounds().pad(0.08)
  const sizeBand = zoom < 5.8 ? 0 : zoom < 7.3 ? 1 : 2
  const occupied = [...occupiedCapitalLabelBoxes, ...occupiedCityLabelBoxes, ...visibleWetlandExclusionBoxes(9), ...visibleInterfaceExclusionBoxes()]
  geoUnits
    .sort((a, b) => Number(b.labelPriority ?? 0) - Number(a.labelPriority ?? 0))
    .forEach((unit) => {
      const size = Number(unit.sizes?.[sizeBand] ?? (unit.rank === 'major' ? [20, 24, 27][sizeBand] : [15, 18, 21][sizeBand]))
      const spacing = Number(unit.spacings?.[sizeBand] ?? (unit.rank === 'major' ? [0.22, 0.26, 0.3][sizeBand] : [0.16, 0.2, 0.24][sizeBand]))
      const opacity = Number(unit.opacities?.[sizeBand] ?? (unit.rank === 'major' ? 0.82 : 0.72))
      const layoutAngle = desktopGeoUnitVertical(unit) ? 90 : (unit.labelAngle ?? 0)
      const candidatePositions = [unit.labelPosition, ...(unit.labelAlternates ?? []), unit.position]
        .filter((position) => Array.isArray(position))
        .map((position) => L.latLng(position))
        .filter((position) => bounds.contains(position))
      let placement = null
      let placementBox = null
      for (const candidate of candidatePositions) {
        const position = clampLabelCenter(candidate, unit.name, size, spacing, layoutAngle)
        const box = screenLabelBox(position, unit.name, size, spacing, layoutAngle, 8, 6)
        if (occupied.some((other) => boxesOverlap(box, other)) || boxCrossesPriorityRiver(box)) continue
        placement = position
        placementBox = box
        break
      }
      if (!placement && candidatePositions.length) {
        placement = clampLabelCenter(candidatePositions[0], unit.name, size, spacing, layoutAngle)
        placementBox = screenLabelBox(placement, unit.name, size, spacing, layoutAngle, 8, 6)
      }
      if (!placement || !placementBox) return
      occupied.push(placementBox)
      occupiedGeoLabelBoxes.push(placementBox)
      L.marker(placement, {
      pane: 'geoUnitPane',
      icon: geoUnitIcon(unit, size, unit.labelAngle ?? 0, spacing, opacity),
      interactive: false,
      keyboard: false,
      }).addTo(geoUnitGroup)
    })
  const geoLabelBoxes = visibleGeoUnitExclusionBoxes()
  const overlapsWetlandButton = [...wetlandButtonPlacements.values()]
    .some((placement) => geoLabelBoxes.some((box) => boxesOverlap(placement.buttonBox, box)))
  if (overlapsWetlandButton) refreshWetlandButtonLayout()
}
fetch('/data/geographic-units.json')
  .then((response) => response.json())
  .then((data) => {
    geoUnits = Array.isArray(data.units) ? data.units : []
    renderGeoUnitLabels()
    renderHydroLabels()
  })
  .catch(() => {})
const welcomeGeographyReady = fetch('/data/geographic-unit-boundaries.geojson')
  .then((response) => {
    if (!response.ok) throw new Error(`Geographic-unit boundaries returned ${response.status}`)
    return response.json()
  })
  .then((data) => {
    geoUnitBoundaryData = data
    renderGeoUnitBoundaries()
  })
  .catch((error) => console.warn('Geographic-unit boundaries unavailable:', error))
fetch('/data/provincial-capitals.geojson')
  .then((response) => response.json())
  .then((data) => {
    capitalFeatures = Array.isArray(data.features) ? data.features : []
    renderCapitalLabels()
    renderCityLabels()
    renderGeoUnitLabels()
    renderHydroLabels()
  })
  .catch(() => {})
fetch('/data/yellow-river-cities.geojson')
  .then((response) => { if (!response.ok) throw new Error(`Yellow River city annotations HTTP ${response.status}`); return response.json() })
  .then((data) => {
    cityFeatures = Array.isArray(data.features) ? data.features : []
    renderCityLabels()
    renderGeoUnitLabels()
    renderHydroLabels()
  })
  .catch((error) => console.warn('Yellow River city annotations unavailable.', error))
const terrainContextGroup = L.layerGroup().addTo(map)
const terrainGroup = L.layerGroup().addTo(map)
let terrainBasinMask = null
const terrainContextImage = L.imageOverlay('/data/terrain-context.png', studyBounds, { opacity: 0.48, pane: 'terrainContextPane', className: 'terrain-context-layer', interactive: false }).addTo(terrainContextGroup)
const welcomeTerrainReady = new Promise((resolve, reject) => {
  const image = terrainContextImage.getElement()
  if (image.complete && image.naturalWidth > 0) resolve()
  else {
    terrainContextImage.once('load', resolve)
    terrainContextImage.once('error', () => reject(new Error('Welcome map terrain unavailable')))
  }
})
const basinLayer = L.layerGroup().addTo(map)
let basinFeature = null
const welcomeBasinReady = fetch('/data/basin.geojson').then((response) => response.json()).then((data) => {
  basinFeature = data
  const layer = L.geoJSON(data, { pane: 'basinPane', style: { color: '#8c6a52', weight: 1.45, opacity: 0.84, fillColor: '#d1a778', fillOpacity: 0.055, lineCap: 'round', lineJoin: 'round', interactive: false } }).addTo(basinLayer)
  terrainBasinMask = L.geoJSON(data, { pane: 'terrainMaskPane', style: { stroke: false, fillColor: '#eceee6', fillOpacity: 0.92, interactive: false } })
  if (!state.showTerrain) terrainBasinMask.addTo(map)
  const bounds = layer.getBounds()
  if (bounds.isValid()) basinBounds.extend(bounds)
  renderHydroLabels()
  renderAllLakeSurfaces()
})
// Terrain is carried by the continuous relief raster. Contour lines and the
// former CLCD surface-cover texture are intentionally omitted from the map.

const waterGroup = L.layerGroup().addTo(map)
let wetlandWaterOutsideLayer = null
let classifiedLakeLayer = null
let representativeWaterLayer = null
let habitatSurfaceLayer = null
const habitatSurfaceWetlandIds = new Set()
const habitatSurfaceBoundsByWetland = new Map()
let wetlandWaterCategoryByValue = new Map()
let classifiedLakePropertiesById = new Map()
const marshWaterValues = new Set([1, 4, 7, 8])
const habitatWaterClasses = {
  lake: { value: 3, label: '湖泊', color: '#315F87' },
  river: { value: 2, label: '河流', color: '#4F8FA3' },
  reservoir: { value: 5, label: '水库/坑塘', color: '#A98B5F' },
  'herbaceous-marsh': { value: 1, label: '草本沼泽', color: '#7FA889' },
  'coastal-herbaceous-marsh': { value: 7, label: '滨海草本沼泽', color: '#559A89' },
}
const fallbackLegendWaterCategories = [
  { value: 3, name: '湖泊', color: habitatWaterClasses.lake.color },
  { value: 2, name: '河流水面', color: habitatWaterClasses.river.color },
  { value: 'marsh', name: '沼泽湿地', color: habitatWaterClasses['herbaceous-marsh'].color },
  { value: 5, name: '水库/坑塘', color: habitatWaterClasses.reservoir.color },
]
const legendGeoAreas = [
  { name: '青藏高原', key: 'qinghai_tibet_plateau', color: '#d3e1dc' },
  { name: '黄土高原', key: 'loess_plateau', color: '#c6a36c' },
  { name: '宁夏平原', key: 'ningxia_plain', color: '#a5c887' },
  { name: '河套平原', key: 'hetao_plain', color: '#5f9f7d' },
  { name: '黄河三角洲', key: 'yellow_river_delta', color: '#78adbf' },
]
let legendWaterCategories = fallbackLegendWaterCategories
const legendSymbolMarkup = (item) => {
  if (item.symbol === 'city') return '<span class="legend-city-symbol" aria-hidden="true"><i class="standard"></i></span>'
  if (item.symbol === 'habitat') return '<span class="legend-wetland-button" aria-hidden="true"><i></i><i></i><i></i></span>'
  if (item.symbol === 'river') return '<span class="river-rank-sample" aria-hidden="true"><i class="rank-1"></i><i class="rank-2"></i><i class="rank-3"></i><i class="rank-4"></i></span>'
  if (item.symbol === 'connection') return `<span class="legend-connection-sample" style="--legend-line-color:${escapeHtml(item.color)}" aria-hidden="true"></span>`
  if (item.symbol === 'water') return `<span class="legend-area-swatch legend-water-area-swatch" style="--legend-area-color:${escapeHtml(item.color)}" aria-hidden="true"></span>`
  if (item.symbol === 'quality') return `<span class="legend-quality-swatch" style="--legend-quality-color:${escapeHtml(item.color)}" aria-hidden="true"></span>`
  if (item.symbol === 'quality-note') return '<span class="legend-quality-note-mark" aria-hidden="true">i</span>'
  return `<span class="legend-area-swatch legend-geo-area-swatch" data-geo-unit="${escapeHtml(item.key)}" style="--legend-area-color:${escapeHtml(item.color)}" aria-hidden="true"></span>`
}
const mapLegendItems = () => {
  if (habitatQualityIsActive()) {
    const site = habitatQualitySiteFor(state.habitatQualitySiteId)
    const record = habitatQualityRecordFor(site)
    const classItems = [...habitatQualityClasses].reverse().map((item) => ({
      geometry: 'area',
      symbol: 'quality',
      label: `${item.label} ${item.min.toFixed(1)}–${Math.min(1, item.max).toFixed(1)}`,
      color: item.color,
    }))
    return [
      { geometry: 'note', symbol: 'quality-note', label: `${site?.shortName || '生境'} · ${record?.year ?? state.habitatQualityYear} 年` },
      ...classItems,
      { geometry: 'note', symbol: 'quality-note', label: '区内相对指数' },
    ]
  }
  const items = [{ geometry: 'point', symbol: 'city', label: '城市' }]
  if (state.view === 'bird' || state.view === 'wetland') items.push({ geometry: 'point', symbol: 'habitat', label: '生境' })
  items.push({ geometry: 'line', symbol: 'river', label: '河流水系' })
  const selectedBird = state.view === 'bird' ? birdsById.get(state.selectedBird) : null
  if (selectedBird && birdWetlands(selectedBird).length > 1) items.push({ geometry: 'line', symbol: 'connection', label: '候鸟关联路径', color: birdColor(selectedBird) })
  if (state.view !== 'home') legendWaterCategories.forEach((category) => items.push({ geometry: 'area', domain: 'water', symbol: 'water', label: category.name, color: category.color }))
  legendGeoAreas.forEach((area) => items.push({ geometry: 'area', domain: 'geo', symbol: 'geo', label: area.name, color: area.color, key: area.key }))
  return items
}
const renderMapLegend = () => {
  const title = document.querySelector('#map-legend-title')
  const list = document.querySelector('#map-legend-list')
  if (title) title.textContent = {
    home: '图例 · 全流域',
    bird: '图例 · 候鸟',
    wetland: habitatQualityIsActive() ? '图例 · 生境质量' : '图例 · 生境',
    solar: '图例 · 底图',
  }[state.view] || '图例'
  if (!list) return
  const items = mapLegendItems()
  list.innerHTML = items.map((item, index) => {
    const geometryStart = index > 0 && items[index - 1].geometry !== item.geometry
    const domainFirstIndex = item.domain ? items.findIndex((candidate) => candidate.domain === item.domain) : -1
    const domainIndex = domainFirstIndex >= 0 ? index - domainFirstIndex : -1
    const areaSectionStart = item.geometry === 'area' && domainIndex >= 0 && domainIndex < 2
    const classNames = [
      'legend-ordered-item',
      geometryStart ? 'is-geometry-start' : '',
      areaSectionStart ? 'is-area-section-start' : '',
      domainIndex === 0 ? 'is-area-section-first' : '',
    ].filter(Boolean).join(' ')
    const domainAttribute = item.domain ? ` data-domain="${item.domain}"` : ''
    return `<li class="${classNames}" data-geometry="${item.geometry}" data-symbol="${escapeHtml(item.symbol)}"${domainAttribute}><span class="legend-symbol-slot">${legendSymbolMarkup(item)}</span><span class="legend-item-label">${escapeHtml(item.label)}</span></li>`
  }).join('')
  list.classList.remove('is-refreshed')
  window.requestAnimationFrame(() => list.classList.add('is-refreshed'))
}
const classifiedLakePopupOptions = (() => {
  const compactViewport = window.matchMedia('(max-width: 900px)').matches
  return {
    className: 'classified-lake-popup',
    maxWidth: compactViewport ? Math.max(220, Math.min(292, window.innerWidth - 92)) : 292,
    autoPanPadding: [28, 28],
    autoPanPaddingTopLeft: compactViewport ? [28, 96] : [28, 28],
    // The mobile map sits underneath the fixed 81 px header, so move the
    // popup body below that visual obstruction even when basin bounds clamp panning.
    offset: compactViewport ? [0, 128] : [0, 7],
  }
})()
const darkerMapColor = (color) => d3.color(color)?.darker(0.78).formatHex() || '#4f6765'
const renderWetlandWaterLegend = (data) => {
  const grids = [...document.querySelectorAll('[data-wetland-water-legend]')]
  const notes = [...document.querySelectorAll('.wetland-water-legend-note')]
  // The unified legend explains lake fills, so omit raster-only categories
  // that have no corresponding current lake feature.
  const sourceCategories = (data.categories ?? []).filter((category) => Number(category.lake_count) > 0)
  wetlandWaterCategoryByValue = new Map(sourceCategories.map((category) => [Number(category.value), category]))
  const marshCategories = sourceCategories.filter((category) => marshWaterValues.has(Number(category.value)))
  const marshCategory = marshCategories.length
    ? {
        value: 'marsh',
        name: '沼泽湿地',
        color: wetlandWaterCategoryByValue.get(1)?.color || '#7FA889',
      }
    : null
  const categories = sourceCategories.filter((category) => !marshWaterValues.has(Number(category.value)))
  if (marshCategory) categories.push(marshCategory)
  const categoryOrder = [3, 2, 'marsh', 5]
  categories.sort((a, b) => categoryOrder.indexOf(a.value === 'marsh' ? 'marsh' : Number(a.value)) - categoryOrder.indexOf(b.value === 'marsh' ? 'marsh' : Number(b.value)))
  const normalizedCategories = categories.map((category) => ({
    value: category.value,
    name: Number(category.value) === 2 ? '河流水面' : category.name,
    color: category.color,
  }))
  legendWaterCategories = normalizedCategories.length ? normalizedCategories : fallbackLegendWaterCategories
  const renderCategory = (category) => `<div class="wetland-water-legend-item" data-category-value="${escapeHtml(String(category.value))}" style="--wetland-water-color:${escapeHtml(category.color)}"><span class="wetland-water-swatch" aria-hidden="true"></span><span class="legend-category-name">${escapeHtml(Number(category.value) === 2 ? '河流水面' : category.name)}</span></div>`
  grids.forEach((grid) => { grid.innerHTML = categories.map(renderCategory).join('') })
  notes.forEach((note) => { note.textContent = '' })
  renderMapLegend()
}
const lakeDisplayCategory = (properties = {}) => {
  const sourceValue = Number(properties.dominant_value)
  if (marshWaterValues.has(sourceValue)) {
    return {
      label: '沼泽湿地',
      color: wetlandWaterCategoryByValue.get(1)?.color || '#7FA889',
      sourceName: properties.dominant_name || '沼泽湿地',
    }
  }
  return {
    label: properties.dominant_name || '湖泊',
    color: properties.dominant_color || '#315F87',
    sourceName: properties.dominant_name || '湖泊',
  }
}
const classifiedLakeTooltip = (feature) => {
  const properties = feature?.properties ?? {}
  const name = validMapName(properties.name) ? properties.name : '未命名湖泊'
  const display = lakeDisplayCategory(properties)
  const isMarsh = marshWaterValues.has(Number(properties.dominant_value))
  const share = Number(properties.dominant_share)
  const shareText = Number.isFinite(share) ? ` · 主导占比 ${(share * 100).toFixed(1)}%` : ''
  return isMarsh
    ? `${escapeHtml(name)} · ${escapeHtml(display.label)}<small>源分类：${escapeHtml(display.sourceName)}${shareText}</small>`
    : `${escapeHtml(name)} · ${escapeHtml(display.label)}${shareText}`
}
const classifiedLakeStyle = (feature) => {
  const properties = feature?.properties ?? {}
  const rasterDominant = properties.classification_basis === 'raster_dominant' || properties.raster_status === 'classified'
  const fillColor = lakeDisplayCategory(properties).color
  return {
    pane: 'classifiedLakePane',
    className: `classified-lake-surface ${rasterDominant ? 'is-raster-dominant' : 'is-attribute-fallback'}`,
    color: darkerMapColor(fillColor),
    weight: rasterDominant ? 0.48 : 0.42,
    opacity: 0.68,
    dashArray: null,
    fillColor,
    fillOpacity: rasterDominant ? 0.36 : 0.3,
    interactive: false,
  }
}
const renderClassifiedLakeLayer = (data) => {
  classifiedLakeLayer = L.geoJSON(data, {
    pane: 'classifiedLakePane',
    style: classifiedLakeStyle,
    interactive: true,
    onEachFeature: (feature, layer) => {
      layer.bindTooltip(classifiedLakeTooltip(feature), {
        direction: 'top',
        sticky: true,
        className: 'classified-lake-tooltip',
        opacity: 0.98,
      })
    },
  }).addTo(waterGroup)
}
const habitatSurfaceColor = (waterClass) => {
  const definition = habitatWaterClasses[waterClass] || habitatWaterClasses.lake
  return wetlandWaterCategoryByValue.get(definition.value)?.color || definition.color
}
const representativeWaterStyle = (feature) => {
  const classifiedProperties = classifiedLakePropertiesById.get(feature?.properties?.lake_id)
  const classifiedMarsh = classifiedProperties && marshWaterValues.has(Number(classifiedProperties.dominant_value))
  const color = classifiedMarsh ? lakeDisplayCategory(classifiedProperties).color : habitatSurfaceColor(feature?.properties?.waterClass)
  const contextual = state.view !== 'wetland'
  return {
    pane: 'representativeWaterPane',
    className: 'representative-water-surface',
    color: darkerMapColor(color),
    weight: 1.05,
    opacity: contextual ? 0.45 : 0.96,
    fillColor: color,
    fillOpacity: contextual ? 0.28 : 0.82,
    interactive: true,
  }
}
const representativeWaterHoverStyle = () => {
  const contextual = state.view !== 'wetland'
  return {
    weight: contextual ? 1.35 : 1.65,
    opacity: contextual ? 0.72 : 1,
    fillOpacity: contextual ? 0.46 : 0.94,
  }
}
const formatWaterArea = (value) => {
  const area = Number(value)
  if (!Number.isFinite(area)) return '—'
  const maximumFractionDigits = area >= 100 ? 0 : area >= 10 ? 1 : 2
  return `${area.toLocaleString('zh-CN', { maximumFractionDigits })} km²`
}
const representativeWaterPopup = (feature) => {
  const properties = feature?.properties ?? {}
  const definition = habitatWaterClasses[properties.waterClass] || habitatWaterClasses.lake
  const color = habitatSurfaceColor(properties.waterClass)
  const name = validMapName(properties.name) ? properties.name : '未命名水体'
  const basis = properties.waterClassBasis || `根据水体属性归入${definition.label}类别。`
  return `<article class="classified-lake-card representative-water-card"><span class="classified-lake-kicker">水体信息</span><h3>${escapeHtml(name)}</h3><span class="classified-lake-type" style="--lake-class-color:${escapeHtml(color)}">${escapeHtml(definition.label)}</span><dl><div><dt>水体类型</dt><dd>${escapeHtml(definition.label)}</dd></div><div><dt>面积（约）</dt><dd>${escapeHtml(formatWaterArea(properties.areaKm2))}</dd></div></dl><p class="classified-lake-basis">${escapeHtml(basis)}</p><p class="representative-water-source">水面按真实形状显示，颜色对应地图图例。</p></article>`
}
const updateRepresentativeWaterStyles = () => representativeWaterLayer?.setStyle(representativeWaterStyle)
const renderRepresentativeWaterLayer = (data) => {
  representativeWaterLayer = L.geoJSON(data, {
    pane: 'representativeWaterPane',
    bubblingMouseEvents: false,
    style: representativeWaterStyle,
    onEachFeature: (feature, layer) => {
      const classifiedProperties = classifiedLakePropertiesById.get(feature.properties?.lake_id)
      const classifiedMarsh = classifiedProperties && marshWaterValues.has(Number(classifiedProperties.dominant_value))
      const definition = classifiedMarsh ? lakeDisplayCategory(classifiedProperties) : (habitatWaterClasses[feature.properties?.waterClass] || habitatWaterClasses.lake)
      const name = validMapName(feature.properties?.name) ? feature.properties.name : '未命名水体'
      layer.on('add', () => {
        const element = layer.getElement()
        element?.setAttribute('data-lake-id', feature.properties?.lake_id || '')
        element?.setAttribute('data-water-class', feature.properties?.waterClass || '')
      })
      layer.bindTooltip(classifiedMarsh ? classifiedLakeTooltip({ properties: classifiedProperties }) : `${name} · ${definition.label}`, { direction: 'top', sticky: true, className: 'classified-lake-tooltip' })
      layer.bindPopup(representativeWaterPopup(feature), classifiedLakePopupOptions)
      layer.on('mouseover', () => layer.setStyle(representativeWaterHoverStyle()))
      layer.on('mouseout', () => layer.setStyle(representativeWaterStyle(feature)))
      layer.on('click', (event) => L.DomEvent.stopPropagation(event.originalEvent))
    },
  }).addTo(waterGroup)
  updateRepresentativeWaterStyles()
}
const habitatSurfaceStyle = (feature) => {
  const wetlandId = feature?.properties?.wetlandId
  const color = habitatSurfaceColor(feature?.properties?.waterClass)
  const visual = wetlandMarkerVisuals.get(wetlandId) || {}
  const selected = state.selectedWetland === wetlandId
  const ensembleMode = state.view === 'solar' && state.migrationMode === 'group'
  const homeMode = state.view === 'home'
  const muted = Boolean(visual.muted)
  return {
    pane: 'habitatSurfacePane',
    className: 'habitat-water-surface',
    color: darkerMapColor(color),
    weight: selected ? 2.1 : 1.05,
    opacity: homeMode ? 0 : muted ? 0.32 : selected ? 1 : 0.96,
    fillColor: color,
    fillOpacity: homeMode ? 0 : muted ? 0.15 : ensembleMode ? 0.32 : selected ? 0.94 : 0.82,
    interactive: true,
  }
}
const updateHabitatSurfaceStyles = () => habitatSurfaceLayer?.setStyle(habitatSurfaceStyle)
const renderHabitatSurfaceLayer = (data) => {
  habitatSurfaceWetlandIds.clear()
  habitatSurfaceBoundsByWetland.clear()
  ;(data.features ?? []).forEach((feature) => {
    const wetlandId = feature.properties?.wetlandId
    if (wetlandId) habitatSurfaceWetlandIds.add(wetlandId)
  })
  habitatSurfaceLayer = L.geoJSON(data, {
    pane: 'habitatSurfacePane',
    bubblingMouseEvents: false,
    style: habitatSurfaceStyle,
    onEachFeature: (feature, layer) => {
      const wetland = wetlands.find((item) => item.id === feature.properties?.wetlandId)
      const wetlandId = feature.properties?.wetlandId
      const bounds = layer.getBounds()
      if (wetlandId && bounds.isValid()) habitatSurfaceBoundsByWetland.set(wetlandId, bounds)
      const definition = habitatWaterClasses[feature.properties?.waterClass] || habitatWaterClasses.lake
      layer.on('add', () => layer.getElement()?.setAttribute('data-wetland-id', feature.properties?.wetlandId || ''))
      layer.bindTooltip(`${wetland?.name || feature.properties?.wetlandName || '生境'} · ${definition.label}`, { direction: 'top', sticky: true, className: 'classified-lake-tooltip' })
      layer.on('mouseover', () => layer.setStyle({ weight: 1.65, opacity: 1, fillOpacity: 0.94 }))
      layer.on('mouseout', () => layer.setStyle(habitatSurfaceStyle(feature)))
      layer.on('click', (event) => {
        L.DomEvent.stopPropagation(event.originalEvent)
        if (wetland) selectWetland(wetland.id)
      })
    },
  }).addTo(waterGroup)
  updateHabitatSurfaceStyles()
  if (state.view === 'wetland') scheduleHabitatGuide()
}
const fetchWaterData = (assetPath, label) => fetch(assetPath).then((response) => {
  if (!response.ok) throw new Error(`${label} HTTP ${response.status}`)
  return response.json()
})
const renderWaterSurfaceLayers = (classifiedAsset) => Promise.all([
  fetchWaterData(classifiedAsset, 'Classified lakes'),
  fetchWaterData('/data/representative-water-surfaces.geojson', 'Representative water surfaces'),
  fetchWaterData('/data/habitat-water-surfaces.geojson', 'Habitat water surfaces'),
]).then(([classifiedData, representativeData, habitatData]) => {
  classifiedLakePropertiesById = new Map((classifiedData.features ?? []).map((feature) => [feature.properties?.lake_id, feature.properties ?? {}]).filter(([id]) => id))
  const representativeIds = new Set(representativeData.features.map((feature) => feature.properties?.lake_id).filter(Boolean))
  const habitatSourceIndexes = new Set(habitatData.features.flatMap((feature) => feature.properties?.sourceFeatureIds ?? []).map(Number))
  const backgroundFeatures = classifiedData.features.filter((feature) => !representativeIds.has(feature.properties?.lake_id))
  const ordinaryRepresentativeFeatures = representativeData.features.filter((feature) => !habitatSourceIndexes.has(Number(feature.properties?.source_index)))
  if (backgroundFeatures.length !== 226 || ordinaryRepresentativeFeatures.length !== 135 || habitatData.features.length !== 19) {
    throw new Error(`Unexpected water layer counts: background=${backgroundFeatures.length}, representative=${ordinaryRepresentativeFeatures.length}, habitat=${habitatData.features.length}`)
  }
  renderClassifiedLakeLayer({ ...classifiedData, features: backgroundFeatures })
  renderRepresentativeWaterLayer({ ...representativeData, features: ordinaryRepresentativeFeatures })
  renderHabitatSurfaceLayer(habitatData)
  refreshWetlandButtonLayout()
})
fetch('/data/wetland-water-2015.json')
  .then((response) => {
    if (!response.ok) throw new Error(`Wetland water metadata HTTP ${response.status}`)
    return response.json()
  })
  .then((data) => {
    if (!Array.isArray(data.bounds) || data.bounds.length !== 2) throw new Error('Invalid wetland water bounds')
    renderWetlandWaterLegend(data)
    const outsideRasterAsset = data.outside_lake_raster?.asset ?? '/data/wetland-water-2015-outside-lakes.png'
    wetlandWaterOutsideLayer = L.imageOverlay(outsideRasterAsset, data.bounds, {
      opacity: 0.68,
      pane: 'wetlandRasterPane',
      className: 'wetland-water-classification-layer wetland-water-outside-lakes-layer',
      interactive: false,
    })
    if (state.showWetlandRasterOutside && state.showWater) wetlandWaterOutsideLayer.addTo(waterGroup)
    return renderWaterSurfaceLayers(data.lake_classification?.asset ?? '/data/lakes-classified-2015.geojson')
  })
  .catch((error) => {
    const note = document.querySelector('#wetland-water-legend-note')
    if (note) note.textContent = '分类图例暂不可用'
    console.warn('2015 wetland water classification unavailable.', error)
  })
const riparianImage = L.imageOverlay('/data/riparian-influence.png', terrainBounds, { opacity: 0.88, pane: 'riparianPane', className: 'riparian-influence-layer', interactive: false }).addTo(waterGroup)
let majorLakeNames = new Set()
let allLakeFeatures = []
let allLakeLayer = null
let externalLakeAreaThreshold = null
const lakeRepresentativeCenter = (feature) => {
  const layer = L.geoJSON(feature)
  const bounds = layer.getBounds()
  return bounds.isValid() ? bounds.getCenter() : null
}
const lakeIsInsideBasin = (feature) => {
  const center = lakeRepresentativeCenter(feature)
  if (!center) return false
  if (basinFeature) return d3.geoContains(basinFeature, [center.lng, center.lat])
  return basinBounds.contains(center)
}
const lakeSurfaceAllowed = ({ feature, area }) => {
  if (lakeIsInsideBasin(feature)) return true
  if (externalLakeAreaThreshold === null) return true
  return (area ?? d3.geoArea(feature)) >= externalLakeAreaThreshold
}
const renderAllLakeSurfaces = () => {
  if (!allLakeFeatures.length) return
  if (allLakeLayer) waterGroup.removeLayer(allLakeLayer)
  const riverNames = new Set(riverLabelFeatures.filter((feature) => feature.properties?.inside_basin !== false).map((feature) => canonicalHydroName(feature.properties?.name ?? feature.properties?.NAME)).filter(Boolean))
  const features = allLakeFeatures
    .filter(({ feature, name, area }) => lakeSurfaceAllowed({ feature, area }) && !majorLakeNames.has(canonicalHydroName(name)) && !riverNames.has(canonicalHydroName(name)) && !/(河|江|渠|溪)$/.test(name))
  if (!features.length) return
  allLakeLayer = L.geoJSON({ type: 'FeatureCollection', features: features.map(({ feature }) => feature) }, {
    pane: 'lakeAllPane',
    style: { color: '#5b9094', weight: 0.55, opacity: 0.62, fillColor: '#78a6a4', fillOpacity: 0.24, interactive: false },
  }).addTo(waterGroup)
}
const riverLabelGroup = L.layerGroup().addTo(map)
const lakeLabelGroup = L.layerGroup().addTo(map)
let riverLabelFeatures = []
let riverMajorFeatures = []
let riverSecondaryFeatures = []
let riverQuaternaryFeatures = []
let lakeLabelFeatures = []
const hydroFeatureBounds = new WeakMap()
const cachedFeatureBounds = (feature) => {
  if (!feature || typeof feature !== 'object') return null
  const cached = hydroFeatureBounds.get(feature)
  if (cached) return cached
  const bounds = L.geoJSON(feature).getBounds()
  if (bounds.isValid()) hydroFeatureBounds.set(feature, bounds)
  return bounds
}

const featureCenter = (feature) => {
  const layer = L.geoJSON(feature)
  const bounds = layer.getBounds()
  return bounds.isValid() ? bounds.getCenter() : null
}
const validMapName = (name) => Boolean(name && !String(name).includes('\ufffd') && /[\u4e00-\u9fa5A-Za-z]/.test(String(name)))
const canonicalHydroName = (name) => String(name ?? '').replace(/[（(].*?[）)]/g, '').replace(/\s+/g, '').trim()
const riverFeatureLevel = (feature) => Number(feature.properties?.display_level ?? feature.properties?.level ?? feature.properties?.LEVEL_RIVE)
const looksLikeLakeName = (name) => /(湖|水库|海子|海$|池$|淖|泡$|泽$|诺尔|纽尔|错|措|茶卡|盐池|库$)/.test(String(name ?? ''))
const lakeLabelIcon = (name, rank, size) => L.divIcon({
  className: `map-feature-label lake-label ${rank < 10 ? 'lake-label-major' : rank < 32 ? 'lake-label-medium' : 'lake-label-small'}`,
  html: `<span style="--lake-label-size:${size}px">${name}</span>`,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
})
const riverLabelIcon = (name, level, angle, size, spacing) => L.divIcon({
  className: `map-feature-label river-label level-${level} ${name === '黄河' ? 'river-label-major' : ''}`,
  html: `<span style="--label-angle:${angle}deg;--river-label-size:${size}px;--river-label-spacing:${spacing}em">${name}</span>`,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
})
const featureLength = (feature) => {
  const coordinates = feature.geometry?.coordinates ?? []
  const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
  return lines.reduce((total, line) => total + line.slice(1).reduce((sum, point, index) => {
    const previous = line[index]
    return sum + Math.hypot(point[0] - previous[0], point[1] - previous[1])
  }, 0), 0)
}
const longestLine = (feature) => {
  const coordinates = feature.geometry?.coordinates ?? []
  const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
  return lines.reduce((longest, line) => featureLength({ geometry: { type: 'LineString', coordinates: line } }) > featureLength({ geometry: { type: 'LineString', coordinates: longest } }) ? line : longest, lines[0] ?? [])
}
const linePointAt = (line, fraction = 0.5) => {
  if (!line?.length) return null
  const lengths = line.slice(1).map((point, index) => Math.hypot(point[0] - line[index][0], point[1] - line[index][1]))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  if (!total) return line[0]
  let distance = total * fraction
  for (let index = 0; index < lengths.length; index += 1) {
    if (distance <= lengths[index]) {
      const ratio = lengths[index] ? distance / lengths[index] : 0
      return [line[index][0] + (line[index + 1][0] - line[index][0]) * ratio, line[index][1] + (line[index + 1][1] - line[index][1]) * ratio]
    }
    distance -= lengths[index]
  }
  return line[line.length - 1]
}
const lineScreenAngle = (line, fraction = 0.5) => {
  if (!line || line.length < 2) return 0
  const startPoint = linePointAt(line, Math.max(0, fraction - 0.08))
  const endPoint = linePointAt(line, Math.min(1, fraction + 0.08))
  const start = map.latLngToContainerPoint([startPoint[1], startPoint[0]])
  const end = map.latLngToContainerPoint([endPoint[1], endPoint[0]])
  let angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI
  if (angle > 90 || angle < -90) angle += 180
  return Math.round(angle * 10) / 10
}
const lineLabelCandidates = (feature, bounds) => {
  const coordinates = feature.geometry?.coordinates ?? []
  const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
  const fractions = [0.5, 0.34, 0.66, 0.2, 0.8]
  return lines
    .flatMap((line) => fractions.map((fraction) => {
      const point = linePointAt(line, fraction)
      if (!point) return null
      const center = L.latLng(point[1], point[0])
      return bounds.contains(center) ? { center, angle: lineScreenAngle(line, fraction) } : null
    }).filter(Boolean))
}
// 北洛河由多个分段组成，单独按“最长分段中点”会把名称推向源头或
// 汇入口。这个锚点按 13 段主干从源头到汇入口的累计河长中点计算，
// 再吸附到最近的真实线段。
const namedRiverMidpointAnchors = new Map([
  ['北洛河', [109.389135, 36.011307]],
])
const namedRiverMidpointCandidate = (name, segments, bounds) => {
  const targetCoordinates = namedRiverMidpointAnchors.get(name)
  if (!targetCoordinates) return null
  const target = map.latLngToContainerPoint([targetCoordinates[1], targetCoordinates[0]])
  let nearest = null
  segments.forEach(({ feature }) => {
    const coordinates = feature.geometry?.coordinates ?? []
    const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
    lines.forEach((line) => line.slice(1).forEach((coordinate, index) => {
      const start = map.latLngToContainerPoint([line[index][1], line[index][0]])
      const end = map.latLngToContainerPoint([coordinate[1], coordinate[0]])
      const snapped = closestScreenPointOnSegment(target, start, end)
      const distance = snapped.point.distanceTo(target)
      if (!nearest || distance < nearest.distance) {
        let angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI
        if (angle > 90 || angle < -90) angle += 180
        nearest = { center: map.containerPointToLatLng(snapped.point), angle: Math.round(angle * 10) / 10, distance }
      }
    }))
  })
  return nearest && bounds.contains(nearest.center) ? nearest : null
}
const closestScreenPointOnSegment = (point, start, end) => {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const denominator = dx * dx + dy * dy
  const ratio = denominator ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / denominator)) : 0
  return { point: L.point(start.x + ratio * dx, start.y + ratio * dy), ratio }
}
const yellowRiverCandidatesNearGuide = (guidePosition) => {
  const guide = map.latLngToContainerPoint(guidePosition)
  const candidates = []
  riverMajorFeatures
    .filter((feature) => canonicalHydroName(feature.properties?.name) === '黄河' && feature.properties?.main_stem === true)
    .forEach((feature) => {
      const coordinates = feature.geometry?.coordinates ?? []
      const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
      lines.forEach((line) => line.slice(1).forEach((coordinate, index) => {
        if (index % 10 !== 0 && index !== line.length - 2) return
        const start = map.latLngToContainerPoint([line[index][1], line[index][0]])
        const end = map.latLngToContainerPoint([coordinate[1], coordinate[0]])
        const snapped = closestScreenPointOnSegment(guide, start, end)
        const distance = snapped.point.distanceTo(guide)
        let angle = Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI
        if (angle > 90 || angle < -90) angle += 180
        candidates.push({ center: map.containerPointToLatLng(snapped.point), angle: Math.round(angle * 10) / 10, distance })
      }))
    })
  const kept = []
  candidates.sort((a, b) => a.distance - b.distance).forEach((candidate) => {
    const point = map.latLngToContainerPoint(candidate.center)
    if (kept.every((other) => other.point.distanceTo(point) > 24)) kept.push({ ...candidate, point })
  })
  return kept
}
const collectNamedRiverSegments = (features, nameKey = 'name') => {
  const byName = new Map()
  features.forEach((feature) => {
    const name = String(feature.properties?.[nameKey] ?? '').trim()
    if (!validMapName(name)) return
    const length = Number(feature.properties?.length ?? 0) || featureLength(feature)
    const current = byName.get(name)
    const majorTributary = Boolean(feature.properties?.major_tributary)
    if (!current) byName.set(name, { name, totalLength: length, majorTributary, segments: [{ feature, length }] })
    else { current.totalLength += length; current.majorTributary ||= majorTributary; current.segments.push({ feature, length }) }
  })
  return [...byName.values()]
}
const renderHydroLabels = () => {
  riverLabelGroup.clearLayers()
  lakeLabelGroup.clearLayers()
  const zoom = map.getZoom()
  const zoomBand = zoom < 6.65 ? 0 : zoom < 7.75 ? 1 : 2
  const labelBounds = map.getBounds().pad(-0.05)
  const candidateBounds = map.getBounds().pad(0.12)
  const featureIntersectsViewport = (feature) => {
    const bounds = cachedFeatureBounds(feature)
    return bounds.isValid() && bounds.intersects(candidateBounds)
  }
  const mapSize = L.point(map.getContainer().clientWidth, map.getContainer().clientHeight)
  const compactMap = mapSize.x < 520
  const occupied = [...occupiedCapitalLabelBoxes, ...occupiedCityLabelBoxes, ...occupiedGeoLabelBoxes, ...visibleWetlandExclusionBoxes(compactMap ? 4 : 7), ...visibleInterfaceExclusionBoxes()]
  const reserveLabelSpace = (center, name, fontSize, spacing, angle = 0, allowOccupiedOverlap = false) => {
    const box = screenLabelBox(center, name, fontSize, spacing, angle, 5, 4)
    if (box.left < 8 || box.top < 8 || box.right > mapSize.x - 8 || box.bottom > mapSize.y - 8) return false
    if (!allowOccupiedOverlap && occupied.some((other) => boxesOverlap(box, other))) return false
    occupied.push(box)
    return true
  }
  const riverStyleAtScale = (level, name, majorTributary = false) => {
    if (name === '黄河') return compactMap
      ? { size: 13.5, spacing: 0.4 }
      : { size: [16.5, 17, 17.5][zoomBand], spacing: [0.72, 0.68, 0.62][zoomBand] }
    if (level === 1) return { size: [13.5, 13.8, 14][zoomBand], spacing: [0.34, 0.32, 0.3][zoomBand] }
    if (level === 2) return { size: [12.4, 12.7, 13][zoomBand], spacing: [0.3, 0.3, 0.28][zoomBand] }
    if (level === 3) return { size: [10.8, 11.3, 11.8][zoomBand], spacing: [0.24, 0.25, 0.26][zoomBand] }
    return { size: [9.2, 9.8, 10.4][zoomBand], spacing: 0.2 }
  }
  const visibleRiverLevels = [1, 2, 3, 4]
  const usedRiverNames = new Set()

  const yellowRiverStyle = riverStyleAtScale(1, '黄河', true)
  const yellowRiverGuides = yellowRiverLabelGuides.filter((guide) => zoomBand > 0 || guide.overview)
  let previousYellowRiverPoints = []
  yellowRiverGuides.forEach((guide) => {
    const maximumGuideDistance = compactMap ? 180 : zoomBand === 0 ? 125 : 190
    const minimumSeparation = zoomBand === 0 ? 160 : 140
    const candidates = yellowRiverCandidatesNearGuide(guide.position)
      .filter((candidate) => candidate.distance <= maximumGuideDistance && labelBounds.contains(candidate.center))
    for (const candidate of candidates) {
      const point = map.latLngToContainerPoint(candidate.center)
      if (previousYellowRiverPoints.some((other) => other.distanceTo(point) < minimumSeparation)) continue
      if (!reserveLabelSpace(candidate.center, '黄河', yellowRiverStyle.size, yellowRiverStyle.spacing, candidate.angle)) continue
      L.marker(candidate.center, { pane: 'labelPane', icon: riverLabelIcon('黄河', 1, candidate.angle, yellowRiverStyle.size, yellowRiverStyle.spacing), interactive: false, keyboard: false }).addTo(riverLabelGroup)
      previousYellowRiverPoints.push(point)
      break
    }
  })
  usedRiverNames.add('黄河')

  visibleRiverLevels.forEach((riverLevel) => {
    const maxLabels = riverLevel === 1 ? (zoomBand === 0 ? 9 : 12) : riverLevel === 2 ? [10, 22, 30][zoomBand] : riverLevel === 3 ? [10, 18, 42][zoomBand] : [10, 16, 24][zoomBand]
    const riversAtScale = collectNamedRiverSegments(riverLabelFeatures.filter((feature) => feature.properties?.inside_basin !== false && riverFeatureLevel(feature) === riverLevel && featureIntersectsViewport(feature)))
      .filter((item) => !usedRiverNames.has(canonicalHydroName(item.name)))
      .sort((a, b) => (b.name === '黄河' ? 1 : 0) - (a.name === '黄河' ? 1 : 0) || Number(b.majorTributary) - Number(a.majorTributary) || b.totalLength - a.totalLength)

    let placedCount = 0
    riversAtScale.forEach(({ segments, name, majorTributary }) => {
      if (placedCount >= maxLabels) return
      const displayName = canonicalHydroName(name) || name
      const labelStyle = riverStyleAtScale(riverLevel, displayName, majorTributary)
      let placed = false
      // 北洛河由多个分段组成，只在整条主干中段附近放置；即使中段
      // 暂时不可用，也不再回退到会把名称推向源头的单分段算法。
      if (displayName === '北洛河') {
        const midpointCandidate = namedRiverMidpointCandidate(displayName, segments, labelBounds)
        if (midpointCandidate && reserveLabelSpace(midpointCandidate.center, displayName, labelStyle.size, labelStyle.spacing, midpointCandidate.angle, true)) {
          L.marker(midpointCandidate.center, { pane: 'labelPane', icon: riverLabelIcon(displayName, riverLevel, midpointCandidate.angle, labelStyle.size, labelStyle.spacing), interactive: false, keyboard: false }).addTo(riverLabelGroup)
          placed = true
        }
      }
      if (!placed && displayName !== '北洛河') {
        const candidates = [...segments].sort((a, b) => b.length - a.length).slice(0, 8)
        candidateLoop:
        for (const { feature } of candidates) {
          const placements = lineLabelCandidates(feature, labelBounds)
          for (const { center, angle } of placements) {
            if (reserveLabelSpace(center, displayName, labelStyle.size, labelStyle.spacing, angle)) {
              L.marker(center, { pane: 'labelPane', icon: riverLabelIcon(displayName, riverLevel, angle, labelStyle.size, labelStyle.spacing), interactive: false, keyboard: false }).addTo(riverLabelGroup)
              placed = true
              break candidateLoop
            }
          }
        }
      }
      if (placed) {
        usedRiverNames.add(canonicalHydroName(name))
        placedCount += 1
      }
    })
  })

  const lakeCount = zoomBand === 0 ? 12 : zoomBand === 1 ? 38 : 100
  const minimumLakeLabelArea = [0.006, 0.0015, 0.00025][zoomBand]
  const riverSurfaceNames = new Set(riverLabelFeatures.filter((feature) => feature.properties?.inside_basin !== false).map((feature) => canonicalHydroName(feature.properties?.name ?? feature.properties?.NAME)).filter(Boolean))
  lakeLabelFeatures
    .filter(({ feature, name, area, surfaceArea, bounds }) => bounds?.isValid() && bounds.intersects(candidateBounds) && lakeSurfaceAllowed({ feature, area: surfaceArea }) && looksLikeLakeName(name) && !riverSurfaceNames.has(canonicalHydroName(name)) && (majorLakeNames.has(canonicalHydroName(name)) || area >= minimumLakeLabelArea))
    .slice(0, lakeCount)
    .forEach(({ feature, name, rank }) => {
      const center = featureCenter(feature)
      const size = rank < 10 ? [13, 12.3, 11.7][zoomBand] : rank < 32 ? [12, 11.3, 10.7][zoomBand] : [10.5, 10, 9.5][zoomBand]
      if (center && labelBounds.contains(center) && reserveLabelSpace(center, name, size, 0.08)) L.marker(center, { pane: 'labelPane', icon: lakeLabelIcon(name, rank, size), interactive: false, keyboard: false }).addTo(lakeLabelGroup)
    })
}

fetch('/data/lakes-major.geojson').then((response) => response.json()).then((data) => {
  majorLakeNames = new Set(data.features.map((feature) => canonicalHydroName(feature.properties?.name)).filter(Boolean))
  renderAllLakeSurfaces()
})
const syncRiverLabelFeatures = () => {
  riverLabelFeatures = [...riverMajorFeatures, ...riverSecondaryFeatures, ...riverQuaternaryFeatures]
  renderGeoUnitLabels()
  renderHydroLabels()
  renderAllLakeSurfaces()
}
let majorRiverLayer = null
let secondaryRiverLayer = null
let quaternaryRiverLayer = null
const riverZoomBand = (zoom) => zoom < 6.65 ? 0 : zoom < 7.75 ? 1 : 2
const primaryRiverWidthAtZoom = (zoom) => [2.9, 3.2, 3.55][riverZoomBand(zoom)]
const featureTouchesComplexPlain = (feature) => {
  const coordinates = feature.geometry?.coordinates ?? []
  const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
  return lines.some((line) => line.some(([longitude, latitude]) => (
    (longitude >= 105.4 && longitude <= 107.5 && latitude >= 37.0 && latitude <= 39.8)
    || (longitude >= 106.7 && longitude <= 112.0 && latitude >= 39.1 && latitude <= 41.3)
  )))
}
const tributaryLineStyle = (feature, zoom) => {
  const level = riverFeatureLevel(feature)
  const band = riverZoomBand(zoom)
  if (feature.properties?.inside_basin === false) return { color: '#c7cfcc', weight: [0.44, 0.52, 0.62][band], opacity: [0.24, 0.28, 0.32][band], lineCap: 'round', lineJoin: 'round', interactive: false }
  const primaryChannel = feature.properties?.primary_channel !== false
  const complexPlain = featureTouchesComplexPlain(feature)
  if (level === 2) return { color: '#427d85', weight: [2.08, 2.34, 2.62][band], opacity: 0.89, lineCap: 'round', lineJoin: 'round', interactive: false }
  if (level === 3 && primaryChannel) return { color: '#5b8d90', weight: [1.4, 1.62, 1.86][band], opacity: 0.8, lineCap: 'round', lineJoin: 'round', interactive: false }
  if (level === 3) return { color: '#7ea3a2', weight: [0.9, 1.05, 1.2][band], opacity: complexPlain ? 0.56 : 0.6, lineCap: 'round', lineJoin: 'round', interactive: false }
  return { color: primaryChannel ? '#80a5a4' : '#91afac', weight: primaryChannel ? [0.76, 0.92, 1.08][band] : [0.66, 0.78, 0.9][band], opacity: primaryChannel ? 0.62 : (complexPlain ? 0.52 : 0.55), lineCap: 'round', lineJoin: 'round', interactive: false }
}
const updateRiverLineStyles = () => {
  const zoom = map.getZoom()
  if (majorRiverLayer) majorRiverLayer.setStyle((feature) => {
    const band = riverZoomBand(zoom)
    const mainStem = feature.properties?.main_stem === true
    const complexPlain = featureTouchesComplexPlain(feature)
    return {
      color: mainStem ? '#2f7079' : '#759b9b',
      weight: mainStem ? primaryRiverWidthAtZoom(zoom) : [0.88, 1.02, 1.18][band],
      opacity: mainStem ? 0.95 : (complexPlain ? [0.5, 0.54, 0.58][band] : [0.56, 0.6, 0.64][band]),
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }
  })
  if (secondaryRiverLayer) secondaryRiverLayer.setStyle((feature) => tributaryLineStyle(feature, zoom))
  if (quaternaryRiverLayer) quaternaryRiverLayer.setStyle((feature) => tributaryLineStyle(feature, zoom))
}
const welcomeRiverReady = fetch('/data/rivers-major.geojson').then((response) => response.json()).then((data) => {
  majorRiverLayer = L.geoJSON(data, {
    pane: 'mainRiverPane',
    smoothFactor: 1.05,
    style: () => ({ color: '#2f7079', weight: 2.9, opacity: 0.95, lineCap: 'round', lineJoin: 'round', interactive: false }),
  }).addTo(waterGroup)
  riverMajorFeatures = data.features.map((feature) => ({ ...feature, properties: { ...feature.properties, name: feature.properties?.name ?? feature.properties?.NAME ?? '', level: 1, display_level: 1 } }))
  syncRiverLabelFeatures()
  updateRiverLineStyles()
})
fetch('/data/rivers-2-3.geojson').then((response) => response.json()).then((data) => {
  secondaryRiverLayer = L.geoJSON(data, { pane: 'tributaryPane', smoothFactor: 1.18, style: (feature) => tributaryLineStyle(feature, map.getZoom()) }).addTo(waterGroup)
  riverSecondaryFeatures = data.features
  syncRiverLabelFeatures()
  updateRiverLineStyles()
})
fetch('/data/rivers-4.geojson').then((response) => response.json()).then((data) => {
  quaternaryRiverLayer = L.geoJSON(data, { pane: 'tributaryPane', smoothFactor: 1.32, style: (feature) => tributaryLineStyle(feature, map.getZoom()) }).addTo(waterGroup)
  riverQuaternaryFeatures = data.features
  syncRiverLabelFeatures()
  updateRiverLineStyles()
})
fetch('/data/lakes-named.geojson').then((response) => response.json()).then((data) => {
  const thresholdFeature = data.features.find((feature) => String(feature.properties?.name ?? '').trim() === '宿鸭湖水库')
  externalLakeAreaThreshold = thresholdFeature ? d3.geoArea(thresholdFeature) : null
  allLakeFeatures = data.features.map((feature) => ({ feature, name: String(feature.properties?.name ?? '').trim(), area: d3.geoArea(feature) }))
  lakeLabelFeatures = data.features.map((feature) => ({ feature, name: String(feature.properties?.name ?? '').trim(), surfaceArea: d3.geoArea(feature), ...(() => { const layer = L.geoJSON(feature); const bounds = layer.getBounds(); return { bounds, area: bounds.isValid() ? (bounds.getEast() - bounds.getWest()) * (bounds.getNorth() - bounds.getSouth()) : 0 } })() }))
    .filter((item) => validMapName(item.name))
    .sort((a, b) => b.area - a.area)
    .map((item, rank) => ({ ...item, rank }))
  renderHydroLabels()
  renderAllLakeSurfaces()
})
// Geographic and hydrographic labels share collision space, so they must be
// rebuilt in the same order after every pan or zoom.
let cartographicLabelFrame = 0
const scheduleCartographicLabels = () => {
  // Journey mode keeps the cartographic labels static while the lightweight
  // journey layers and compositor camera update. They re-render on exit.
  if (state.experienceJourneyActive) return
  if (cartographicLabelFrame) return
  cartographicLabelFrame = window.requestAnimationFrame(() => {
    cartographicLabelFrame = 0
    refreshWetlandButtonLayout()
    renderCapitalLabels()
    renderCityLabels()
    renderGeoUnitLabels()
    renderHydroLabels()
  })
}
map.on('zoomend', scheduleCartographicLabels)
map.on('zoomend', () => { if (!state.experienceJourneyActive) updateRiverLineStyles() })
map.on('zoomend', () => { if (!state.experienceJourneyActive) updateGeoUnitTextureStyles() })
map.on('resize', updateGeoUnitTextureStyles)
map.on('moveend', scheduleCartographicLabels)

const connectionGroup = L.layerGroup().addTo(map)
const haloGroup = L.layerGroup().addTo(map)
const wetlandLeaderGroup = L.layerGroup().addTo(map)
const markerGroup = L.layerGroup().addTo(map)
const amapAssistGroup = L.layerGroup().addTo(map)
const amapLiveGroup = L.layerGroup().addTo(map)
const migrationRouteGroup = L.layerGroup().addTo(map)
const migrationBirdGroup = L.layerGroup().addTo(map)
const habitatRouteGroup = L.layerGroup().addTo(map)
const habitatFocusGroup = L.layerGroup().addTo(map)
const journeyContextGroup = L.layerGroup()
const journeyReliefGroup = L.layerGroup()
const journeyProvinceGroup = L.layerGroup()
const journeyWetlandGroup = L.layerGroup()
const journeyDistributionGroup = L.layerGroup()
const journeySovereigntyGroup = L.layerGroup()
const journeyAnnotationGroup = L.layerGroup()
const journeyZoneLabelGroup = L.layerGroup()
const journeyRouteGroup = L.layerGroup()
const journeyBirdGroup = L.layerGroup()
// Leaflet normally clips SVG paths to the viewport plus a 10% margin. The
// tracking camera composites a fixed map surface, so render a generous buffer
// once and keep it available while that surface is translated and scaled.
const journeyRenderers = {
  context: L.svg({ pane: 'journeyContextPane', padding: .75 }),
  sovereignty: L.svg({ pane: 'journeySovereigntyPane', padding: .75 }),
  distribution: L.svg({ pane: 'journeyDistributionPane', padding: .75 }),
  route: L.svg({ pane: 'journeyRoutePane', padding: .75 }),
  reveal: L.svg({ pane: 'journeyZoneRevealPane', padding: .75 }),
}
const zoneDrawingColors = { breeding: '#d47761', stopover: '#c89a58', passage: '#4f9f98', wintering: '#607fa1' }
const zoneDrawingLabels = { breeding: '繁殖地', stopover: '停歇地', passage: '迁徙通道', wintering: '越冬地' }
const zoneDrawingDraft = { activeZone: 'breeding', activePolygon: 0, vertices: { breeding: [[]], stopover: [[]], passage: [[]], wintering: [[]] }, layers: new Map(), markers: [], drawing: true, hover: null, snapCandidate: null, previewLayer: null, snapMarker: null, snapTargetLayers: [], snapTargets: [] }
const zoneDrawingEnabled = zoneDrawingDev
const zoneDrawingGeoJSON = () => ({ type: 'FeatureCollection', features: Object.entries(zoneDrawingDraft.vertices).flatMap(([id, polygons]) => polygons.filter((points) => points.length >= 3).map((points, index) => ({ type: 'Feature', properties: { id, polygon_index: index, label: zoneDrawingLabels[id], color: zoneDrawingColors[id], source_basis: 'developer-drawn draft', geometry_status: 'developer_lasso_boundary_following', is_legal_boundary: false, is_individual_gps_track: false, boundary_followed: points.some((point) => point.snapTarget && point.snapTarget !== 'none') }, geometry: { type: 'Polygon', coordinates: [[...points.map(({ lat, lng }) => [lng, lat]), [points[0].lng, points[0].lat]]] } }))) })
const zoneDrawingBoundaryPath = (from, to) => {
  if (!from?.snapTargetId || from.snapTargetId !== to?.snapTargetId || !zoneDrawingDraft.snapTargets.length) return null
  const target = zoneDrawingDraft.snapTargets.find((item) => item.id === to.snapTargetId)
  if (!target) return null
  const coords = target.coordinates
  const project = (point) => {
    const segment = Math.max(0, Math.min(coords.length - 2, point.snapSegmentIndex ?? 0))
    const ratio = Math.max(0, Math.min(1, point.snapSegmentRatio ?? 0))
    const a = coords[segment]; const b = coords[segment + 1]
    return [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio]
  }
  const start = Math.max(0, Math.min(coords.length - 2, from.snapSegmentIndex ?? 0))
  const end = Math.max(0, Math.min(coords.length - 2, to.snapSegmentIndex ?? 0))
  const forward = [project(from)]
  if (start <= end) for (let i = start + 1; i <= end; i += 1) forward.push(coords[i])
  forward.push(project(to))
  const reverse = [project(from)]
  if (start >= end) for (let i = start; i >= end; i -= 1) reverse.push(coords[i])
  reverse.push(project(to))
  const chosen = start <= end ? forward : reverse
  return chosen.slice(1).map(([lng, lat]) => ({ lat, lng, snapTarget: target.label, snapTargetId: target.id, snapSegmentIndex: to.snapSegmentIndex, snapSegmentRatio: to.snapSegmentRatio, snapDistanceKm: to.distance }))
}
const updateZoneDrawingStatus = () => {
  const status = document.querySelector('#zone-draw-status')
  const points = zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone][zoneDrawingDraft.activePolygon] || []
  const snap = zoneDrawingDraft.snapCandidate
  const snapText = snap ? ` · 吸附：${snap.label} ${snap.distance.toFixed(1)} km` : ''
  if (status) status.textContent = `当前：${zoneDrawingLabels[zoneDrawingDraft.activeZone]} · 多边形 ${zoneDrawingDraft.activePolygon + 1} · ${points.length} 个控制点${zoneDrawingDraft.drawing ? ' · 绘制中' : ' · 已闭合'}${snapText}`
}
const renderZoneDrawingPreview = () => {
  zoneDrawingDraft.layers.forEach((layer) => layer.remove())
  zoneDrawingDraft.layers.clear()
  Object.entries(zoneDrawingDraft.vertices).forEach(([id, polygons]) => polygons.forEach((points, polygonIndex) => {
    if (points.length < 2) return
    const latLngs = points.map(({ lat, lng }) => [lat, lng])
    const layer = points.length >= 3 ? L.polygon(latLngs, { pane: 'journeyBirdPane', color: zoneDrawingColors[id], fillColor: zoneDrawingColors[id], fillOpacity: .16, weight: 2, dashArray: id === zoneDrawingDraft.activeZone && polygonIndex === zoneDrawingDraft.activePolygon ? null : '5 6', interactive: false }) : L.polyline(latLngs, { pane: 'journeyBirdPane', color: zoneDrawingColors[id], weight: 2, dashArray: '5 6', interactive: false })
    layer.addTo(map); zoneDrawingDraft.layers.set(`${id}-${polygonIndex}`, layer)
  }))
  zoneDrawingDraft.markers.forEach((marker) => marker.remove()); zoneDrawingDraft.markers = []
  const points = zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone][zoneDrawingDraft.activePolygon] || []
  points.forEach(({ lat, lng }, index) => { const marker = L.circleMarker([lat, lng], { pane: 'journeyBirdPane', radius: index === 0 ? 5 : 3, color: zoneDrawingColors[zoneDrawingDraft.activeZone], fillColor: '#fff8ed', fillOpacity: 1, weight: 1.5, interactive: false }).addTo(map); zoneDrawingDraft.markers.push(marker) })
  zoneDrawingDraft.previewLayer?.remove()
  zoneDrawingDraft.snapMarker?.remove()
  zoneDrawingDraft.previewLayer = null
  zoneDrawingDraft.snapMarker = null
  if (zoneDrawingDraft.drawing && zoneDrawingDraft.hover && points.length) {
    const previewTarget = zoneDrawingDraft.snapCandidate || { lat: zoneDrawingDraft.hover.lat, lng: zoneDrawingDraft.hover.lng }
    const followed = zoneDrawingBoundaryPath(points.at(-1), previewTarget)
    const preview = [...points.map(({ lat, lng }) => [lat, lng]), ...(followed || [[previewTarget.lat, previewTarget.lng]]) .map((point) => Array.isArray(point) ? [point[0], point[1]] : [point.lat, point.lng])]
    zoneDrawingDraft.previewLayer = L.polyline(preview, { pane: 'journeyBirdPane', color: zoneDrawingColors[zoneDrawingDraft.activeZone], weight: followed ? 2.2 : 1.5, dashArray: followed ? null : '4 5', opacity: followed ? .95 : .8, interactive: false }).addTo(map)
  }
  if (zoneDrawingDraft.snapCandidate) {
    zoneDrawingDraft.snapMarker = L.circleMarker([zoneDrawingDraft.snapCandidate.lat, zoneDrawingDraft.snapCandidate.lng], { pane: 'journeyBirdPane', radius: 7, color: '#314f4b', fillColor: '#f7c979', fillOpacity: .95, weight: 2, interactive: false }).addTo(map)
  }
  updateZoneDrawingStatus()
}
const persistZoneDrawingDraft = () => localStorage.setItem(zoneDrawingStorageKey, JSON.stringify(zoneDrawingGeoJSON()))
const finishZoneDrawing = () => { if ((zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone][zoneDrawingDraft.activePolygon] || []).length >= 3) { zoneDrawingDraft.drawing = false; persistZoneDrawingDraft(); renderZoneDrawingPreview() } }
const downloadZoneDrawingGeoJSON = () => { const blob = new Blob([JSON.stringify(zoneDrawingGeoJSON(), null, 2)], { type: 'application/geo+json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `${zoneDrawingSpecies === 'YR-C008' ? 'otis-tarda' : 'oriental-stork'}-distribution-zones-drawn.geojson`; link.click(); URL.revokeObjectURL(url); persistZoneDrawingDraft() }
const initZoneDrawingTool = () => {
  if (!zoneDrawingEnabled) return
  const panel = document.querySelector('#zone-draw-panel'); if (!panel) return
  try {
    const resetKey = `${zoneDrawingStorageKey}-reset-v1`
    if (!localStorage.getItem(resetKey)) {
      const previous = localStorage.getItem(zoneDrawingStorageKey)
      if (previous) localStorage.setItem(`${zoneDrawingStorageKey}-backup-${Date.now()}`, previous)
      localStorage.removeItem(zoneDrawingStorageKey)
      localStorage.setItem(resetKey, '1')
    }
    const saved = null
    saved?.features?.forEach((feature) => { const oldId = feature.properties?.id; const id = oldId === 'nonBreeding' ? 'wintering' : oldId; const ring = feature.geometry?.coordinates?.[0] || []; if (zoneDrawingDraft.vertices[id] && ring.length >= 4) zoneDrawingDraft.vertices[id].push(ring.slice(0, -1).map(([lng, lat]) => ({ lng, lat }))) })
    Object.keys(zoneDrawingDraft.vertices).forEach((id) => { if (zoneDrawingDraft.vertices[id].length > 1 && zoneDrawingDraft.vertices[id][0].length === 0) zoneDrawingDraft.vertices[id].shift() })
  } catch { /* Ignore malformed temporary drafts. */ }
  document.querySelector('#zone-draw-species')?.addEventListener('change', (event) => { const url = new URL(window.location.href); url.searchParams.set('species', event.target.value); window.location.assign(`${url.pathname}${url.search}${url.hash}`) })
  document.querySelectorAll('[data-draw-zone]').forEach((button) => button.addEventListener('click', () => { zoneDrawingDraft.activeZone = button.dataset.drawZone; zoneDrawingDraft.activePolygon = Math.max(0, zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone].length - 1); zoneDrawingDraft.drawing = true; document.querySelectorAll('[data-draw-zone]').forEach((item) => item.classList.toggle('is-active', item === button)); renderZoneDrawingPreview() }))
  document.querySelector('#zone-draw-new')?.addEventListener('click', () => { finishZoneDrawing(); zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone].push([]); zoneDrawingDraft.activePolygon = zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone].length - 1; zoneDrawingDraft.drawing = true; renderZoneDrawingPreview(); persistZoneDrawingDraft() })
  document.querySelector('#zone-draw-undo')?.addEventListener('click', () => { zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone][zoneDrawingDraft.activePolygon].pop(); renderZoneDrawingPreview(); persistZoneDrawingDraft() })
  document.querySelector('#zone-draw-finish')?.addEventListener('click', finishZoneDrawing)
  document.querySelector('#zone-draw-clear')?.addEventListener('click', () => { zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone] = [[]]; zoneDrawingDraft.activePolygon = 0; zoneDrawingDraft.drawing = true; renderZoneDrawingPreview(); persistZoneDrawingDraft() })
  document.querySelector('#zone-draw-export')?.addEventListener('click', downloadZoneDrawingGeoJSON)
  document.querySelector('#zone-draw-exit')?.addEventListener('click', leaveDeveloperMode)
  const snapTargets = []
  const addSnapGeometry = (geometry, label, idPrefix = label) => {
    const walk = (coords, path = '0') => { if (!Array.isArray(coords) || !coords.length) return; if (Array.isArray(coords[0]) && coords[0].length >= 2 && typeof coords[0][0] === 'number') snapTargets.push({ coordinates: coords, label, id: `${idPrefix}-${path}` }); else coords.forEach((child, index) => walk(child, `${path}-${index}`)) }
    if (geometry?.coordinates) walk(geometry.coordinates)
  }
  const loadSnapTargets = async () => {
    try {
      const response = await fetch('/data/east-asia-context-merged.geojson')
      if (response.ok) { const data = await response.json(); data.features.filter((feature) => ['countries', 'coastline'].includes(feature.properties?.layer)).forEach((feature, index) => addSnapGeometry(feature.geometry, feature.properties?.layer === 'countries' ? '国家边界' : '海岸线', `${feature.properties?.layer || 'boundary'}-${index}`)) }
    } catch { /* Drawing still works without reference boundaries. */ }
  }
  const nearestOnSegment = (a, b, p) => { const ax = a.x; const ay = a.y; const dx = b.x - ax; const dy = b.y - ay; const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1))); return { x: ax + t * dx, y: ay + t * dy, t } }
  const findSnap = (latlng) => {
    const point = map.latLngToLayerPoint(latlng); let best = null
    const drawnTargets = Object.entries(zoneDrawingDraft.vertices).flatMap(([id, polygons]) => polygons.filter((points) => points.length >= 2).map((points, polygonIndex) => ({ coordinates: points.map(({ lng, lat }) => [lng, lat]), label: `${zoneDrawingLabels[id]}边线`, id: `drawn-${id}-${polygonIndex}` })))
    zoneDrawingDraft.snapTargets = [...snapTargets, ...drawnTargets]
    ;[...snapTargets, ...drawnTargets].forEach((target, targetIndex) => { const coords = target.coordinates; for (let i = 1; i < coords.length; i += 1) { const a = map.latLngToLayerPoint([coords[i - 1][1], coords[i - 1][0]]); const b = map.latLngToLayerPoint([coords[i][1], coords[i][0]]); const hit = nearestOnSegment(a, b, point); const distancePx = Math.hypot(hit.x - point.x, hit.y - point.y); if (!best || distancePx < best.distancePx) { const snapped = map.layerPointToLatLng([hit.x, hit.y]); best = { lat: snapped.lat, lng: snapped.lng, distancePx, distance: map.distance(latlng, snapped) / 1000, label: target.label, snapTargetId: target.id || `drawn-${targetIndex}`, snapSegmentIndex: i - 1, snapSegmentRatio: hit.t } } } })
    return best && best.distancePx <= 18 && best.distance <= 45 ? best : null
  }
  map.doubleClickZoom.disable()
  map.on('mousemove', (event) => { if (!zoneDrawingDraft.drawing) return; zoneDrawingDraft.hover = event.latlng; zoneDrawingDraft.snapCandidate = findSnap(event.latlng); renderZoneDrawingPreview() })
  map.on('click', (event) => { if (!zoneDrawingDraft.drawing) return; const points = zoneDrawingDraft.vertices[zoneDrawingDraft.activeZone][zoneDrawingDraft.activePolygon]; const candidate = findSnap(event.latlng); const next = candidate || { lat: Number(event.latlng.lat.toFixed(6)), lng: Number(event.latlng.lng.toFixed(6)) }; if (points.length >= 3 && map.distance([points[0].lat, points[0].lng], [next.lat, next.lng]) < 18000) { finishZoneDrawing(); return } const previous = points.at(-1); const followed = zoneDrawingBoundaryPath(previous, candidate); if (followed?.length) points.push(...followed); else points.push({ lat: Number(next.lat.toFixed(6)), lng: Number(next.lng.toFixed(6)), snapTarget: candidate?.label || 'none', snapTargetId: candidate?.snapTargetId || null, snapSegmentIndex: candidate?.snapSegmentIndex ?? null, snapSegmentRatio: candidate?.snapSegmentRatio ?? null, snapDistanceKm: candidate?.distance || null }); zoneDrawingDraft.snapCandidate = candidate; renderZoneDrawingPreview(); persistZoneDrawingDraft() })
  map.on('dblclick', (event) => { if (!zoneDrawingDraft.drawing) return; L.DomEvent.stop(event); finishZoneDrawing() })
  zoneDrawingDraft.snapTargets = snapTargets
  loadSnapTargets()
  window.__mapApp = window.__mapApp || {}
  window.__mapApp.zoneDrawing = { draft: zoneDrawingDraft, exportGeoJSON: downloadZoneDrawingGeoJSON, getGeoJSON: zoneDrawingGeoJSON }
}
const markers = new Map()
const wetlandButtonPlacements = new Map()
const wetlandMarkerVisuals = new Map()
// Keep the latest migration/bird relationship available to map-driven
// layout refreshes (pan, zoom, legend changes) so priority remains stable.
let wetlandLayoutRelated = null
let amapHydroFeatures = []
const wetlandAnchors = new Map()
const wetlandAnchorFor = (wetland) => wetlandAnchors.get(wetland?.id) ?? {
  wetlandId: wetland?.id,
  anchorType: 'representative',
  confidence: 'low',
  coordinates: [wetland?.longitude, wetland?.latitude],
  originalCoordinates: [wetland?.longitude, wetland?.latitude],
  surfacePaths: [],
  displayScale: 1,
}
const wetlandCoordinates = (wetland) => wetlandAnchorFor(wetland).coordinates
const wetlandLatLng = (wetland) => {
  const [longitude, latitude] = wetlandCoordinates(wetland)
  return [latitude, longitude]
}
const wetlandAnchorClass = (wetland) => {
  const anchor = wetlandAnchorFor(wetland)
  if (anchor.anchorType === 'representative') return 'representative'
  if (anchor.anchorType === 'river-or-wetland-poi') return 'water-point'
  return 'surface-backed'
}
const wetlandDisplayScale = (wetland) => {
  const scale = Number(wetlandAnchorFor(wetland).displayScale)
  return Number.isFinite(scale) ? Math.max(0.9, Math.min(1.5, scale)) : 1
}

const habitatMetricLabels = {
  water: '水湿地可用性',
  pressure: '人类干扰压力',
  corridor: '迁徙链连续性',
}
const habitatMetricColors = {
  water: '#4b8b8b',
  pressure: '#c27659',
  corridor: '#a38a51',
}
const getExperienceBird = () => primaryBirdById.get(state.experienceBirdId) || birdsById.get(state.experienceBirdId) || habitatCheckBirds[0]
const getExperienceConfig = () => habitatCheckByBird[state.experienceBirdId] || null
const getExperienceWetlands = () => {
  const config = getExperienceConfig()
  const ids = config?.siteIds || []
  return ids.map((id) => wetlands.find((wetland) => wetland.id === id)).filter(Boolean)
}
const getExperienceStage = () => storkExperienceStages.find((stage) => stage.id === state.experienceStage) || storkExperienceStages[0]
const experienceStageIndex = () => Math.max(0, storkExperienceStages.findIndex((stage) => stage.id === getExperienceStage()?.id))
const distributionZones = storkExperienceData.distributionZones ?? []
const distributionZoneById = new Map(distributionZones.map((zone) => [zone.id, zone]))
const distributionZoneForStage = {
  breeding: 'breeding',
  postbreeding: 'breeding',
  southbound: 'passage',
  'yellow-river': 'passage',
  wintering: 'wintering',
  northbound: 'passage',
}
const zoneHatchId = (id) => (id === 'nonBreeding' ? 'wintering' : id)
const distributionZoneMarkup = (stage, extraClass = '') => ['passage', 'breeding', 'stopover', 'wintering'].map((id) => distributionZoneById.get(id)).filter(Boolean).map((zone) => {
  const active = distributionZoneForStage[stage?.id] === zone.id ? ' is-current' : ''
  return `<path class="east-asia-zone zone-${zone.id}${active} ${extraClass}" data-zone-id="${zone.id}" fill="url(#zone-hatch-${zoneHatchId(zone.id)})" d="${zone.path}" />`
}).join('')
let eastAsiaContextData = null
let eastAsiaOverviewData = null
let eastAsiaProvinceData = null
let chinaNationalLandBoundaryData = null
let storkDistributionData = null
let storkMigrationRouteData = null
let eastAsiaContextLoading = false
let eastAsiaContextLoadingBirdId = null
let eastAsiaContextRequestId = 0
let eastAsiaStaticDataPromise = null
let eastAsiaVectorContextPromise = null
let eastAsiaProvincePromise = null
let chinaNationalLandBoundaryPromise = null
let journeyBaseSvgPromise = null
let journeyBaseSvgTemplate = null
const journeyZoneDataByBirdId = new Map()
const journeyZoneDataPromises = new Map()
const fetchJourneyJson = async (url, label) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${label} HTTP ${response.status}`)
  return response.json()
}
const preloadEastAsiaStaticData = () => {
  if (eastAsiaOverviewData) return Promise.resolve(eastAsiaOverviewData)
  if (eastAsiaStaticDataPromise) return eastAsiaStaticDataPromise
  eastAsiaStaticDataPromise = fetchJourneyJson('/data/east-asia-overview.geojson', 'East Asia overview').then((overviewData) => {
    eastAsiaOverviewData = overviewData
    return overviewData
  }).catch((error) => {
    eastAsiaStaticDataPromise = null
    throw error
  })
  return eastAsiaStaticDataPromise
}
const loadEastAsiaVectorContextData = () => {
  if (eastAsiaContextData) return Promise.resolve(eastAsiaContextData)
  if (eastAsiaVectorContextPromise) return eastAsiaVectorContextPromise
  eastAsiaVectorContextPromise = fetchJourneyJson('/data/east-asia-context-merged.geojson', 'East Asia vector fallback').then((data) => {
    eastAsiaContextData = data
    return data
  }).catch((error) => {
    eastAsiaVectorContextPromise = null
    throw error
  })
  return eastAsiaVectorContextPromise
}
const preloadEastAsiaProvinceData = () => {
  if (eastAsiaProvinceData) return Promise.resolve(eastAsiaProvinceData)
  if (eastAsiaProvincePromise) return eastAsiaProvincePromise
  eastAsiaProvincePromise = fetchJourneyJson('/data/east-asia-provinces.geojson', 'East Asia province boundaries').then((data) => {
    eastAsiaProvinceData = data
    return data
  }).catch((error) => {
    eastAsiaProvincePromise = null
    throw error
  })
  return eastAsiaProvincePromise
}
const preloadChinaNationalLandBoundaryData = () => {
  if (chinaNationalLandBoundaryData) return Promise.resolve(chinaNationalLandBoundaryData)
  if (chinaNationalLandBoundaryPromise) return chinaNationalLandBoundaryPromise
  chinaNationalLandBoundaryPromise = fetchJourneyJson('/data/china-national-land-boundary.geojson', 'China national land boundary').then((data) => {
    chinaNationalLandBoundaryData = data
    return data
  }).catch((error) => {
    chinaNationalLandBoundaryPromise = null
    throw error
  })
  return chinaNationalLandBoundaryPromise
}
const preloadJourneyBaseSvg = () => {
  if (journeyBaseSvgTemplate) return Promise.resolve(journeyBaseSvgTemplate)
  if (journeyBaseSvgPromise) return journeyBaseSvgPromise
  journeyBaseSvgPromise = fetch('/data/east-asia-migration-base.svg').then((response) => {
    if (!response.ok) throw new Error(`Migration base SVG HTTP ${response.status}`)
    return response.text()
  }).then((source) => {
    const documentNode = new DOMParser().parseFromString(source, 'image/svg+xml')
    const svg = documentNode.documentElement
    if (svg.nodeName.toLowerCase() !== 'svg' || documentNode.querySelector('parsererror')) throw new Error('Migration base SVG parse failed')
    journeyBaseSvgTemplate = svg
    return svg
  }).catch((error) => {
    journeyBaseSvgPromise = null
    throw error
  })
  return journeyBaseSvgPromise
}
const loadJourneyZoneData = (birdId) => {
  if (journeyZoneDataByBirdId.has(birdId)) return Promise.resolve(journeyZoneDataByBirdId.get(birdId))
  if (journeyZoneDataPromises.has(birdId)) return journeyZoneDataPromises.get(birdId)
  const url = birdId === 'YR-C008' ? '/data/otis-tarda-migration-zones.geojson' : '/data/oriental-stork-distribution-zones.geojson'
  const promise = fetchJourneyJson(url, 'Migration zones').then((data) => {
    journeyZoneDataByBirdId.set(birdId, data)
    journeyZoneDataPromises.delete(birdId)
    return data
  }).catch((error) => {
    journeyZoneDataPromises.delete(birdId)
    throw error
  })
  journeyZoneDataPromises.set(birdId, promise)
  return promise
}
const preloadJourneyResources = () => {
  preloadEastAsiaStaticData().catch(() => {})
  preloadEastAsiaProvinceData().catch(() => {})
  preloadChinaNationalLandBoundaryData().catch(() => {})
  preloadJourneyBaseSvg().catch(() => {})
  loadJourneyZoneData(state.experienceBirdId).catch(() => {})
  // The relief is mounted as an image overlay when the journey surface is
  // built. Keeping it out of this eager list avoids a duplicate request for
  // the same raster (the base fallback still benefits from early warming).
  ;['/data/east-asia-migration-base.png', ORIENTAL_STORK_FLIGHT_GIF, GREAT_BUSTARD_FLIGHT_GIF].forEach((src) => {
    const image = new Image()
    image.decoding = 'async'
    image.src = src
  })
}
const haversineKm = (a, b) => {
  const rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad
  const dLon = (b[0] - a[0]) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
const journeyProfile = (birdId = state.experienceBirdId) => migrationJourneyProfiles.get(birdId) || null
const journeyTermData = (termIndex = state.termIndex, birdId = state.experienceBirdId) => journeyProfile(birdId)?.terms?.[termIndex] || null
const buildJourneyRouteData = (profile) => {
  if (!profile?.terms?.length) return null
  const coordinates = profile.terms.map((term) => term.coordinates)
  const cumulative = [0]
  for (let index = 1; index < coordinates.length; index += 1) cumulative.push(cumulative[index - 1] + haversineKm(coordinates[index - 1], coordinates[index]))
  const total = cumulative.at(-1) || 1
  const vertices = profile.terms.map((term, index) => ({
    seq: index + 1,
    termIndex: index,
    term: term.term,
    lon: term.coordinates[0],
    lat: term.coordinates[1],
    label: `${term.location}(${term.term} · ${term.phaseLabel})`,
    distance_km: Number(cumulative[index].toFixed(1)),
    route_progress: cumulative[index] / total,
    phase: term.phase,
    phaseLabel: term.phaseLabel,
    direction: term.direction,
  }))
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {
        route_id: 'ANNUAL',
        name: profile.routeName,
        desc: profile.routeSummary,
        role: 'primary',
        geometry_status: 'representative_24_term_narrative_not_gps_track',
        total_distance_km: Number(total.toFixed(1)),
        display_coordinates: coordinates,
        cumulative_km: cumulative,
        vertices,
      },
      geometry: { type: 'LineString', coordinates },
    }],
  }
}
const loadEastAsiaContext = async () => {
  const requestedBirdId = state.experienceBirdId
  if (eastAsiaOverviewData && eastAsiaProvinceData && chinaNationalLandBoundaryData && storkDistributionData && storkMigrationRouteData && eastAsiaContextLoadingBirdId === requestedBirdId) return
  if (eastAsiaContextLoading && eastAsiaContextLoadingBirdId === requestedBirdId) return
  const requestId = ++eastAsiaContextRequestId
  eastAsiaContextLoading = true
  eastAsiaContextLoadingBirdId = requestedBirdId
  try {
    const [, , , zonesData] = await Promise.all([
      preloadEastAsiaStaticData(),
      preloadEastAsiaProvinceData(),
      preloadChinaNationalLandBoundaryData(),
      loadJourneyZoneData(requestedBirdId),
      preloadJourneyBaseSvg().catch(() => null),
    ])
    if (requestId !== eastAsiaContextRequestId || state.experienceBirdId !== requestedBirdId) return
    storkDistributionData = zonesData
    storkMigrationRouteData = buildJourneyRouteData(journeyProfile(requestedBirdId))
    const route = storkMigrationRouteData?.features?.[0]
    const coordinates = route?.properties?.display_coordinates || route?.geometry?.coordinates || []
    journeyZoneEvents = buildMigrationZoneEvents(storkDistributionData?.features || [], {
      coordinates: storkBehaviorEnabled() ? storkJourneyScore.coordinates : coordinates,
      cumulativeDistances: storkBehaviorEnabled() ? storkJourneyScore.cumulative : route?.properties?.cumulative_km || [],
      termFrames: coordinates.map((_, index) => frameForTerm(index)),
    })
    if (storkBehaviorEnabled()) journeyZoneEvents = journeyZoneEvents.map((event) => ({ ...event, triggerFrame: storkJourneyScore.frameAtDistance(event.routeProgress * storkJourneyScore.total) }))
    updateJourneyZoneLabelAnchors(storkDistributionData?.features || [], coordinates[0])
    resetJourneyZoneState(0)
    if (state.experienceJourneyActive) startJourneyIntro()
    renderExperiencePanel()
  } catch (error) {
    console.warn('East Asia context unavailable; using the cartographic fallback.', error)
  } finally {
    if (requestId === eastAsiaContextRequestId) eastAsiaContextLoading = false
  }
}
const journeyContextBounds = L.latLngBounds([[0, 50], [72, 170]])
const eastAsiaBounds = L.latLngBounds([[2.5, 65], [60, 155]])
const journeyMinZoom = () => {
  const size = map.getSize()
  const bounds = eastAsiaBounds.pad(.035)
  const southWest = bounds.getSouthWest()
  const northEast = bounds.getNorthEast()
  const mercatorY = (latitude) => {
    const radians = latitude * Math.PI / 180
    return (1 - Math.log(Math.tan(radians) + (1 / Math.cos(radians))) / Math.PI) / 2
  }
  const longitudeSpan = Math.abs(northEast.lng - southWest.lng) / 360
  const latitudeSpan = Math.abs(mercatorY(northEast.lat) - mercatorY(southWest.lat))
  const zoomForWidth = Math.log2(Math.max(1, size.x - 104) / Math.max(1, 256 * longitudeSpan))
  const zoomForHeight = Math.log2(Math.max(1, size.y - 104) / Math.max(1, 256 * latitudeSpan))
  return Math.max(3.05, Math.min(zoomForWidth, zoomForHeight))
}
map.on('resize', () => {
  if (!state.experienceJourneyActive) return
  const minimum = journeyMinZoom()
  map.setMinZoom(minimum)
  if (map.getZoom() < minimum) map.setZoom(minimum, { animate: false })
  if (state.experienceFollowMode === 'follow' && journeyCameraBaseView) {
    captureJourneyCameraBaseView()
    applyJourneySurfaceCamera(journeySample())
  }
})
const fitJourneyOverview = () => {
  if (!state.experienceJourneyActive) return
  map.fitBounds(eastAsiaBounds.pad(.035), { animate: false, padding: [52, 52] })
}
let preJourneyView = null
let journeyBirdMarker = null
let journeyTraveledLayer = null
let journeyTraveledGlowLayer = null
let journeyCurrentLabel = null
let journeyStaticRouteId = null
let journeyStaticReady = false
let journeyRouteLayers = new Map()
let journeyNodeLayers = []
let journeyZoneEvents = MIGRATION_ZONE_EVENTS
let journeyZoneLayers = new Map()
let journeyZoneLabelLayers = new Map()
let journeyZoneRevealLayers = new Map()
const journeyZoneRevealGroup = L.layerGroup()
let journeyZonePulseMarker = null
let journeyZoneAnimationToken = 0
let journeyZoneLastEvaluatedFrame = -1
let journeyCameraRafId = 0
let journeyCameraPendingSample = null
let journeyCameraLastAt = 0
let journeyCameraBaseView = null
let journeySurfacePreparing = false
let journeySurfacePrimeToken = 0
let journeyInteractionSnapshot = null
let journeyTimelineRafId = 0
let journeyTimelineLastAt = 0
// Keep the playback cursor fractional. The UI frame is intentionally rounded,
// but using that rounded value as the next clock origin makes slow playback
// stall on browsers whose animation cadence is irregular.
let journeyTimelineFrame = 0
const JOURNEY_PLAYBACK_RATE = .64
let journeyAudio = null
let journeyAudioBirdId = null
let journeyAudioCueIndex = -1
let journeyAudioLastPlayedAt = 0
let journeyAudioStopTimerId = 0
let journeyAudioFadeRafId = 0
const JOURNEY_AUDIO_VOLUME = .24
const JOURNEY_AUDIO_CLIP_MS = 2100
// These deliberately irregular points create an ambient rhythm rather than a
// metronome. They are tied to the shared annual duration, so dragging never
// fires a burst and automatic playback remains reproducible.
const JOURNEY_AUDIO_CUE_FRAMES = [42, 84, 182, 286, 397, 512, 636]
// Curated high-signal excerpts from the same local recordings used by the bird
// catalogue. Rotating excerpts sounds more natural than restarting one clip.
const JOURNEY_AUDIO_CUE_OFFSETS = {
  'YR-C009': [.5, 5.75, 8.5, 11.7],
}
const journeyMutedPaneNames = ['paperPane','terrainContextPane','terrainMaskPane','gridPane','terrainPane','surfacePane','riparianPane','geoUnitSurfacePane','geoUnitTexturePane','wetlandRasterPane','geoUnitBoundaryPane','basinPane','lakeAllPane','tributaryPane','waterPane','classifiedLakePane','habitatSurfacePane','mainRiverPane','geoUnitPane','labelPane','amapPane','connectionPane','migrationRoutePane','habitatRoutePane','habitatPane','migrationBirdPane','markerPane','shadowPane']
const journeyPaneOpacity = new Map()
const setJourneyPaneVisibility = (visible) => journeyMutedPaneNames.forEach((name) => {
  const pane = map.getPane(name)
  if (!pane) return
  if (!visible) { journeyPaneOpacity.set(name, pane.style.opacity); pane.style.opacity = '0' }
  else pane.style.opacity = journeyPaneOpacity.get(name) || ''
})
const journeyRoute = () => storkMigrationRouteData?.features?.find((feature) => feature.properties?.route_id === state.experienceRouteId) || storkMigrationRouteData?.features?.[0] || null
const journeyCaveatText = (profile = journeyProfile()) => String(profile?.routeCaveat || '').replace(/^24个位置/, '这些位置') + (storkBehaviorEnabled() ? ' 驻留锚点、动作与播放时长为地图叙事表达，不代表真实活动范围、飞行速度或停留时长。' : '')
const journeyProgressForTerm = (termIndex = state.termIndex) => {
  const vertices = journeyRoute()?.properties?.vertices || []
  return vertices[termIndex]?.route_progress ?? (termIndex / Math.max(1, terms.length - 1))
}
const journeyProgressForFrame = (frame = state.migrationFrame) => {
  if (!desktopMigrationTimelineEnabled()) return journeyProgressForTerm(termForFrame(frame))
  const vertices = journeyRoute()?.properties?.vertices || []
  if (!vertices.length) return 0
  const safeFrame = Math.max(0, Math.min(MIGRATION_DURATION_IN_FRAMES - 1, Number(frame) || 0))
  let endIndex = vertices.findIndex((_, index) => frameForTerm(index) >= safeFrame)
  if (endIndex <= 0) return vertices[0]?.route_progress || 0
  if (endIndex < 0) return vertices.at(-1)?.route_progress || 1
  const startIndex = endIndex - 1
  const startFrame = frameForTerm(startIndex)
  const endFrame = frameForTerm(endIndex)
  const ratio = (safeFrame - startFrame) / Math.max(1, endFrame - startFrame)
  const startProgress = vertices[startIndex]?.route_progress || 0
  const endProgress = vertices[endIndex]?.route_progress ?? startProgress
  return startProgress + (endProgress - startProgress) * Math.max(0, Math.min(1, ratio))
}
const journeyPhase = (progress = journeyProgressForTerm()) => {
  const normalized = Math.max(0, Math.min(1, progress))
  const vertices = journeyRoute()?.properties?.vertices || []
  const nearest = vertices.reduce((best, vertex) => !best || Math.abs(vertex.route_progress - normalized) < Math.abs(best.route_progress - normalized) ? vertex : best, null)
  const record = journeyTermData(nearest?.termIndex ?? state.termIndex)
  return { id: record?.phase || 'unknown', label: record?.phaseLabel || '年度迁徙', ratio: normalized, direction: record?.direction || '停留', termIndex: nearest?.termIndex ?? state.termIndex }
}
const journeySample = (route = journeyRoute(), progress = null, frameHint = null) => {
  if (storkBehaviorEnabled() && route) {
    let frame = Number.isFinite(frameHint) ? frameHint : state.migrationFrame
    if (!Number.isFinite(frameHint) && Number.isFinite(progress)) {
      const vertices = route.properties?.vertices || []
      const endIndex = vertices.findIndex((vertex) => vertex.route_progress >= progress)
      const end = endIndex < 0 ? vertices.length - 1 : endIndex
      const start = Math.max(0, end - 1)
      const span = (vertices[end]?.route_progress || 0) - (vertices[start]?.route_progress || 0)
      const ratio = span > 0 ? Math.max(0, Math.min(1, (progress - vertices[start].route_progress) / span)) : 0
      frame = frameForTerm(start) + (frameForTerm(end) - frameForTerm(start)) * ratio
    }
    return { ...storkJourneyScore.sample(frame), route }
  }
  const coordinates = route?.properties?.display_coordinates || route?.geometry?.coordinates || []
  const cumulative = route?.properties?.cumulative_km || coordinates.map((_, index) => index)
  if (!coordinates.length) return null
  const effectiveProgress = Number.isFinite(progress)
    ? Math.max(0, Math.min(1, progress))
    : (desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' ? journeyProgressForFrame() : journeyProgressForTerm())
  const phase = journeyPhase(effectiveProgress)
  const total = cumulative.at(-1) || 1
  const target = Math.max(0, Math.min(total, effectiveProgress * total))
  let index = cumulative.findIndex((distance, cursor) => cursor > 0 && distance >= target && distance > (cumulative[cursor - 1] || 0))
  if (index < 0) index = coordinates.length - 1
  const previousIndex = Math.max(0, index - 1)
  const startDistance = cumulative[previousIndex] || 0
  const span = Math.max(.0001, (cumulative[index] || startDistance) - startDistance)
  const fraction = index === 0 ? 0 : Math.max(0, Math.min(1, (target - startDistance) / span))
  const a = coordinates[previousIndex] || coordinates[0]
  const b = coordinates[index] || a
  const segmentDistance = Math.max(0, (cumulative[index] || startDistance) - startDistance)
  const hintedFrame = Number.isFinite(frameHint)
    ? Math.max(0, Math.min(MIGRATION_DURATION_IN_FRAMES - 1, frameHint))
    : progress === null && desktopMigrationTimelineEnabled() && state.migrationMode === 'individual'
      ? Math.max(0, Math.min(MIGRATION_DURATION_IN_FRAMES - 1, Number(state.migrationFrame) || 0))
      : null
  const duplicateSegmentIndex = hintedFrame === null
    ? -1
    : cumulative.findIndex((distance, cursor) => cursor < cumulative.length - 1 && distance === cumulative[cursor + 1] && hintedFrame >= frameForTerm(cursor) && hintedFrame <= frameForTerm(cursor + 1))
  const duplicateSegmentRatio = duplicateSegmentIndex >= 0
    ? (hintedFrame - frameForTerm(duplicateSegmentIndex)) / Math.max(1, frameForTerm(duplicateSegmentIndex + 1) - frameForTerm(duplicateSegmentIndex))
    : 0
  // The representative route contains short local loops at Poyang Lake and
  // Honghe. A small Catmull-Rom pass softens those direction changes while
  // leaving the canonical coordinates and long-distance legs untouched.
  const smoothLocalSegment = segmentDistance < 90 && index > 0 && index < coordinates.length - 1
  const p0 = coordinates[Math.max(0, previousIndex - 1)] || a
  const p3 = coordinates[Math.min(coordinates.length - 1, index + 1)] || b
  const localT = smoothJourneyStep(fraction)
  const smoothCoordinate = smoothLocalSegment
    ? [
        .5 * (2 * a[0] + (-p0[0] + b[0]) * localT + (2 * p0[0] - 5 * a[0] + 4 * b[0] - p3[0]) * localT ** 2 + (-p0[0] + 3 * a[0] - 3 * b[0] + p3[0]) * localT ** 3),
        .5 * (2 * a[1] + (-p0[1] + b[1]) * localT + (2 * p0[1] - 5 * a[1] + 4 * b[1] - p3[1]) * localT ** 2 + (-p0[1] + 3 * a[1] - 3 * b[1] + p3[1]) * localT ** 3),
      ]
    : [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction]
  const coordinate = duplicateSegmentIndex >= 0 ? [...coordinates[duplicateSegmentIndex]] : smoothCoordinate
  const bearingA = coordinates[Math.max(0, previousIndex - 1)] || a
  let nextIndex = Math.min(coordinates.length - 1, index + 1)
  while (nextIndex < coordinates.length - 1 && haversineKm(coordinates[index], coordinates[nextIndex]) === 0) nextIndex += 1
  const bearingB = coordinates[nextIndex] || b
  const bearing = Math.atan2(bearingB[1] - bearingA[1], bearingB[0] - bearingA[0]) * 180 / Math.PI
  // A duplicate node represents a real stop, not a teleport. Give the marker
  // one restrained lateral breath so the map does not look frozen while the
  // annual clock advances through the stay.
  const drift = duplicateSegmentIndex >= 0
    ? Math.sin(Math.max(0, Math.min(1, duplicateSegmentRatio)) * Math.PI) * .0024
    : segmentDistance < 25 ? Math.sin(fraction * Math.PI) * .001 : 0
  const driftBearing = Number.isFinite(bearing) ? bearing + 90 : 90
  const driftCoordinate = [coordinate[0] + Math.cos(driftBearing * Math.PI / 180) * drift, coordinate[1] + Math.sin(driftBearing * Math.PI / 180) * drift]
  return { route, coordinates, cumulative, total, target, index, coordinate: driftCoordinate, bearing: Number.isFinite(bearing) ? bearing : 0, phase, routeProgress: effectiveProgress, segmentProgress: fraction }
}
const journeyStage = () => {
  const record = journeyTermData()
  if (!record) return getExperienceStage()
  return { id: record.phase, title: record.location, season: record.phaseLabel, region: record.location, voice: record.voice, task: record.task, threat: record.risk, evidence: `${record.basis}。${journeyCaveatText()}`, threatLevel: '代表性', mapPoint: [record.coordinates[1], record.coordinates[0]] }
}
const journeyNodeContext = (sample = journeySample()) => {
  if (!sample) return null
  const vertices = sample.route.properties?.vertices || []
  const index = Math.max(0, Math.min(vertices.length - 1, sample.phase.termIndex))
  const current = vertices[index]
  const previous = vertices[Math.max(0, index - 1)] || current
  const next = vertices[Math.min(vertices.length - 1, index + 1)] || current
  return { current, previous, next, label: String(current?.label || '').replace(/\(.+\)$/, '') }
}
const journeyBirdIcon = (bearing) => L.divIcon({
  className: 'journey-bird-marker', iconSize: [70, 70], iconAnchor: [35, 35],
  html: (() => {
    const staticImage = birdImagePath(getExperienceBird(), getExperienceBird()?.defaultSex || 'male') || ORIENTAL_STORK_STATIC_IMAGE
    const flightImage = state.experienceBirdId === 'YR-C009'
      ? ORIENTAL_STORK_FLIGHT_GIF
      : state.experienceBirdId === 'YR-C008'
        ? GREAT_BUSTARD_FLIGHT_GIF
        : null
    if (storkBehaviorEnabled()) return storkBirdMarkup(flightImage, staticImage)
    const image = flightImage || staticImage
    return `<div style="--journey-bearing:${bearing.toFixed(1)}deg"><span></span><img src="${image}" data-static-fallback="${staticImage}" alt="" /></div>`
  })(),
})
const journeyContextStyle = (feature) => {
  const layer = feature.properties?.layer
  if (layer === 'land') return { pane: 'journeyContextPane', fillColor: '#d8e1d3', fillOpacity: 1, color: 'transparent', interactive: false }
  if (layer === 'countries') return { pane: 'journeyContextPane', fillOpacity: 0, color: '#2c3738', weight: .72, opacity: .84, dashArray: '1.1 5.4 1.1 3.8', lineCap: 'butt', lineJoin: 'miter', interactive: false }
  if (layer === 'coastline') return { pane: 'journeyContextPane', fillOpacity: 0, color: '#527b7c', weight: .92, opacity: .72, interactive: false }
  if (layer === 'lakes') return { pane: 'journeyContextPane', fillColor: '#a3c7cd', fillOpacity: .78, color: '#88b3ba', weight: .5, interactive: false }
  if (layer === 'rivers') return { pane: 'journeyContextPane', color: '#7fb0b6', weight: .6, opacity: .6, interactive: false }
  if (layer === 'yellow-river-basin') return { pane: 'journeyContextPane', fillColor: '#b4865c', fillOpacity: .2, color: '#795843', weight: 1.9, opacity: .92, dashArray: '7 6', lineCap: 'round', lineJoin: 'round', interactive: false }
  return { pane: 'journeyContextPane', fillOpacity: 0, color: '#6f8680', weight: .7, opacity: .62, interactive: false }
}
const journeyCountryCasingStyle = () => ({
  pane: 'journeyContextPane', fillOpacity: 0, color: '#d8c8f0', weight: 2.8, opacity: .58,
  lineCap: 'butt', lineJoin: 'miter', interactive: false,
})
const journeyChinaBoundaryCasingStyle = () => ({
  pane: 'journeyContextPane', fillOpacity: 0, color: '#d8c8f0', weight: 4, opacity: 1,
  lineCap: 'butt', lineJoin: 'miter', interactive: false,
})
const journeyChinaBoundaryPrimaryStyle = () => ({
  pane: 'journeyContextPane', fillOpacity: 0, color: '#000', weight: .933, opacity: 1,
  dashArray: '.198 2.777 .198 1.983', lineCap: 'butt', lineJoin: 'miter', interactive: false,
})
const journeyChinaBoundarySecondaryStyle = () => ({
  pane: 'journeyContextPane', fillOpacity: 0, color: '#000', weight: .333, opacity: 1,
  dashArray: '3.173 1.983', lineCap: 'butt', lineJoin: 'miter', interactive: false,
})
const journeyChinaBoundaryMarkerStyle = () => ({
  pane: 'journeyContextPane', fillOpacity: 0, color: '#000', weight: .4, opacity: 1,
  dashArray: '.01 5.147', dashOffset: '1.091', lineCap: 'round', lineJoin: 'round', interactive: false,
})
const journeyProvinceStyle = () => ({
  pane: 'journeyProvincePane', renderer: journeyRenderers.context, fillOpacity: 0,
  color: '#71877f', weight: .72, opacity: .55, lineCap: 'round', lineJoin: 'round', interactive: false,
})
const journeyWetlandOffsets = {
  honghe: [12, -13], xingkai: [-15, -13], 'yellow-river-delta': [13, -13], wuliangsuhai: [13, 13], 'bohai-bay': [-13, 13], poyang: [13, -13], dongting: [-13, 13],
}
const journeyWetlandIcon = (item) => {
  const [dx, dy] = journeyWetlandOffsets[item.id] || [12, -12]
  const label = item.showMainLabel === false ? '' : `<b>${escapeHtml(item.nameZh)}</b>`
  return L.divIcon({
    className: 'journey-wetland-label', iconSize: [0, 0], iconAnchor: [0, 0],
    html: `<span style="--wetland-dx:${dx}px;--wetland-dy:${dy}px"><i></i>${label}</span>`,
  })
}
const journeyMountainIcon = (item) => L.divIcon({
  className: 'journey-mountain-label', iconSize: [0, 0], iconAnchor: [0, 0],
  html: `<span><b>${escapeHtml(item.nameZh)}</b></span>`,
})
const journeyProvinceIcon = (item) => L.divIcon({
  className: `journey-province-label journey-province-${item.tier || 'reference'}`,
  iconSize: [0, 0], iconAnchor: [0, 0],
  html: `<span><b>${escapeHtml(item.labelName || item.nameZh.replace(/省$/, '').replace(/自治区$/, '').replace(/市$/, ''))}</b></span>`,
})
const journeySeaIcon = (item) => L.divIcon({
  className: `journey-sea-label journey-sea-${item.id}`, iconSize: [0, 0], iconAnchor: [0, 0],
  html: `<span style="--sea-rotation:${item.rotation || 0}deg"><b>${escapeHtml(item.nameZh)}</b></span>`,
})
const journeyCountryAnnotations = [
  { id: 'russia', name: '俄罗斯', sublabel: 'RUSSIA', position: [51.8, 108.5], className: 'north' },
  { id: 'mongolia', name: '蒙古', sublabel: 'MONGOLIA', position: [46.5, 103.8], className: 'west' },
  { id: 'kazakhstan', name: '哈萨克斯坦', sublabel: 'KAZAKHSTAN', position: [45.7, 80.4], className: 'west edge' },
  { id: 'china', name: '中国', sublabel: 'CHINA', position: [31.5, 103.5], className: 'south china' },
  { id: 'north-korea', name: '朝鲜', sublabel: 'DPR KOREA', position: [40.4, 127.2], className: 'compact' },
  { id: 'south-korea', name: '韩国', sublabel: 'REPUBLIC OF KOREA', position: [36.5, 127.25], className: 'compact south-korea' },
  { id: 'japan', name: '日本', sublabel: 'JAPAN', position: [37.0, 138.1], className: 'east' },
]
// Chinese provincial capitals use the dedicated, quiet capital symbol below
// on desktop; the existing city layer remains available to the legacy narrow
// layout, which is outside the desktop cartographic treatment.
const journeyCityAnnotations = journeyContextCities
// Keep the basin label inside the western half of the basin instead of on its
// eastern edge where it competes with the route and city annotations.
const journeyBasinAnnotation = { position: [37.45, 107.2], name: '黄河流域' }
// Local display anchors keep the labels near the visual centre of each broad
// ecological zone while leaving the shared timeline anchors untouched.
const journeyZoneLabelOverridesByBird = {
  'YR-C009': {
    wintering: [111.5, 30.8],
    stopover: [120.0, 36.5],
    passage: [126.8, 44.1],
    breeding: [132.2, 48.3],
  },
  'YR-C008': {
    wintering: [108.8, 36.8],
  },
}
let journeyZoneLabelAnchors = { ...MIGRATION_ZONE_LABEL_ANCHORS }
const updateJourneyZoneLabelAnchors = (features, fallbackCoordinate) => {
  journeyZoneLabelAnchors = {
    ...buildMigrationZoneLabelAnchors(features, fallbackCoordinate),
    ...(journeyZoneLabelOverridesByBird[state.experienceBirdId] || {}),
  }
}
const journeyCountryIcon = (item) => L.divIcon({
  className: `journey-country-label ${item.className || ''}`,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
  html: `<span><b class="journey-country-name">${[...item.name].map((glyph) => `<span>${escapeHtml(glyph)}</span>`).join('')}</b><i>${escapeHtml(item.sublabel)}</i></span>`,
})
const journeyCityIcon = (item) => {
  const [dx, dy] = item.offset || [10, -13]
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  const length = Math.max(8, Math.hypot(dx, dy) - 4)
  const label = item.showMainLabel === false ? '' : `<span class="journey-city-leader" style="--city-label-dx:${dx}px;--city-label-dy:${dy}px;--city-label-angle:${angle}deg;--city-label-length:${length}px"></span><b style="--city-label-dx:${dx}px;--city-label-dy:${dy}px">${escapeHtml(item.name)}</b>`
  return L.divIcon({
    className: `journey-city-label ${item.className || ''}`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    html: `<span class="journey-city-point"></span>${label}`,
  })
}
const journeyCapitalIcon = (item) => {
  const [dx, dy] = item.offset || [10, -11]
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  const length = Math.max(7, Math.hypot(dx, dy) - 3)
  const point = item.showPoint === false ? '' : '<span class="journey-capital-point"></span>'
  return L.divIcon({
    className: 'journey-capital-label',
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    html: `${point}<span class="journey-capital-leader" style="--capital-label-dx:${dx}px;--capital-label-dy:${dy}px;--capital-label-angle:${angle}deg;--capital-label-length:${length}px"></span><b data-capital-dx="${dx}" data-capital-dy="${dy}" style="--capital-label-dx:${dx}px;--capital-label-dy:${dy}px">${escapeHtml(item.nameZh)}</b>`,
  })
}
const journeyBasinIcon = () => L.divIcon({
  className: 'journey-basin-label',
  iconSize: [0, 0],
  iconAnchor: [0, 0],
  html: '<span><small>黄河研究区域</small><b>黄河流域</b><i></i></span>',
})
const journeyZoneLabelIcon = (id, label) => L.divIcon({
  className: `journey-zone-map-label journey-zone-map-label-${id}`,
  iconSize: [0, 0],
  iconAnchor: [0, 0],
  html: `<span><b>${escapeHtml(label)}</b></span>`,
})
const buildJourneyAnnotations = () => {
  journeyAnnotationGroup.clearLayers()
  journeyCountryAnnotations.forEach((item) => L.marker(item.position, {
    pane: 'journeyAnnotationPane', icon: journeyCountryIcon(item), interactive: false, keyboard: false,
  }).addTo(journeyAnnotationGroup))
  journeyCityAnnotations.filter((item) => (journeyDesktopContextEnabled() ? !journeyCapitalIds.has(item.id) : true) && (journeyDesktopContextEnabled() || !item.isMigrationOverlay)).forEach((item) => L.marker(item.position, {
    pane: 'journeyAnnotationPane', icon: journeyCityIcon(item), interactive: false, keyboard: false,
  }).addTo(journeyAnnotationGroup))
  if (journeyDesktopContextEnabled()) {
    journeyCapitalAnnotations.forEach((item) => L.marker(item.position, {
      pane: 'journeyAnnotationPane', icon: journeyCapitalIcon(item), interactive: false, keyboard: false,
    }).addTo(journeyAnnotationGroup))
    journeyProvinceLabels.filter((item) => item.showMain !== false).forEach((item) => L.marker([item.latitude, item.longitude], {
      pane: 'journeyAnnotationPane', icon: journeyProvinceIcon(item), interactive: false, keyboard: false,
    }).addTo(journeyAnnotationGroup))
    journeyMountainLabels.filter((item) => item.showMainLabel !== false).forEach((item) => L.marker([item.latitude, item.longitude], {
      pane: 'journeyAnnotationPane', icon: journeyMountainIcon(item), interactive: false, keyboard: false,
    }).addTo(journeyAnnotationGroup))
    journeySeaLabels.forEach((item) => L.marker([item.latitude, item.longitude], {
      pane: 'journeyAnnotationPane', icon: journeySeaIcon(item), interactive: false, keyboard: false,
    }).addTo(journeyAnnotationGroup))
  }
  L.marker(journeyBasinAnnotation.position, {
    pane: 'journeyAnnotationPane', icon: journeyBasinIcon(), interactive: false, keyboard: false,
  }).addTo(journeyAnnotationGroup)
}
// Keep ecological zone names on the live Leaflet stage as stable labels. The
// display anchors use local cartographic overrides, with shared geometry as a
// fallback for species or states that do not have a curated position.
const buildJourneyZoneLabels = () => {
  journeyZoneLabelGroup.clearLayers()
  journeyZoneLabelLayers = new Map()
  if (!desktopMigrationTimelineEnabled()) return
  Object.entries(zoneDrawingLabels).forEach(([id, label]) => {
    const anchor = journeyZoneLabelAnchors[id] || MIGRATION_ZONE_LABEL_ANCHORS[id]
    if (!Array.isArray(anchor) || anchor.length < 2) return
    const marker = L.marker([anchor[1], anchor[0]], {
      pane: 'journeyAnnotationPane',
      icon: journeyZoneLabelIcon(id, label),
      interactive: false,
      keyboard: false,
    }).addTo(journeyZoneLabelGroup)
    marker.getElement()?.classList.toggle('is-visible', state.journeyZoneState.revealedZoneIds.includes(id))
    journeyZoneLabelLayers.set(id, marker)
  })
}
const buildJourneyVectorContext = () => {
  L.rectangle(journeyContextBounds, { pane: 'journeyContextPane', renderer: journeyRenderers.context, stroke: false, fillColor: '#e7edeb', fillOpacity: 1, interactive: false }).addTo(journeyContextGroup)
  const features = eastAsiaContextData?.features || []
  const allowed = new Set(['land', 'coastline', 'lakes', 'rivers', 'yellow-river-basin'])
  L.geoJSON({ type: 'FeatureCollection', features: features.filter((feature) => allowed.has(feature.properties?.layer)) }, { pane: 'journeyContextPane', renderer: journeyRenderers.context, style: journeyContextStyle, interactive: false }).addTo(journeyContextGroup)
  const countryFeatures = features.filter((feature) => feature.properties?.layer === 'countries' && !journeyExcludedInternationalBoundaryNames.has(feature.properties?.name))
  L.geoJSON({ type: 'FeatureCollection', features: countryFeatures }, { pane: 'journeyContextPane', renderer: journeyRenderers.context, style: journeyCountryCasingStyle, interactive: false }).addTo(journeyContextGroup)
  L.geoJSON({ type: 'FeatureCollection', features: countryFeatures }, { pane: 'journeyContextPane', renderer: journeyRenderers.context, style: journeyContextStyle, interactive: false }).addTo(journeyContextGroup)
  if (chinaNationalLandBoundaryData?.features?.length) {
    L.geoJSON(chinaNationalLandBoundaryData, { pane: 'journeyContextPane', renderer: journeyRenderers.context, style: journeyChinaBoundaryCasingStyle, interactive: false }).addTo(journeyContextGroup)
    L.geoJSON(chinaNationalLandBoundaryData, { pane: 'journeyContextPane', renderer: journeyRenderers.context, style: journeyChinaBoundarySecondaryStyle, interactive: false }).addTo(journeyContextGroup)
    L.geoJSON(chinaNationalLandBoundaryData, { pane: 'journeyContextPane', renderer: journeyRenderers.context, style: journeyChinaBoundaryPrimaryStyle, interactive: false }).addTo(journeyContextGroup)
    L.geoJSON(chinaNationalLandBoundaryData, { pane: 'journeyContextPane', renderer: journeyRenderers.context, style: journeyChinaBoundaryMarkerStyle, interactive: false }).addTo(journeyContextGroup)
  }
}
const buildJourneyContext = () => {
  journeyContextGroup.clearLayers()
  if (journeyBaseSvgTemplate) {
    const svg = document.importNode(journeyBaseSvgTemplate, true)
    svg.classList.add('journey-context-base-svg')
    L.svgOverlay(svg, journeyContextBounds, { pane: 'journeyContextPane', opacity: 1, interactive: false }).addTo(journeyContextGroup)
    return
  }
  const rasterFallback = L.imageOverlay('/data/east-asia-migration-base.png', journeyContextBounds, {
    pane: 'journeyContextPane', opacity: 1, className: 'journey-context-base-image', interactive: false,
  }).addTo(journeyContextGroup)
  rasterFallback.once('error', () => {
    Promise.all([loadEastAsiaVectorContextData(), preloadChinaNationalLandBoundaryData()]).then(() => {
      journeyContextGroup.clearLayers()
      buildJourneyVectorContext()
    }).catch((error) => console.warn('迁徙底图静态面与矢量回退均不可用。', error))
  })
}
const buildJourneySovereignty = () => {
  journeySovereigntyGroup.clearLayers()
  if (!journeyDesktopContextEnabled()) return
  const data = southChinaSeaTenDashLineData
  L.geoJSON(data, {
    pane: 'journeySovereigntyPane',
    renderer: journeyRenderers.sovereignty,
    style: {
      color: '#f3f0e6',
      weight: 6.4,
      opacity: .96,
      lineCap: 'round',
      lineJoin: 'round',
      className: 'journey-south-china-sea-ten-dash-line journey-south-china-sea-ten-dash-line-casing',
      interactive: false,
    },
    interactive: false,
  }).addTo(journeySovereigntyGroup)
  L.geoJSON(southChinaSeaTenDashLineData, {
    pane: 'journeySovereigntyPane',
    renderer: journeyRenderers.sovereignty,
    style: {
      color: '#91483f',
      weight: 2.35,
      opacity: .98,
      lineCap: 'round',
      lineJoin: 'round',
      className: 'journey-south-china-sea-ten-dash-line journey-south-china-sea-ten-dash-line-foreground',
      interactive: false,
    },
    interactive: false,
  }).addTo(journeySovereigntyGroup)
}
const buildJourneyProvinces = () => {
  journeyProvinceGroup.clearLayers()
  if (!journeyDesktopContextEnabled() || !eastAsiaProvinceData?.features?.length) return
  L.geoJSON(eastAsiaProvinceData, {
    pane: 'journeyProvincePane', renderer: journeyRenderers.context,
    style: journeyProvinceStyle, interactive: false,
  }).addTo(journeyProvinceGroup)
}
const buildJourneyRelief = () => {
  journeyReliefGroup.clearLayers()
  if (!journeyDesktopContextEnabled()) return
  L.imageOverlay('/data/east-asia-migration-relief.png', journeyContextBounds, {
    pane: 'journeyReliefPane', opacity: .92, className: 'journey-mountain-relief-image', interactive: false,
  }).addTo(journeyReliefGroup)
}
const buildJourneyWetlands = () => {
  journeyWetlandGroup.clearLayers()
  if (!journeyDesktopContextEnabled()) return
  journeyContextWetlands.filter((item) => item.showMain !== false).forEach((item) => L.marker([item.latitude, item.longitude], {
    pane: 'journeyWetlandPane', icon: journeyWetlandIcon(item), interactive: false, keyboard: false,
  }).addTo(journeyWetlandGroup))
}
const journeyDistributionStyle = (feature) => {
  const id = feature.properties?.id
  const animatedZoneMode = desktopMigrationTimelineEnabled()
  const palette = {
    passage: { fillColor: '#4f9f98', color: '#397f7b', fillOpacity: .12, weight: 1.05, opacity: .5 },
    breeding: { fillColor: '#d47761', color: '#b25d4d', fillOpacity: .2, weight: 1.15, opacity: .72 },
    stopover: { fillColor: '#c89a58', color: '#9f7a42', fillOpacity: .16, weight: 1.1, opacity: .66 },
    wintering: { fillColor: '#607fa1', color: '#4d6789', fillOpacity: .18, weight: 1.15, opacity: .72 },
  }
  const base = palette[id] || palette.passage
  return { pane: 'journeyDistributionPane', ...base, fillOpacity: animatedZoneMode ? 0 : base.fillOpacity, opacity: animatedZoneMode ? 0 : base.opacity, interactive: false, lineJoin: 'round', className: animatedZoneMode ? `journey-zone-fill journey-zone-${id || 'unknown'}` : undefined }
}
const buildJourneyDistribution = () => {
  journeyDistributionGroup.clearLayers()
  journeyZoneLayers = new Map()
  if (!storkDistributionData?.features?.length) return
  const layer = L.geoJSON(storkDistributionData, { pane: 'journeyDistributionPane', renderer: journeyRenderers.distribution, style: journeyDistributionStyle, interactive: false }).addTo(journeyDistributionGroup)
  layer.eachLayer((child) => {
    const id = child.feature?.properties?.id
    if (!id) return
    if (!journeyZoneLayers.has(id)) journeyZoneLayers.set(id, [])
    journeyZoneLayers.get(id).push(child)
    child.getElement()?.classList.add('journey-zone-fill', `journey-zone-${id}`)
  })
}
const buildJourneyStaticLayers = () => {
  journeyRouteGroup.clearLayers(); journeyBirdGroup.clearLayers()
  journeyRouteLayers = new Map(); journeyNodeLayers = []
  storkMigrationRouteData.features.forEach((feature) => {
    const active = feature.properties?.route_id === state.experienceRouteId
    const coordinates = storkBehaviorEnabled() ? storkJourneyScore.coordinates : feature.properties?.display_coordinates || feature.geometry.coordinates
    const layer = L.polyline(coordinates.map(([lon, lat]) => [lat, lon]), { pane: 'journeyRoutePane', renderer: journeyRenderers.route, color: active ? '#3d9db0' : '#718b89', weight: active ? 3.2 : 1.5, opacity: active ? .18 : .22, dashArray: active ? '3 9' : '4 7', lineCap: 'round', interactive: false, className: `journey-route-line route-${feature.properties?.route_id?.toLowerCase()}` }).addTo(journeyRouteGroup)
    journeyRouteLayers.set(feature.properties?.route_id, layer)
  })
  const route = journeyRoute()
  ;(route?.properties?.vertices || []).forEach((vertex, index, vertices) => {
    const phaseBoundary = index === 0 || vertex.phase !== vertices[index - 1]?.phase
    const coordinate = storkBehaviorEnabled() ? storkJourneyScore.coordinates[index] : [vertex.lon, vertex.lat]
    const marker = L.circleMarker([coordinate[1], coordinate[0]], { pane: 'journeyRoutePane', renderer: journeyRenderers.route, radius: phaseBoundary ? 4 : 2.7, color: '#7b6657', weight: 1, fillColor: '#f7f0df', fillOpacity: 1, interactive: false }).addTo(journeyRouteGroup)
    journeyNodeLayers.push({ vertex, marker })
  })
  journeyTraveledGlowLayer = L.polyline([], { pane: 'journeyRoutePane', renderer: journeyRenderers.route, color: '#16dcff', weight: 12, opacity: .2, lineCap: 'round', interactive: false, className: 'journey-route-traveled-glow' }).addTo(journeyRouteGroup)
  journeyTraveledLayer = L.polyline([], { pane: 'journeyRoutePane', renderer: journeyRenderers.route, color: '#8cf3ff', weight: 4.8, opacity: .98, lineCap: 'round', interactive: false, className: 'journey-route-traveled' }).addTo(journeyRouteGroup)
  journeyBirdMarker = L.marker([0, 0], { pane: 'journeyBirdPane', icon: journeyBirdIcon(0), interactive: false, keyboard: false }).addTo(journeyBirdGroup)
  journeyBirdMarker.getElement()?.querySelector('img')?.addEventListener('error', (event) => {
    const fallback = event.currentTarget.dataset.staticFallback
    if (fallback && event.currentTarget.src !== new URL(fallback, window.location.href).href) {
      event.currentTarget.src = fallback
    }
  }, { once: true })
  journeyStaticRouteId = state.experienceRouteId
  journeyStaticReady = true
}
const journeyCamera = {
  lastNodeKey: '',
  overlaySide: 'right',
}
const journeyMotion = {
  rafId: 0,
  currentCoordinate: null,
}
const journeyStageEl = () => document.querySelector('.map-stage')
let journeyAnnotationCollisionRafId = 0
let journeyAnnotationCollisionDirty = true
const markJourneyAnnotationCollisionDirty = () => { journeyAnnotationCollisionDirty = true }
const journeyAnnotationVisual = (marker) => marker.querySelector('b') || marker.querySelector('span')
const journeyAnnotationPriority = (marker) => {
  if (marker.classList.contains('journey-node-label')) return 120
  if (marker.classList.contains('journey-zone-map-label')) return 110
  if (marker.classList.contains('journey-wetland-label')) return 95
  if (marker.classList.contains('journey-basin-label')) return 90
  if (marker.classList.contains('journey-country-label')) return 75
  if (marker.classList.contains('journey-province-label')) return marker.classList.contains('journey-province-major') ? 64 : 52
  if (marker.classList.contains('major')) return 56
  if (marker.classList.contains('journey-capital-label')) return 43
  if (marker.classList.contains('journey-city-label')) return 48
  if (marker.classList.contains('journey-sea-label')) return 44
  return 36
}
const paddedScreenRect = (rect, padding = 0) => ({
  left: rect.left - padding,
  right: rect.right + padding,
  top: rect.top - padding,
  bottom: rect.bottom + padding,
})
const screenRectsIntersect = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
const placeStorkZoneLabel = (marker, visual, reserved, stageRect) => {
  const rect = visual.getBoundingClientRect()
  const scale = rect.width / visual.offsetWidth || 1
  const stepX = rect.width + 22
  const stepY = rect.height + 22
  const offsets = [[0, 0], [0, -stepY], [0, stepY], [-stepX, 0], [stepX, 0], [-stepX, -stepY], [stepX, -stepY], [-stepX, stepY], [stepX, stepY]]
  for (const [offsetX, offsetY] of offsets) {
    const candidate = { left: rect.left + offsetX, right: rect.right + offsetX, top: rect.top + offsetY, bottom: rect.bottom + offsetY }
    const padded = paddedScreenRect(candidate, 7)
    if (padded.left < stageRect.left + 10 || padded.right > stageRect.right - 10 || padded.top < stageRect.top + 10 || padded.bottom > stageRect.bottom - 10) continue
    if (reserved.some((occupied) => screenRectsIntersect(padded, occupied))) continue
    marker.style.setProperty('--zone-label-dx', `${offsetX / scale}px`)
    marker.style.setProperty('--zone-label-dy', `${offsetY / scale}px`)
    return candidate
  }
  return rect
}
const setJourneyCapitalLabelOffset = (marker, dx, dy) => {
  const visual = marker.querySelector('b')
  const leader = marker.querySelector('.journey-capital-leader')
  if (!visual || !leader) return
  const angle = Math.atan2(dy, dx) * 180 / Math.PI
  const length = Math.max(7, Math.hypot(dx, dy) - 3)
  visual.style.setProperty('--capital-label-dx', `${dx}px`)
  visual.style.setProperty('--capital-label-dy', `${dy}px`)
  leader.style.setProperty('--capital-label-dx', `${dx}px`)
  leader.style.setProperty('--capital-label-dy', `${dy}px`)
  leader.style.setProperty('--capital-label-angle', `${angle}deg`)
  leader.style.setProperty('--capital-label-length', `${length}px`)
}
const resolveJourneyAnnotationCollisions = () => {
  journeyAnnotationCollisionDirty = false
  const stage = journeyStageEl()
  if (!stage || !state.experienceJourneyActive || state.experienceFollowMode !== 'follow') return
  const stageRect = stage.getBoundingClientRect()
  const markerSelector = [
    '.journey-node-label',
    '.journey-zone-map-label.is-visible',
    '.journey-wetland-label',
    '.journey-basin-label',
    '.journey-country-label',
    '.journey-city-label',
    '.journey-capital-label',
    '.journey-province-label',
    '.journey-mountain-label',
    '.journey-sea-label',
  ].join(',')
  const markers = [...stage.querySelectorAll(markerSelector)]
  markers.forEach((marker) => {
    marker.classList.remove('is-collision-hidden')
    if (marker.classList.contains('journey-province-label')) {
      marker.style.setProperty('--province-label-dx', '0px')
      marker.style.setProperty('--province-label-dy', '0px')
    }
    if (marker.classList.contains('journey-capital-label')) {
      const visual = marker.querySelector('b')
      const dx = Number(visual?.dataset.capitalDx ?? 10)
      const dy = Number(visual?.dataset.capitalDy ?? -11)
      setJourneyCapitalLabelOffset(marker, dx, dy)
    }
    if (storkBehaviorEnabled() && marker.classList.contains('journey-zone-map-label')) {
      marker.style.removeProperty('--zone-label-dx')
      marker.style.removeProperty('--zone-label-dy')
    }
  })
  const reserved = [...stage.querySelectorAll('.habitat-check-overlay.visible, .map-tools, .map-compass, .journey-zone-legend, .scale-note')]
    .map((element) => paddedScreenRect(element.getBoundingClientRect(), 7))
  const bird = stage.querySelector(storkBehaviorEnabled() ? '.stork-pose.is-active' : '.journey-bird-marker img')
  if (bird) {
    const rect = bird.getBoundingClientRect()
    reserved.push({ left: rect.left + rect.width * .16, right: rect.right - rect.width * .16, top: rect.top + rect.height * .16, bottom: rect.bottom - rect.height * .16 })
  }
  markers
    .map((marker, order) => ({ marker, visual: journeyAnnotationVisual(marker), priority: journeyAnnotationPriority(marker), order }))
    .filter((item) => item.visual)
    .sort((left, right) => right.priority - left.priority || left.order - right.order)
    .forEach(({ marker, visual, priority }) => {
      const style = getComputedStyle(visual)
      let rect = visual.getBoundingClientRect()
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) <= .05 || rect.width < 1 || rect.height < 1) return
      if (rect.right <= stageRect.left || rect.left >= stageRect.right || rect.bottom <= stageRect.top || rect.top >= stageRect.bottom) return
      if (storkBehaviorEnabled() && marker.classList.contains('journey-zone-map-label')) rect = placeStorkZoneLabel(marker, visual, reserved, stageRect)
      const padding = marker.classList.contains('journey-capital-label') || marker.classList.contains('journey-province-label')
        ? 3
        : priority >= 90 ? 7 : 5
      const candidate = paddedScreenRect(rect, padding)
      if (reserved.some((occupied) => screenRectsIntersect(candidate, occupied))) {
        if (marker.classList.contains('journey-capital-label')) {
          const baseDx = Number(visual.dataset.capitalDx ?? 10)
          const baseDy = Number(visual.dataset.capitalDy ?? -11)
          const offsets = [
            [baseDx, -baseDy], [-baseDx, baseDy], [-baseDx, -baseDy],
            [0, -16], [0, 16], [16, 0], [-16, 0],
          ]
          for (const [dx, dy] of offsets) {
            setJourneyCapitalLabelOffset(marker, dx, dy)
            const shifted = visual.getBoundingClientRect()
            const shiftedCandidate = paddedScreenRect(shifted, padding)
            const insideStage = shifted.left >= stageRect.left + 2 && shifted.right <= stageRect.right - 2 && shifted.top >= stageRect.top + 2 && shifted.bottom <= stageRect.bottom - 2
            if (insideStage && !reserved.some((occupied) => screenRectsIntersect(shiftedCandidate, occupied))) {
              reserved.push(shiftedCandidate)
              return
            }
          }
          setJourneyCapitalLabelOffset(marker, baseDx, baseDy)
        }
        if (marker.classList.contains('journey-province-label')) {
          const offsets = [[0, -12], [0, 12], [-15, 0], [15, 0], [-11, -11], [11, -11], [-11, 11], [11, 11]]
          for (const [dx, dy] of offsets) {
            marker.style.setProperty('--province-label-dx', `${dx}px`)
            marker.style.setProperty('--province-label-dy', `${dy}px`)
            const shifted = visual.getBoundingClientRect()
            const shiftedCandidate = paddedScreenRect(shifted, padding)
            const insideStage = shifted.left >= stageRect.left + 2 && shifted.right <= stageRect.right - 2 && shifted.top >= stageRect.top + 2 && shifted.bottom <= stageRect.bottom - 2
            if (insideStage && !reserved.some((occupied) => screenRectsIntersect(shiftedCandidate, occupied))) {
              reserved.push(shiftedCandidate)
              return
            }
          }
          marker.style.setProperty('--province-label-dx', '0px')
          marker.style.setProperty('--province-label-dy', '0px')
        }
        marker.classList.add('is-collision-hidden')
        return
      }
      reserved.push(candidate)
    })
}
const scheduleJourneyAnnotationCollisions = () => {
  if (!journeyAnnotationCollisionDirty || journeyAnnotationCollisionRafId) return
  journeyAnnotationCollisionRafId = requestAnimationFrame(() => {
    journeyAnnotationCollisionRafId = requestAnimationFrame(() => {
      journeyAnnotationCollisionRafId = 0
      resolveJourneyAnnotationCollisions()
    })
  })
}
const syncJourneyCurrentLabelSide = () => {
  const element = journeyCurrentLabel?.getElement()
  if (!element) return
  const placeLeft = journeyCamera.overlaySide === 'right'
  element.classList.toggle('is-left', placeLeft)
  element.classList.toggle('is-right', !placeLeft)
}
const setJourneyRotationVar = () => journeyStageEl()?.style.setProperty('--journey-rotation', '0deg')
const journeyPhaseZoom = (phaseId) => (phaseId === 'southbound' || phaseId === 'northbound' ? 5.6 : 7.05)
const easeJourney = (value) => value < .5 ? 4 * value ** 3 : 1 - ((-2 * value + 2) ** 3) / 2
const smoothJourneyStep = (value) => {
  const clamped = Math.max(0, Math.min(1, value))
  return clamped * clamped * (3 - 2 * clamped)
}
const journeyCameraZoom = (ratio, startZoom, cruiseZoom, targetZoom) => {
  if (ratio < .24) return startZoom + (cruiseZoom - startZoom) * smoothJourneyStep(ratio / .24)
  if (ratio < .72) return cruiseZoom
  return cruiseZoom + (targetZoom - cruiseZoom) * smoothJourneyStep((ratio - .72) / .28)
}
const journeyMotionPath = (fromIndex, toIndex, startCoordinate = null) => {
  const coordinates = journeyRoute()?.properties?.display_coordinates || []
  if (!coordinates.length) return []
  const wrapsForward = fromIndex === coordinates.length - 1 && toIndex === 0
  const wrapsBackward = fromIndex === 0 && toIndex === coordinates.length - 1
  const step = wrapsForward ? 1 : wrapsBackward ? -1 : toIndex >= fromIndex ? 1 : -1
  const count = wrapsForward || wrapsBackward ? 1 : Math.abs(toIndex - fromIndex)
  const points = [coordinates[fromIndex]]
  for (let offset = 1; offset <= count; offset += 1) points.push(coordinates[(fromIndex + step * offset + coordinates.length) % coordinates.length])
  if (points.length === 1) points.push(coordinates[toIndex])
  if (startCoordinate) points[0] = startCoordinate
  return points
}
const buildJourneyMotionTrack = (points) => {
  const cumulative = [0]
  for (let index = 1; index < points.length; index += 1) cumulative.push(cumulative[index - 1] + haversineKm(points[index - 1], points[index]))
  return { points, cumulative, total: cumulative.at(-1) || 1 }
}
const sampleJourneyMotionTrack = (track, ratio) => {
  const target = track.total * ratio
  let index = track.cumulative.findIndex((distance) => distance >= target)
  if (index < 0) index = track.points.length - 1
  const previousIndex = Math.max(0, index - 1)
  const span = Math.max(.0001, track.cumulative[index] - track.cumulative[previousIndex])
  const fraction = index ? Math.max(0, Math.min(1, (target - track.cumulative[previousIndex]) / span)) : 0
  const a = track.points[previousIndex]
  const b = track.points[index]
  const coordinate = [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction]
  const next = track.points[Math.min(track.points.length - 1, index + 1)] || b
  const bearing = Math.atan2(next[1] - coordinate[1], next[0] - coordinate[0]) * 180 / Math.PI
  return { coordinate, next, bearing }
}
const cancelJourneyMotion = () => {
  if (journeyMotion.rafId) cancelAnimationFrame(journeyMotion.rafId)
  journeyMotion.rafId = 0
  map.stop()
  journeyStageEl()?.classList.remove('journey-moving')
  document.querySelector('#habitat-check-overlay')?.classList.remove('is-in-transit')
}
const animateJourneyToTerm = (fromIndex, toIndex) => {
  const targetSample = journeySample()
  if (!targetSample || !journeyBirdMarker) { renderJourneyMap(); focusJourneySample(targetSample); return }
  const startCoordinate = journeyMotion.currentCoordinate
  cancelJourneyMotion()
  const track = buildJourneyMotionTrack(journeyMotionPath(fromIndex, toIndex, startCoordinate))
  const duration = Math.min(1800, 900 + Math.max(0, track.points.length - 2) * 120)
  const startAt = performance.now()
  const targetZoom = journeyPhaseZoom(targetSample.phase.id)
  const startZoom = map.getZoom()
  const travelPullback = Math.min(1.25, .45 + Math.max(0, track.points.length - 2) * .12)
  const cruiseZoom = Math.max(4.35, Math.min(startZoom, targetZoom) - travelPullback)
  const overlayWidth = document.querySelector('#habitat-check-overlay')?.getBoundingClientRect().width || 0
  let lastCameraAt = 0
  if (journeyCurrentLabel) journeyCurrentLabel.remove()
  journeyCurrentLabel = null
  journeyStageEl()?.classList.add('journey-moving')
  document.querySelector('#habitat-check-overlay')?.classList.add('is-in-transit')
  const tick = (now) => {
    if (!state.experienceJourneyActive || state.experienceFollowMode !== 'follow') { cancelJourneyMotion(); return }
    journeyMotion.rafId = requestAnimationFrame(tick)
    const raw = Math.max(0, Math.min(1, (now - startAt) / duration))
    const eased = easeJourney(raw)
    const motion = sampleJourneyMotionTrack(track, eased)
    journeyMotion.currentCoordinate = motion.coordinate
    const [lon, lat] = motion.coordinate
    journeyBirdMarker.setLatLng([lat, lon])
    journeyBirdMarker.getElement()?.firstElementChild?.style.setProperty('--journey-bearing', `${motion.bearing.toFixed(1)}deg`)
    updateJourneyOverlaySide()
    // Look slightly ahead along the route while keeping the bird as the visual anchor.
    // Capping camera redraws at 30 fps preserves smooth marker motion without map jank.
    if (!lastCameraAt || now - lastCameraAt >= 32 || raw >= 1) {
      const cameraRatio = Math.min(1, eased + .035 * Math.sin(Math.PI * eased))
      const cameraMotion = sampleJourneyMotionTrack(track, cameraRatio)
      const zoom = journeyCameraZoom(raw, startZoom, cruiseZoom, targetZoom)
      const [cameraLon, cameraLat] = cameraMotion.coordinate
      const cameraPoint = map.project([cameraLat, cameraLon], zoom).add([overlayWidth * .5, 0])
      map.setView(map.unproject(cameraPoint, zoom), zoom, { animate: false })
      lastCameraAt = now
    }
    if (raw < 1) return
    const continuePlaying = state.playing && state.view === 'solar' && state.migrationMode === 'individual' && state.experienceJourneyActive && state.experienceFollowMode === 'follow'
    if (continuePlaying) {
      if (journeyMotion.rafId) cancelAnimationFrame(journeyMotion.rafId)
      journeyMotion.rafId = 0
      journeyMotion.currentCoordinate = null
      updateJourneyLayersFrame(targetSample)
      updateJourneyUI()
      setTermIndex(state.termIndex + 1)
      return
    }
    cancelJourneyMotion()
    journeyMotion.currentCoordinate = null
    renderJourneyMap()
    focusJourneySample(targetSample, { animate: false })
  }
  journeyMotion.rafId = requestAnimationFrame(tick)
}
const syncStorkPresentation = (sample = null, instant = false) => {
  if (!storkBehaviorEnabled() || !state.experienceJourneyActive) return
  syncStorkBird(journeyBirdMarker?.getElement(), sample || journeySample(), { playing: state.playing, overview: state.experienceFollowMode !== 'follow', reduced: habitatMotionReduced(), locked: Boolean(state.journeyZoneState.lockReason), instant })
}
const updateJourneyLayersFrame = (sample) => {
  syncStorkPresentation(sample)
  const segmentStartIndex = Math.max(0, sample.index - 1)
  const traveled = [...sample.coordinates.slice(0, segmentStartIndex + 1), sample.coordinate]
  journeyTraveledGlowLayer?.setLatLngs(traveled.map(([lon, lat]) => [lat, lon]))
  journeyTraveledLayer?.setLatLngs(traveled.map(([lon, lat]) => [lat, lon]))
  const [lon, lat] = sample.coordinate
  journeyBirdMarker?.setLatLng([lat, lon])
  const birdIconDiv = journeyBirdMarker?.getElement()?.firstElementChild
  if (birdIconDiv) birdIconDiv.style.setProperty('--journey-bearing', `${sample.bearing.toFixed(1)}deg`)
  const nodeContext = journeyNodeContext(sample)
  const nodeKey = `${sample.route.properties?.route_id}:${nodeContext?.current?.seq ?? ''}:${nodeContext?.next?.seq ?? ''}:${sample.behavior?.pose || ''}`
  if (nodeKey !== journeyCamera.lastNodeKey) {
    journeyCamera.lastNodeKey = nodeKey
    journeyNodeLayers.forEach(({ vertex, marker }) => {
      const current = nodeContext?.current === vertex
      const phaseBoundary = vertex.termIndex === 0 || vertex.phase !== sample.route.properties?.vertices?.[vertex.termIndex - 1]?.phase
      marker.setStyle({ radius: current ? 6 : phaseBoundary ? 4 : 2.7, color: current ? '#e6fdff' : '#557b80', weight: current ? 2 : 1, fillColor: current ? '#18c9e8' : '#f0fbfb' })
    })
    if (journeyCurrentLabel) journeyCurrentLabel.remove()
    journeyCurrentLabel = null
    const labelVertex = nodeContext?.current || nodeContext?.next
    if (labelVertex) {
      const labelCoordinate = sample.behavior ? sample.coordinates[labelVertex.termIndex] : [labelVertex.lon, labelVertex.lat]
      const labelText = sample.behavior?.pose !== 'flight' && sample.behavior?.location ? sample.behavior.location : String(labelVertex.label).replace(/\(.+\)$/, '')
      journeyCurrentLabel = L.marker([labelCoordinate[1], labelCoordinate[0]], { pane: 'journeyBirdPane', icon: L.divIcon({ className: sample.behavior ? 'journey-node-label stork-node-label' : 'journey-node-label', iconSize: [0, 0], iconAnchor: [0, 0], html: `<span>${escapeHtml(labelText)}</span>` }), interactive: false }).addTo(journeyBirdGroup)
      syncJourneyCurrentLabelSide()
    }
    markJourneyAnnotationCollisionDirty()
  }
}
const updateJourneyOverlaySide = () => {
  const overlay = document.querySelector('#habitat-check-overlay')
  if (!overlay || !state.experienceJourneyActive || !journeyBirdMarker) return
  if (storkBehaviorEnabled()) {
    journeyCamera.overlaySide = 'right'
    overlay.classList.remove('is-left')
    overlay.classList.add('is-right')
    syncJourneyCurrentLabelSide()
    return
  }
  const point = map.latLngToContainerPoint(journeyBirdMarker.getLatLng())
  const mapWidth = map.getSize().x
  const cardWidth = overlay.getBoundingClientRect().width || 340
  const safeCenter = Math.max(0, mapWidth - cardWidth - 44)
  // Hysteresis keeps the card from flickering when the bird crosses the middle.
  const rightThreshold = Math.min(mapWidth * .62, safeCenter)
  const leftThreshold = Math.max(mapWidth * .38, cardWidth + 44)
  const previousSide = journeyCamera.overlaySide
  if (journeyCamera.overlaySide === 'left' && point.x < leftThreshold) journeyCamera.overlaySide = 'right'
  else if (journeyCamera.overlaySide === 'right' && point.x > rightThreshold) journeyCamera.overlaySide = 'left'
  overlay.classList.toggle('is-left', journeyCamera.overlaySide === 'left')
  overlay.classList.toggle('is-right', journeyCamera.overlaySide === 'right')
  if (previousSide !== journeyCamera.overlaySide) {
    syncJourneyCurrentLabelSide()
    markJourneyAnnotationCollisionDirty()
  }
}
const journeyCameraSurface = () => document.querySelector('#journey-camera-surface')
const clearJourneySurfaceCamera = () => {
  journeySurfacePrimeToken += 1
  journeySurfacePreparing = false
  const surface = journeyCameraSurface()
  if (surface) {
    surface.style.transition = ''
    surface.style.transform = ''
    syncStorkBirdCamera(journeyBirdMarker?.getElement(), '', journeyCurrentLabel?.getElement())
  }
}
const captureJourneyCameraBaseView = () => {
  if (!state.experienceJourneyActive) return
  const center = map.getCenter()
  const size = map.getSize()
  journeyCameraBaseView = {
    center: [center.lat, center.lng],
    zoom: map.getZoom(),
    width: size.x,
    height: size.y,
    overlayWidth: document.querySelector('#habitat-check-overlay')?.getBoundingClientRect().width || 0,
  }
}
const journeySurfaceTransformForView = ([lat, lon], targetZoom, offsetForOverlay = true) => {
  if (!journeyCameraBaseView) return ''
  const baseZoom = journeyCameraBaseView.zoom
  let scale = Math.max(.35, Math.min(2.4, 2 ** (targetZoom - baseZoom)))
  const point = map.latLngToContainerPoint([lat, lon])
  const width = storkBehaviorEnabled() ? map.getContainer().clientWidth : journeyCameraBaseView.width
  const height = storkBehaviorEnabled() ? map.getContainer().clientHeight : journeyCameraBaseView.height
  const overlayOffset = offsetForOverlay && storkBehaviorEnabled()
    ? Math.min(112, Math.max(72, journeyCameraBaseView.overlayWidth * .24))
    : offsetForOverlay ? journeyCameraBaseView.overlayWidth * .5 : 0
  const targetX = width / 2 + (storkBehaviorEnabled() && journeyCamera.overlaySide === 'left' ? overlayOffset : storkBehaviorEnabled() ? -overlayOffset : overlayOffset)
  const targetY = height / 2
  let tx = targetX - point.x * scale
  let ty = targetY - point.y * scale
  if (storkBehaviorEnabled()) {
    const northwest = map.latLngToContainerPoint(journeyContextBounds.getNorthWest())
    const southeast = map.latLngToContainerPoint(journeyContextBounds.getSouthEast())
    const constrained = constrainJourneyCamera({ width, height, scale, translateX: tx, translateY: ty, anchor: point, focus: { x: targetX, y: targetY }, extent: { left: northwest.x, top: northwest.y, right: southeast.x, bottom: southeast.y } })
    scale = constrained.scale
    tx = constrained.translateX
    ty = constrained.translateY
  }
  return `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`
}
const journeySurfaceViewForSample = (sample) => {
  if (sample.behavior) {
    const center = habitatMotionReduced() ? sample.coordinate : sample.behavior.cameraCoordinate
    const baseZoom = journeyCameraBaseView?.zoom ?? map.getZoom()
    const cruiseZoom = Math.min(5.1, baseZoom + .15)
    const zoom = habitatMotionReduced() ? cruiseZoom : cruiseZoom + sample.behavior.cameraZoom - 5.1
    return { center: [center[1], center[0]], zoom: Math.max(journeyMinZoom(), zoom) }
  }
  const lookAhead = journeySample(journeyRoute(), Math.min(1, sample.routeProgress + .035)) || sample
  return { center: [lookAhead.coordinate[1], lookAhead.coordinate[0]], zoom: journeyTrackingZoomForSample(sample) }
}
const applyJourneySurfaceView = (center, zoom, { offsetForOverlay = true } = {}) => {
  const surface = journeyCameraSurface()
  if (!surface || !journeyCameraBaseView) return
  surface.style.transform = journeySurfaceTransformForView(center, zoom, offsetForOverlay)
  if (storkBehaviorEnabled()) markJourneyAnnotationCollisionDirty()
  syncStorkBirdCamera(journeyBirdMarker?.getElement(), surface.style.transform, journeyCurrentLabel?.getElement())
}
const animateJourneySurfaceView = (center, zoom, duration, { offsetForOverlay = true } = {}) => new Promise((resolve) => {
  const surface = journeyCameraSurface()
  if (!surface || !journeyCameraBaseView || duration <= 0) {
    applyJourneySurfaceView(center, zoom, { offsetForOverlay })
    resolve()
    return
  }
  surface.style.transition = `transform ${duration}ms cubic-bezier(.22,.76,.24,1)`
  requestAnimationFrame(() => {
    surface.style.transform = journeySurfaceTransformForView(center, zoom, offsetForOverlay)
  })
  window.setTimeout(() => {
    surface.style.transition = ''
    resolve()
  }, duration + 34)
})
const applyJourneySurfaceCamera = (sample) => {
  if (!sample || journeySurfacePreparing || state.experienceFollowMode !== 'follow' || !state.experienceJourneyActive) return
  const view = journeySurfaceViewForSample(sample)
  applyJourneySurfaceView(view.center, view.zoom)
  scheduleJourneyAnnotationCollisions()
}
const primeJourneySurfaceCamera = (sample) => {
  const surface = journeyCameraSurface()
  if (!surface || !sample) return
  const token = ++journeySurfacePrimeToken
  journeySurfacePreparing = true
  surface.style.transition = ''
  surface.style.transform = ''
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (token !== journeySurfacePrimeToken || !state.experienceJourneyActive || state.experienceFollowMode !== 'follow') return
    journeySurfacePreparing = false
    applyJourneySurfaceCamera(sample)
  }))
}
const setJourneyFollowMapLocked = (locked) => {
  const handlerNames = ['dragging', 'scrollWheelZoom', 'doubleClickZoom', 'touchZoom', 'boxZoom', 'keyboard']
  if (locked && !journeyInteractionSnapshot) {
    journeyInteractionSnapshot = new Map(handlerNames.map((name) => [name, Boolean(map[name]?.enabled?.())]))
  }
  handlerNames.forEach((name) => {
    const handler = map[name]
    if (!handler) return
    if (locked) handler.disable()
    else if (journeyInteractionSnapshot?.get(name)) handler.enable()
  })
  if (!locked) journeyInteractionSnapshot = null
  journeyStageEl()?.classList.toggle('journey-follow-locked', locked)
}
const focusJourneySample = (sample = journeySample(), { animate = true } = {}) => {
  if (!sample) return
  clearJourneySurfaceCamera()
  const [lon, lat] = sample.coordinate
  const zoom = journeyPhaseZoom(sample.phase.id)
  const overlayWidth = document.querySelector('#habitat-check-overlay')?.getBoundingClientRect().width || 0
  const point = map.project([lat, lon], zoom).add([overlayWidth * .5, 0])
  const center = map.unproject(point, zoom)
  map.stop()
  map.flyTo(center, zoom, { duration: animate ? .5 : 0, easeLinearity: .22, animate })
  map.once('moveend', () => {
    captureJourneyCameraBaseView()
    applyJourneySurfaceCamera(sample)
    updateJourneyOverlaySide()
  })
}
const updateJourneyMapVisual = (sample) => {
  journeyCamera.lastNodeKey = ''
  updateJourneyLayersFrame(sample)
  updateJourneyOverlaySide()
}
const renderJourneyMap = ({ fit = false } = {}) => {
  if (!state.experienceJourneyActive || !storkMigrationRouteData) return
  const sample = desktopMigrationTimelineEnabled() && state.migrationMode === 'individual'
    ? journeySample(journeyRoute(), null, state.migrationFrame)
    : journeySample(journeyRoute(), journeyProgressForTerm())
  if (!sample) return
  if (!map.hasLayer(journeyContextGroup)) {
    if (!journeyContextGroup.getLayers().length) buildJourneyContext()
    if (!journeyReliefGroup.getLayers().length) buildJourneyRelief()
    if (!journeyProvinceGroup.getLayers().length) buildJourneyProvinces()
    if (!journeyWetlandGroup.getLayers().length) buildJourneyWetlands()
    if (!journeySovereigntyGroup.getLayers().length) buildJourneySovereignty()
    if (!journeyAnnotationGroup.getLayers().length) buildJourneyAnnotations()
    if (!journeyDistributionGroup.getLayers().length) buildJourneyDistribution()
    state.journeyZoneState.revealedZoneIds.forEach((id) => setJourneyZoneFill(id, true))
    buildJourneyZoneRevealLayers()
    buildJourneyZoneLabels()
    journeyContextGroup.addTo(map)
    journeyReliefGroup.addTo(map)
    journeyProvinceGroup.addTo(map)
    journeyWetlandGroup.addTo(map)
    journeySovereigntyGroup.addTo(map)
    journeyAnnotationGroup.addTo(map)
    if (state.showJourneyZones) { journeyDistributionGroup.addTo(map); journeyZoneLabelGroup.addTo(map) }
    journeyRouteGroup.addTo(map)
    journeyBirdGroup.addTo(map)
    journeyZoneRevealGroup.addTo(map)
  }
  else if (!journeyDistributionGroup.getLayers().length && storkDistributionData) {
    buildJourneyDistribution()
    state.journeyZoneState.revealedZoneIds.forEach((id) => setJourneyZoneFill(id, true))
    buildJourneyZoneLabels()
    if (state.showJourneyZones) { journeyDistributionGroup.addTo(map); journeyZoneLabelGroup.addTo(map) }
  }
  if (!journeyProvinceGroup.getLayers().length && eastAsiaProvinceData) {
    buildJourneyProvinces()
    journeyProvinceGroup.addTo(map)
  }
  // Apply the revealed fills again after the group is mounted so Leaflet's
  // SVG elements receive the style instead of only the layer options.
  state.journeyZoneState.revealedZoneIds.forEach((id) => setJourneyZoneFill(id, true))
  if (!journeyZoneRevealLayers.size && storkDistributionData) buildJourneyZoneRevealLayers()
  if (!map.hasLayer(journeyZoneRevealGroup)) journeyZoneRevealGroup.addTo(map)
  if (!journeyStaticReady || journeyStaticRouteId !== state.experienceRouteId) buildJourneyStaticLayers()
  if (!map.hasLayer(journeyRouteGroup)) journeyRouteGroup.addTo(map)
  if (!map.hasLayer(journeyBirdGroup)) journeyBirdGroup.addTo(map)
  journeyRouteLayers.forEach((layer, id) => layer.setStyle(id === state.experienceRouteId ? { color: '#3d9db0', weight: 3.2, opacity: .18, dashArray: '3 9' } : { color: '#718b89', weight: 1.5, opacity: .22, dashArray: '4 7' }))
  updateJourneyMapVisual(sample)
  if (fit) map.fitBounds(L.latLngBounds(sample.coordinates.map(([x, y]) => [y, x])).pad(.18), { animate: false, padding: [60, 60] })
  if (fit || !journeyCameraBaseView) captureJourneyCameraBaseView()
  updateJourneyUI()
}
const cancelJourneyTimelinePlayback = () => {
  if (journeyTimelineRafId) cancelAnimationFrame(journeyTimelineRafId)
  journeyTimelineRafId = 0
  journeyTimelineLastAt = 0
}
const startJourneyTimelinePlayback = () => {
  cancelJourneyTimelinePlayback()
  journeyTimelineFrame = Math.max(0, Math.min(MIGRATION_DURATION_IN_FRAMES - 1, Number(state.migrationFrame) || 0))
  journeyTimelineLastAt = performance.now()
  const tick = (now) => {
    if (!state.playing || !state.experienceJourneyActive || state.experienceFollowMode !== 'follow' || state.journeyZoneState.lockReason) {
      cancelJourneyTimelinePlayback()
      return
    }
    const elapsed = Math.max(0, now - journeyTimelineLastAt)
    journeyTimelineLastAt = now
    if (storkBehaviorEnabled() && document.hidden) { journeyTimelineRafId = requestAnimationFrame(tick); return }
    journeyTimelineFrame = storkBehaviorEnabled()
      ? storkJourneyScore.advance(journeyTimelineFrame, Math.min(elapsed, 80) / 1000)
      : Math.min(MIGRATION_DURATION_IN_FRAMES - 1, journeyTimelineFrame + elapsed * MIGRATION_FPS / 1000 * JOURNEY_PLAYBACK_RATE)
    const nextFrame = journeyTimelineFrame
    syncMigrationFrameUI(storkBehaviorEnabled() ? nextFrame : Math.round(nextFrame), { playback: storkBehaviorEnabled() })
    if (nextFrame >= MIGRATION_DURATION_IN_FRAMES - 1) {
      state.playing = false
      syncTermPlaybackButton()
      cancelJourneyTimelinePlayback()
      return
    }
    journeyTimelineRafId = requestAnimationFrame(tick)
  }
  journeyTimelineRafId = requestAnimationFrame(tick)
}
const clearJourneyIntro = () => { cancelJourneyMotion(); cancelJourneyTimelinePlayback(); journeyMotion.currentCoordinate = null; map.stop(); clearJourneySurfaceCamera() }
const startJourneyIntro = () => {
  clearJourneyIntro()
  state.experienceFollowMode = 'follow'
  setJourneyFollowMapLocked(true)
  state.experiencePlaying = false
  state.migrationFrame = frameForTerm(state.termIndex)
  resetJourneyZoneState(0)
  journeyCamera.lastNodeKey = ''
  setJourneyRotationVar()
  syncJourneyToolButtons()
  setJourneyPaneVisibility(false)
  renderJourneyMap({ fit: true })
  captureJourneyCameraBaseView()
  syncMigrationFrameUI(state.migrationFrame, { snap: true })
  primeJourneySurfaceCamera(journeySample())
}
const enterJourneyMode = () => {
  if (state.experienceJourneyActive) return
  preJourneyView = { center: map.getCenter(), zoom: map.getZoom(), minZoom: map.getMinZoom(), zoomSnap: map.options.zoomSnap }
  state.experienceJourneyActive = true
  if (storkBehaviorEnabled()) preloadStorkArtwork(() => syncStorkPresentation())
  map.setMaxBounds(eastAsiaBounds); map.setMinZoom(journeyMinZoom())
  // Fractional zoom keeps the one-shot term focus transitions visually stable.
  map.options.zoomSnap = 0
  document.querySelector('.map-stage')?.classList.add('journey-mode')
  document.querySelector('.shell')?.classList.add('journey-active')
  document.querySelectorAll('.journey-tool').forEach((button) => button.classList.remove('hidden'))
  setJourneyPaneVisibility(false)
  if (!eastAsiaOverviewData || !storkDistributionData || !storkMigrationRouteData || eastAsiaContextLoadingBirdId !== state.experienceBirdId) loadEastAsiaContext()
  else startJourneyIntro()
}
const exitJourneyMode = ({ restoreView = true } = {}) => {
  if (!state.experienceJourneyActive) return
  state.experienceJourneyActive = false; state.experiencePlaying = false
  cancelJourneyTimelinePlayback()
  disposeJourneyAudio()
  resetJourneyZoneState(-1)
  if (journeyCameraRafId) cancelAnimationFrame(journeyCameraRafId)
  if (journeyAnnotationCollisionRafId) cancelAnimationFrame(journeyAnnotationCollisionRafId)
  journeyCameraRafId = 0
  journeyAnnotationCollisionRafId = 0
  journeyAnnotationCollisionDirty = true
  journeyCameraPendingSample = null
  journeyCameraLastAt = 0
  journeyCameraBaseView = null
  state.playing = false
  syncTermPlaybackButton()
  setJourneyFollowMapLocked(false)
  clearJourneyIntro()
  journeyCamera.lastNodeKey = ''
  setJourneyRotationVar()
  clearJourneySurfaceCamera()
  journeyContextGroup.removeFrom(map); journeyReliefGroup.removeFrom(map); journeyProvinceGroup.removeFrom(map); journeyWetlandGroup.removeFrom(map); journeySovereigntyGroup.removeFrom(map); journeyDistributionGroup.removeFrom(map); journeyAnnotationGroup.removeFrom(map); journeyZoneLabelGroup.removeFrom(map); journeyRouteGroup.removeFrom(map); journeyBirdGroup.removeFrom(map); journeyZoneRevealGroup.removeFrom(map)
  journeyProvinceGroup.clearLayers()
  journeySovereigntyGroup.clearLayers()
  journeyZoneRevealGroup.clearLayers()
  map.setMaxBounds(studyBounds); map.setMinZoom(studyMinZoom)
  map.options.zoomSnap = preJourneyView?.zoomSnap ?? 0.25
  document.querySelector('.map-stage')?.classList.remove('journey-mode')
  document.querySelector('.shell')?.classList.remove('journey-active')
  document.querySelectorAll('.journey-tool').forEach((button) => button.classList.add('hidden'))
  setJourneyPaneVisibility(true)
  if (restoreView) map.setView(preJourneyView?.center || wholeBasinCenter, Math.max(studyMinZoom, preJourneyView?.zoom || studyMinZoom), { animate: false })
  preJourneyView = null
}
const distributionZoneDataMarkup = (stage, project) => {
  const activeId = distributionZoneForStage[stage?.id]
  return (storkDistributionData?.features || []).map((feature) => {
    const id = feature.properties?.id
    if (!id || !feature.geometry) return ''
    const active = activeId === id ? ' is-current' : ''
    const d = smoothGeoJsonSvgPath(feature, project)
    return d ? `<path class="east-asia-zone zone-${id}${active} zone-data-derived" data-zone-id="${id}" fill="url(#zone-hatch-${zoneHatchId(id)})" d="${d}" />` : ''
  }).join('')
}
// ---- Sidebar locator map: scientific atlas plate ----------------------------
// Shared furniture for the east-asia overview SVGs: hatch fills for the four
// zone types, a 10° graticule, north arrow, an honestly-labelled indicative
// scale bar, and a thin double plate frame.
// The locator is intentionally tighter than the full Natural Earth context.
// The stork view extends through the South China Sea so the ten-segment line is
// drawn in geographic context instead of being detached into an inset.
const ATLAS_VIEWBOX_WIDTH = 620
const ATLAS_DESKTOP_HEIGHT = 350
const ATLAS_MOBILE_HEIGHT = 300
const ATLAS_BOUNDS_BY_BIRD = Object.freeze({
  // Keep the stork's southern wetlands in context while trimming the empty
  // northern cap above its breeding range.
  // The Yellow River basin reaches west to roughly 97°E. Keep the compact
  // southern/northern framing, but leave enough western margin for the full
  // basin outline and its annotation to remain visible in the locator.
  'YR-C009': Object.freeze({ west: 95, east: 143, south: 2.5, north: 56.5 }),
  // The bustard story is entirely north of Hainan; its locator can therefore
  // use a compact northern frame without showing unrelated southern water.
  'YR-C008': Object.freeze({ west: 84, east: 133, south: 29.5, north: 57.8 }),
  default: Object.freeze({ west: 86, east: 140, south: 20, north: 57 }),
})
const ATLAS_LEGACY_BOUNDS = Object.freeze({ west: 78, east: 145, south: 18, north: 58 })
const atlasViewboxHeight = () => (typeof window !== 'undefined' && window.innerWidth < 901 ? ATLAS_MOBILE_HEIGHT : ATLAS_DESKTOP_HEIGHT)
const atlasBoundsForBird = () => {
  if (typeof window !== 'undefined' && window.innerWidth < 901) return ATLAS_LEGACY_BOUNDS
  return ATLAS_BOUNDS_BY_BIRD[state.experienceBirdId] || ATLAS_BOUNDS_BY_BIRD.default
}
const atlasProjectPoint = ([lon, lat]) => {
  const bounds = atlasBoundsForBird()
  const height = atlasViewboxHeight()
  return [
    ((lon - bounds.west) / (bounds.east - bounds.west)) * ATLAS_VIEWBOX_WIDTH,
    ((bounds.north - lat) / (bounds.north - bounds.south)) * height,
  ]
}
const atlasPatternDefs = `<defs>
  <pattern id="zone-hatch-breeding" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#d97861" fill-opacity=".30"/><path d="M0 8 L8 0" stroke="#b95743" stroke-opacity=".22" stroke-width=".7"/></pattern>
  <pattern id="zone-hatch-stopover" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#d3a14e" fill-opacity=".27"/><circle cx="2" cy="2" r=".65" fill="#9f7631" fill-opacity=".3"/></pattern>
  <pattern id="zone-hatch-passage" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#4aafa1" fill-opacity=".22"/><path d="M0 8 L8 0" stroke="#287d78" stroke-opacity=".20" stroke-width=".7"/></pattern>
  <pattern id="zone-hatch-wintering" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#668bb8" fill-opacity=".28"/><path d="M4 0 L4 8" stroke="#426a9a" stroke-opacity=".20" stroke-width=".7"/></pattern>
  <filter id="atlas-label-shadow" x="-20%" y="-30%" width="140%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#203c40" flood-opacity=".18"/></filter>
</defs>`
const atlasGraticule = (project) => {
  const parts = []
  const height = atlasViewboxHeight()
  const bounds = atlasBoundsForBird()
  const firstLon = Math.ceil(bounds.west / 10) * 10
  const lastLon = Math.floor(bounds.east / 10) * 10
  const firstLat = Math.ceil(bounds.south / 10) * 10
  const lastLat = Math.floor(bounds.north / 10) * 10
  for (let lon = firstLon; lon <= lastLon; lon += 10) {
    const [x] = project([lon, 0])
    parts.push(`<line class="atlas-graticule" x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="${height}" /><text class="atlas-grat-label" x="${(x + 2.5).toFixed(1)}" y="13">${lon}°E</text>`)
  }
  for (let lat = firstLat; lat <= lastLat; lat += 10) {
    const [, y] = project([0, lat])
    const label = y <= height - 22 ? `<text class="atlas-grat-label" x="4" y="${(y - 2.5).toFixed(1)}">${lat}°N</text>` : ''
    parts.push(`<line class="atlas-graticule" x1="0" y1="${y.toFixed(1)}" x2="${ATLAS_VIEWBOX_WIDTH}" y2="${y.toFixed(1)}" />${label}`)
  }
  return parts.join('')
}
const atlasFurniture = () => {
  const height = atlasViewboxHeight()
  const scaleY = height - 18
  return `<g class="atlas-north" aria-hidden="true"><circle cx="592" cy="24" r="14"/><path d="M592 12 L596 25 L592 22 L588 25 Z"/><text x="592" y="36">N</text></g>
  <g class="atlas-scale" aria-hidden="true"><line x1="535" y1="${scaleY}" x2="599" y2="${scaleY}"/><line x1="535" y1="${scaleY - 4}" x2="535" y2="${scaleY + 4}"/><line x1="599" y1="${scaleY - 4}" x2="599" y2="${scaleY + 4}"/><text x="567" y="${scaleY - 8}">500 km</text></g>
  <text class="atlas-caption" x="12" y="${height - 10}">概略分区 · 代表性节气锚点 · 非个体 GPS 航迹</text>
  <rect class="atlas-frame-inner" x="5" y="5" width="610" height="${height - 10}" /><rect class="atlas-frame-outer" x="1" y="1" width="618" height="${height - 2}" />`
}
// Zone labels sit at the centroid of each zone's features, so they stay correct
// for both wired species instead of hardcoded stork-only positions.
const atlasZoneLabels = (project) => {
  const names = { breeding: '繁殖地', stopover: '停歇地', passage: '迁徙通道', wintering: '越冬地' }
  return Object.entries(names).map(([id, name]) => {
    const features = (storkDistributionData?.features || []).filter((feature) => feature.properties?.id === id)
    if (!features.length) return ''
    let sumLon = 0
    let sumLat = 0
    let counted = 0
    features.forEach((feature) => {
      const bounds = L.geoJSON(feature).getBounds()
      if (!bounds.isValid()) return
      sumLon += (bounds.getWest() + bounds.getEast()) / 2
      sumLat += (bounds.getSouth() + bounds.getNorth()) / 2
      counted += 1
    })
    if (!counted) return ''
    const anchor = journeyZoneLabelAnchors[id] || [sumLon / counted, sumLat / counted]
    const [x, y] = project(anchor)
    const clampedX = Math.max(28, Math.min(592, x))
    const clampedY = Math.max(20, Math.min(atlasViewboxHeight() - 20, y))
    return `<g class="atlas-zone-label" transform="translate(${clampedX.toFixed(1)} ${clampedY.toFixed(1)})"><text y="3">${name}</text></g>`
  }).join('')
}
const atlasCityLabels = (project) => journeyContextCities.map((city) => {
  const [x, y] = project([city.position[1], city.position[0]])
  const dx = city.offset?.[0] || 8
  const dy = city.offset?.[1] || -8
  const anchor = dx < 0 ? 'end' : 'start'
  const labelX = x + dx
  const labelY = y + dy
  const showLabel = city.showOverviewLabel === true
  return `<g class="atlas-city-label ${city.className || ''} ${showLabel ? 'show-label' : 'point-only'}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${showLabel ? '2.5' : '1.6'}"><title>${escapeHtml(city.name)} · ${city.position[0].toFixed(2)}°N, ${city.position[1].toFixed(2)}°E</title></circle>${showLabel ? `<path d="M${x.toFixed(1)} ${y.toFixed(1)} L${labelX.toFixed(1)} ${labelY.toFixed(1)}" /><text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}">${escapeHtml(city.name)}</text>` : ''}</g>`
}).join('')
const atlasMigrationWetlandLabels = (project) => {
  if (!journeyDesktopContextEnabled()) return ''
  return journeyContextWetlands.filter((item) => item.showOverview).map((item) => {
    const [x, y] = project([item.longitude, item.latitude])
    return `<g class="atlas-wetland-node"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"><title>${escapeHtml(item.nameZh)} · ${escapeHtml(item.role)}</title></circle><text x="${(x + 5).toFixed(1)}" y="${(y - 5).toFixed(1)}">${escapeHtml(item.nameZh)}</text></g>`
  }).join('')
}
const atlasCountryBoundaryMarkup = (features, path) => {
  const d = features.filter((feature) => feature.properties?.layer === 'countries' && !journeyExcludedInternationalBoundaryNames.has(feature.properties?.name)).map((feature) => path(feature)).filter(Boolean).join(' ')
  if (!d) return ''
  return `<path class="east-asia-context-country-casing" d="${d}" /><path class="east-asia-context-country-primary" d="${d}" /><path class="east-asia-context-country-secondary" d="${d}" />`
}
const atlasChinaLandBoundaryMarkup = (features, path) => {
  const d = features.filter((feature) => feature.properties?.layer === 'china-national-land-boundary').map((feature) => path(feature)).filter(Boolean).join(' ')
  if (!d) return ''
  return `<path class="east-asia-context-china-boundary-casing" d="${d}" /><path class="east-asia-context-china-boundary-secondary" d="${d}" /><path class="east-asia-context-china-boundary-primary" d="${d}" /><path class="east-asia-context-china-boundary-marker" d="${d}" />`
}
const atlasProvinceMarkup = (project) => {
  if (!eastAsiaProvinceData?.features?.length) return ''
  const linearProjection = d3.geoTransform({ point(lon, lat) { this.stream.point(...project([lon, lat])) } })
  const path = d3.geoPath(linearProjection).digits(1)
  const boundaries = eastAsiaProvinceData.features.map((feature) => {
    const d = path(feature)
    return d ? `<path class="atlas-province-boundary" d="${d}" />` : ''
  }).join('')
  const labels = journeyProvinceLabels.filter((item) => item.showOverview).map((item) => {
    const [x, y] = project([item.longitude, item.latitude])
    const safeName = item.labelName || item.nameZh.replace(/省$/, '').replace(/自治区$/, '').replace(/市$/, '')
    return `<text class="atlas-province-label atlas-province-${item.tier || 'reference'}" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${escapeHtml(safeName)}</text>`
  }).join('')
  return `${boundaries}${labels}`
}
const atlasMigrationMountainLabels = (project) => {
  if (!journeyDesktopContextEnabled()) return ''
  const relief = `<image class="east-asia-context-relief-image" href="/data/east-asia-migration-relief-overview.png" x="0" y="0" width="${ATLAS_VIEWBOX_WIDTH}" height="${atlasViewboxHeight()}" preserveAspectRatio="none" />`
  const labels = journeyMountainLabels.filter((item) => item.showOverview).map((item) => {
    const [x, y] = project([item.longitude, item.latitude])
    return `<text class="atlas-mountain-label" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${escapeHtml(item.nameZh)}</text>`
  }).join('')
  return `${relief}${labels}`
}
const atlasSeaLabels = (project) => {
  if (!journeyDesktopContextEnabled()) return ''
  return journeySeaLabels.filter((item) => item.showOverview).map((item) => {
    const [x, y] = project([item.longitude, item.latitude])
    return `<g class="atlas-sea-label atlas-sea-${item.id}" transform="rotate(${item.rotation || 0} ${x.toFixed(1)} ${y.toFixed(1)})"><text x="${x.toFixed(1)}" y="${y.toFixed(1)}">${escapeHtml(item.nameZh)}</text></g>`
  }).join('')
}
const atlasSouthChinaSeaTenDashLine = (project) => {
  if (!journeyDesktopContextEnabled()) return ''
  const paths = (southChinaSeaTenDashLineData.features || []).map((feature) => {
    const points = feature.geometry?.coordinates?.map(([lon, lat]) => project([lon, lat])) || []
    if (points.length < 2) return ''
    const d = points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
    return `<path class="atlas-south-china-sea-ten-dash-line" d="${d}" />`
  }).join('')
  return `<g class="atlas-south-china-sea-ten-dash-lines" aria-label="中国南海十段线">${paths}</g>`
}
const eastAsiaSvgPoint = ([lat, lon]) => {
  return atlasProjectPoint([lon, lat])
}
const eastAsiaSvgPath = (points, close = false) => {
  const commands = points.map((point, index) => {
    const [x, y] = eastAsiaSvgPoint(point)
    return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  })
  return `${commands.join(' ')}${close ? ' Z' : ''}`
}
const renderExperienceOverviewFallbackSvg = (stage) => {
  const fallbackRoute = [[45.34, 132.37], [40.69, 122.18], [39.17, 118.33], [38.74, 117.37], [37.75, 119.11], [29, 116.28]]
  const routePath = eastAsiaSvgPath(fallbackRoute)
  const currentPoint = stage?.mapPoint || fallbackRoute[4]
  const [cx, cy] = eastAsiaSvgPoint(currentPoint)
  const fallbackProject = ([lon, lat]) => eastAsiaSvgPoint([lat, lon])
  return `<div class="experience-map-heading"><span><b>东亚迁徙概览</b><small class="experience-map-subtitle">${escapeHtml(journeyCaveatText(journeyProfile()))}</small></span><i>区位图 · 50m</i></div>
    <div class="experience-map-viewport"><svg class="east-asia-map" viewBox="0 0 ${ATLAS_VIEWBOX_WIDTH} ${atlasViewboxHeight()}" role="img" aria-label="东方白鹳东亚迁徙概览示意图">
      ${atlasPatternDefs}
      <rect width="${ATLAS_VIEWBOX_WIDTH}" height="${atlasViewboxHeight()}" fill="#f3f8f6" />
      ${atlasGraticule(fallbackProject)}
      <g transform="scale(1 ${atlasViewboxHeight() / 300})">
        <path class="east-asia-land" d="M28 221 L47 172 L76 144 L92 110 L128 91 L157 61 L206 47 L247 18 L316 16 L359 34 L418 29 L469 42 L512 27 L571 50 L600 91 L583 121 L601 154 L578 176 L555 169 L539 188 L509 180 L487 199 L458 192 L433 210 L399 205 L374 228 L335 224 L311 250 L270 253 L236 240 L205 250 L166 238 L127 248 L91 233 L57 246 Z" />
        <path class="east-asia-land east-asia-island" d="M526 103 L547 93 L559 111 L550 132 L533 133 L522 119 Z" />
        <path class="east-asia-land east-asia-island" d="M579 132 L596 123 L610 138 L603 166 L588 173 L577 157 Z" />
      </g>
      ${distributionZoneMarkup(stage, 'zone-fallback')}
      ${storkMigrationRouteData ? storkRouteSvgMarkup(fallbackProject) : `<path class="east-asia-route-casing route-r1" d="${routePath}" /><path class="east-asia-route route-r1 is-primary" d="${routePath}" />`}
      <circle class="east-asia-route-halo" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" />
      <circle class="east-asia-current" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" />
      ${atlasMigrationWetlandLabels(fallbackProject)}
      ${atlasSeaLabels(fallbackProject)}
      ${atlasSouthChinaSeaTenDashLine(fallbackProject)}
      ${atlasCityLabels(fallbackProject)}
      <text class="east-asia-label" x="${eastAsiaSvgPoint([48.5, 130])[0].toFixed(1)}" y="${eastAsiaSvgPoint([48.5, 130])[1].toFixed(1)}">繁殖地</text>
      <text class="east-asia-label" x="${eastAsiaSvgPoint([39.8, 107.2])[0].toFixed(1)}" y="${eastAsiaSvgPoint([39.8, 107.2])[1].toFixed(1)}">黄河流域</text>
      <text class="east-asia-label" x="${eastAsiaSvgPoint([31.5, 120])[0].toFixed(1)}" y="${eastAsiaSvgPoint([31.5, 120])[1].toFixed(1)}">越冬地</text>
      ${atlasFurniture()}
    </svg></div>
    <div class="experience-map-legend"><span><i class="legend-breeding"></i>繁殖地</span><span><i class="legend-stopover"></i>停歇地</span><span><i class="legend-nonbreeding"></i>越冬地</span><span><i class="legend-corridor"></i>迁徙通道</span><span><i class="legend-route"></i>代表性路径</span><span><i class="legend-basin"></i>黄河研究区</span></div>`
}
const projectedSvgPath = (points, project, close = false) => {
  const commands = points.map(([lat, lon], index) => {
    const [x, y] = project([lon, lat])
    return `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  })
  return `${commands.join(' ')}${close ? ' Z' : ''}`
}
const smoothRingSvgPath = (ring, project) => {
  if (!Array.isArray(ring) || ring.length < 4) return ''
  const points = ring.slice(0, -1).map(([lon, lat]) => project([lon, lat]))
  if (points.length < 3) return ''
  return d3.line().curve(d3.curveCatmullRomClosed.alpha(0.72))(points) || ''
}
const smoothGeoJsonSvgPath = (feature, project) => {
  const geometry = feature?.geometry
  if (!geometry) return ''
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  return polygons.map((rings) => rings.map((ring) => smoothRingSvgPath(ring, project)).filter(Boolean).join(' ')).filter(Boolean).join(' ')
}
const storkRouteSvgMarkup = (project) => {
  const routes = storkMigrationRouteData?.features || []
  if (!routes.length) return ''
  const line = d3.line().curve(d3.curveCatmullRom.alpha(0.62))
  const routePaths = routes.map((feature) => {
    const id = feature.properties?.route_id || 'route'
    const role = feature.properties?.role || 'secondary'
    const selected = id === state.experienceRouteId ? ' is-selected' : ' is-muted'
    const points = feature.geometry?.coordinates?.map(([lon, lat]) => project([lon, lat])) || []
    const d = points.length > 1 ? line(points) : ''
    if (!d) return ''
    const labelPoint = points[Math.max(1, Math.floor((points.length - 1) * .55))]
    return `<path class="east-asia-route-casing route-${id.toLowerCase()}${selected}" d="${d}" /><path class="east-asia-route route-${id.toLowerCase()} is-${role}${selected}" d="${d}" marker-end="url(#journey-route-arrow)"><title>${escapeHtml(feature.properties?.name || id)}：${escapeHtml(feature.properties?.desc || '')}</title></path><text class="east-asia-route-label route-label-${id.toLowerCase()}${selected}" x="${labelPoint[0].toFixed(1)}" y="${(labelPoint[1] - 6).toFixed(1)}">年度代表路径</text>`
  }).join('')
  const seen = new Set()
  const nodes = routes.flatMap((feature) => (feature.properties?.vertices || []).map((vertex) => ({ ...vertex, routeId: feature.properties?.route_id }))).filter((vertex) => {
    const key = `${vertex.lon.toFixed(3)},${vertex.lat.toFixed(3)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).map((vertex) => {
    const [x, y] = project([vertex.lon, vertex.lat])
    const label = String(vertex.label || '').replace(/\(.+\)$/, '')
    const showLabel = /繁殖起点|越冬终点|黄河三角洲/.test(vertex.label || '')
    return `<g class="east-asia-route-node"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.7"><title>${escapeHtml(vertex.label || label)}</title></circle>${showLabel ? `<text x="${(x + 5).toFixed(1)}" y="${(y - 5).toFixed(1)}">${escapeHtml(label)}</text>` : ''}</g>`
  }).join('')
  return `<defs><marker id="journey-route-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10 Z" /></marker></defs>${routePaths}${nodes}`
}
const renderExperienceOverviewSvg = (stage) => {
  if (!eastAsiaOverviewData?.features?.length) return renderExperienceOverviewFallbackSvg(stage)
  const features = eastAsiaOverviewData.features.filter((feature) => {
    if (feature.properties?.layer === 'yellow-river-network') return feature.properties?.name === '黄河'
    return ['land', 'countries', 'china-national-land-boundary', 'coastline', 'lakes', 'rivers', 'yellow-river-basin'].includes(feature.properties?.layer)
  })
  const collection = { type: 'FeatureCollection', features }
  // The processed polygons are clipped to a fixed geographic frame. A linear
  // lon/lat projection avoids antimeridian ring interpretation in SVG inset maps.
  const project = atlasProjectPoint
  const linearProjection = d3.geoTransform({ point(lon, lat) { this.stream.point(...project([lon, lat])) } })
  const path = d3.geoPath(linearProjection).digits(1)
  const layerPaths = (layer, className) => features.filter((feature) => feature.properties?.layer === layer).map((feature) => `<path class="${className}" d="${path(feature)}" />`).join('')
  const sample = journeySample()
  const fallbackPoint = sample ? [sample.coordinate[1], sample.coordinate[0]] : [37.75, 119.11]
  const [cx, cy] = project([fallbackPoint[1], fallbackPoint[0]])
  const labelPoint = (point) => project([point[1], point[0]]).map((value) => value.toFixed(1))
   const [yx, yy] = labelPoint([39.8, 107.2])
  const mapSubtitle = journeyCaveatText(journeyProfile())
  return `<div class="experience-map-heading"><span><b>东亚迁徙概览</b><small class="experience-map-subtitle">${escapeHtml(mapSubtitle)}</small></span><i>区位图 · 50m</i></div>
    <div class="experience-map-viewport"><svg class="east-asia-map east-asia-map-data" viewBox="0 0 ${ATLAS_VIEWBOX_WIDTH} ${atlasViewboxHeight()}" role="img" aria-label="基于 Natural Earth 的东亚迁徙概览">
      ${atlasPatternDefs}
      <rect width="${ATLAS_VIEWBOX_WIDTH}" height="${atlasViewboxHeight()}" fill="#f3f8f6" />
      ${atlasGraticule(project)}
      ${layerPaths('land', 'east-asia-context-land')}
      ${atlasCountryBoundaryMarkup(features, path)}
      ${atlasChinaLandBoundaryMarkup(features, path)}
      ${layerPaths('coastline', 'east-asia-context-coastline')}
      ${layerPaths('lakes', 'east-asia-context-lake')}
      ${layerPaths('rivers', 'east-asia-context-river')}
      ${atlasProvinceMarkup(project)}
      ${atlasMigrationMountainLabels(project)}
      ${storkDistributionData ? distributionZoneDataMarkup(stage, project) : distributionZoneMarkup(stage, 'zone-data')}
       ${layerPaths('yellow-river-basin', 'east-asia-context-basin')}
      ${layerPaths('yellow-river-network', 'east-asia-context-yellow-river')}
      ${storkRouteSvgMarkup(project)}
      <circle class="east-asia-route-halo" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10" />
      <circle class="east-asia-current" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" />
      ${atlasMigrationWetlandLabels(project)}
      ${atlasSeaLabels(project)}
      ${atlasSouthChinaSeaTenDashLine(project)}
      ${atlasCityLabels(project)}
      ${atlasZoneLabels(project)}
      <text class="east-asia-label" x="${yx}" y="${yy}">黄河流域</text>
      ${atlasFurniture()}
    </svg></div>
    <div class="experience-map-legend"><span><i class="legend-breeding"></i>繁殖地</span><span><i class="legend-stopover"></i>停歇地</span><span><i class="legend-nonbreeding"></i>越冬地</span><span><i class="legend-corridor"></i>迁徙通道</span><span><i class="legend-route"></i>代表性路径</span><span><i class="legend-basin"></i>黄河研究区</span></div>`
}
const atlasLabelPriority = (label) => {
  if (label.closest('.atlas-zone-label')) return 120
  if (label.classList.contains('east-asia-label')) return 110
  if (label.closest('.atlas-wetland-node')) return 95
  if (label.closest('.east-asia-route-node')) return 82
  if (label.closest('.atlas-city-label.major')) return 75
  if (label.closest('.atlas-city-label')) return 64
  if (label.closest('.atlas-sea-label')) return 48
  if (label.classList.contains('atlas-mountain-label')) return 40
  return 28
}
const resolveOverviewMapLabelCollisions = (container) => {
  const svg = container?.querySelector('.east-asia-map-data')
  if (!svg) return
  const selector = [
    '.atlas-zone-label text',
    '.atlas-city-label text',
    '.atlas-wetland-node text',
    '.atlas-mountain-label',
    '.atlas-sea-label text',
    '.east-asia-route-label',
    '.east-asia-route-node text',
    '.east-asia-label',
  ].join(',')
  const labels = [...svg.querySelectorAll(selector)]
  labels.forEach((label) => {
    if (!label.hasAttribute('data-atlas-base-transform')) label.dataset.atlasBaseTransform = label.getAttribute('transform') || ''
    const baseTransform = label.dataset.atlasBaseTransform
    if (baseTransform) label.setAttribute('transform', baseTransform)
    else label.removeAttribute('transform')
    label.classList.remove('is-atlas-collision-hidden')
    label.closest('g')?.classList.remove('is-atlas-label-suppressed')
  })
  const occupied = []
  const svgRect = svg.getBoundingClientRect()
  labels
    .map((label, order) => ({ label, order, priority: atlasLabelPriority(label) }))
    .sort((left, right) => right.priority - left.priority || left.order - right.order)
    .forEach(({ label, priority }) => {
      const paddingX = priority >= 90 ? 2.8 : 2
      const paddingY = priority >= 90 ? 2 : 1.4
      const collisionRect = () => {
        const box = label.getBoundingClientRect()
        return box.width && box.height
          ? { left: box.left - paddingX, right: box.right + paddingX, top: box.top - paddingY, bottom: box.bottom + paddingY }
          : null
      }
      let candidate = collisionRect()
      if (!candidate) return
      // Dynamic species frames intentionally crop context outside the route.
      // Suppress labels that fall outside that frame instead of letting the
      // SVG's historical overflow-visible rule leak them into the legend.
      const staysInside = (rect) => rect.left >= svgRect.left + 3 && rect.right <= svgRect.right - 3 && rect.top >= svgRect.top + 3 && rect.bottom <= svgRect.bottom - 3
      if (!staysInside(candidate) && priority < 110) {
        label.classList.add('is-atlas-collision-hidden')
        label.closest('g')?.classList.add('is-atlas-label-suppressed')
        return
      }
      if (occupied.some((rect) => screenRectsIntersect(candidate, rect)) && priority >= 110) {
        const baseTransform = label.dataset.atlasBaseTransform
        const offsets = [[0, -18], [0, 18], [-26, 0], [26, 0], [-24, -15], [24, -15], [-24, 15], [24, 15]]
        for (const [dx, dy] of offsets) {
          label.setAttribute('transform', `${baseTransform ? `${baseTransform} ` : ''}translate(${dx} ${dy})`)
          const shifted = collisionRect()
          if (!shifted) continue
          if (staysInside(shifted) && !occupied.some((rect) => screenRectsIntersect(shifted, rect))) {
            candidate = shifted
            occupied.push(candidate)
            return
          }
        }
        if (baseTransform) label.setAttribute('transform', baseTransform)
        else label.removeAttribute('transform')
        candidate = collisionRect()
      }
      if (occupied.some((rect) => screenRectsIntersect(candidate, rect))) {
        label.classList.add('is-atlas-collision-hidden')
        label.closest('g')?.classList.add('is-atlas-label-suppressed')
        return
      }
      occupied.push(candidate)
    })
}
const experiencePhase = () => {
  const bird = getExperienceBird()
  if (!bird || !Number.isFinite(bird.arrival) || !Number.isFinite(bird.departure)) return 'unknown'
  if (bird.arrival > bird.departure) return state.termIndex >= bird.arrival || state.termIndex <= bird.departure ? 'stay' : 'passage'
  return state.termIndex >= bird.arrival && state.termIndex <= bird.departure ? 'stay' : 'passage'
}
const experiencePhaseLabel = { arrival: '到达', stay: '停留', departure: '离开', passage: '迁徙途中', unknown: '季节活动' }
const experienceSiteIcon = (wetland, index, active = false, status = 'pending') => L.divIcon({
  className: 'habitat-check-icon-wrap',
  iconSize: [42, 42],
  iconAnchor: [21, 21],
  html: `<div class="habitat-check-icon ${active ? 'active' : ''} status-${status}"><span>${String(index + 1).padStart(2, '0')}</span><i></i></div>`,
})
let experienceBirdMarker = null
const clearHabitatExperienceLayers = () => {
  habitatRouteGroup.clearLayers()
  habitatFocusGroup.clearLayers()
  experienceBirdMarker = null
}
const interpolateLatLng = (a, b, ratio) => [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio]
const experienceRoutePosition = (sites) => {
  const stage = getExperienceStage()
  if (stage && !stage.mapSiteId) return null
  if (stage?.mapSiteId) {
    const stageSite = wetlands.find((site) => site.id === stage.mapSiteId)
    if (stageSite) return wetlandLatLng(stageSite)
  }
  if (sites.length < 2) return sites[0] ? wetlandLatLng(sites[0]) : null
  const t = Math.min(0.99, Math.max(0, ((state.termIndex + 3) % terms.length) / (terms.length - 1)))
  const scaled = t * (sites.length - 1)
  const segment = Math.min(sites.length - 2, Math.floor(scaled))
  const ratio = scaled - segment
  const a = wetlandLatLng(sites[segment])
  const b = wetlandLatLng(sites[segment + 1])
  return interpolateLatLng(a, b, ratio)
}
const renderHabitatExperience = () => {
  clearHabitatExperienceLayers()
  const overlay = document.querySelector('#habitat-check-overlay')
  const isActive = state.view === 'solar' && state.migrationMode === 'individual'
  if (!isActive) {
    overlay?.classList.remove('visible')
    if (overlay) overlay.innerHTML = ''
    return
  }
  if (state.experienceJourneyActive) {
    const record = journeyTermData()
    const profile = journeyProfile()
    overlay?.classList.add('visible')
  if (overlay && record) overlay.innerHTML = `<div class="journey-story-heading"><span><small>${escapeHtml(termDate(state.termIndex).lunar)} · ${escapeHtml(profile?.name || '')}</small><b>${escapeHtml(record.term)}</b></span><em>${escapeHtml(record.phaseLabel)}</em></div><h2>${escapeHtml(record.location)}</h2><p class="journey-story-voice">“${escapeHtml(record.voice)}”</p><div class="journey-story-facts"><span><small>此刻任务</small><strong>${escapeHtml(record.task)}</strong></span><span><small>代表性风险提示</small><strong>${escapeHtml(record.risk)}</strong></span></div>`
    updateJourneyOverlaySide()
    return
  }
  const config = getExperienceConfig()
  const sites = getExperienceWetlands()
  const bird = getExperienceBird()
  const stage = getExperienceStage()
  if (!config || !sites.length) {
    overlay?.classList.add('visible', 'is-empty')
    if (overlay) overlay.innerHTML = `<span class="overlay-kicker">单一物种观察</span><strong>${escapeHtml(bird?.name || '候鸟')}</strong><small>该物种暂无独立生境体检</small>`
    return
  }
  const route = sites.map(wetlandLatLng)
  L.polyline(route, { pane: 'habitatRoutePane', color: birdColor(bird), weight: 2.8, opacity: .62, dashArray: '2 8', lineCap: 'round', interactive: false }).addTo(habitatRouteGroup)
  sites.forEach((site, index) => {
    const siteData = config.sites?.[site.id] || {}
    const status = state.experienceScenario === 'protected' ? 'protected' : 'pending'
    const marker = L.marker(wetlandLatLng(site), { pane: 'habitatPane', icon: experienceSiteIcon(site, index, state.experienceWetlandId === site.id, status), interactive: false, keyboard: false })
    marker.addTo(habitatFocusGroup)
    if (state.experienceWetlandId === site.id) {
      L.circle(wetlandLatLng(site), { pane: 'habitatRoutePane', radius: 48000, color: birdColor(bird), weight: 1, opacity: .4, fillColor: birdColor(bird), fillOpacity: .07, interactive: false }).addTo(habitatFocusGroup)
    }
  })
  const routePosition = experienceRoutePosition(sites)
  if (routePosition) {
    experienceBirdMarker = L.marker(routePosition, { pane: 'habitatPane', icon: L.divIcon({ className: 'experience-bird-marker', iconSize: [30, 30], iconAnchor: [15, 15], html: `<span>✦</span>` }), interactive: false, keyboard: false }).addTo(habitatFocusGroup)
  }
  overlay?.classList.add('visible')
  if (overlay) overlay.innerHTML = `<span class="overlay-kicker">单一物种观察</span><strong>${escapeHtml(stage?.title || bird.name)}</strong><small>${escapeHtml(stage?.season || terms[state.termIndex])} · ${escapeHtml(stage?.region || '')}</small><em>${state.experienceScenario === 'protected' ? '保护停歇地情景' : '代表性叙事阶段'}</em>`
}

const migrationTermRecord = (record, termIndex = state.termIndex) => migrationPointsById.get(record?.birdId)?.terms?.[termIndex] || null
const migrationState = (record, termIndex = state.termIndex) => migrationTermRecord(record, termIndex)?.phase ?? 'absent'
const migrationStayType = (record, termIndex = state.termIndex) => migrationTermRecord(record, termIndex)?.stayType ?? null
const activeMigrationBirds = () => migratoryBirds.filter((record) => migrationTermRecord(record)?.presence === 'inside')
const migrationStateLabels = { arrival: '到达', stay: '停留', departure: '离开', absent: '流域外' }
const migrationStayTypeLabels = { stopover: '停歇', breeding: '繁殖', wintering: '越冬', resident: '留居' }
const ensembleRoleOrder = ['breeding', 'stopover', 'wintering', 'resident']
const ensembleRoleMeta = {
  breeding: { label: '繁殖关联', color: '#9b7650' },
  stopover: { label: '过境停歇', color: '#4b8583' },
  wintering: { label: '越冬关联', color: '#607fa1' },
  resident: { label: '常驻留居', color: '#6c8d76' },
}
const ensembleStatusMeta = {
  arrival: { label: '到达', color: '#b08a4e' },
  stopover: { label: '停歇', color: '#4b8583' },
  breeding: { label: '繁殖', color: '#9b7650' },
  resident: { label: '留居', color: '#6c8d76' },
  wintering: { label: '越冬', color: '#607fa1' },
  departure: { label: '离开', color: '#c76f55' },
}
const migrationRoleFor = (record) => {
  const role = migrationResearchById.get(record?.birdId)?.stayType
  return ensembleRoleMeta[role] ? role : 'stopover'
}
const ensembleStatusFor = (point) => {
  if (!point || point.presence !== 'inside') return null
  if (point.phase === 'stay' && point.stayType && ensembleStatusMeta[point.stayType]) return point.stayType
  return ensembleStatusMeta[point.phase] ? point.phase : null
}
const ensembleStatusCounts = (records) => {
  const counts = new Map()
  records.forEach((record) => {
    const status = ensembleStatusFor(migrationTermRecord(record))
    if (!status) return
    counts.set(status, (counts.get(status) || 0) + 1)
  })
  return [...counts.entries()]
    .sort((a, b) => Object.keys(ensembleStatusMeta).indexOf(a[0]) - Object.keys(ensembleStatusMeta).indexOf(b[0]))
    .map(([status, count]) => ({ status, count, ...ensembleStatusMeta[status] }))
}
const ensembleStatusSummary = (records) => ensembleStatusCounts(records).map(({ label, count }) => `${label} ${count}`).join(' · ')
const migrationDirectionAnchors = {
  north: [43.65, 109.5],
  northeast: [43.2, 119.3],
  east: [37.3, 119.6],
  southeast: [32.55, 118.8],
  south: [32.55, 109.5],
  southwest: [32.55, 95.8],
  west: [37.5, 90.5],
  northwest: [43.2, 91.2],
}
const migrationDirectionLabels = {
  north: '北方', northeast: '东北方', east: '东方', southeast: '东南方',
  south: '南方', southwest: '西南方', west: '西方', northwest: '西北方',
}
const migrationDirectionSources = {
  north: '西伯利亚·蒙古高原', northeast: '东北亚繁殖地群', east: '渤海湾·东部沿海', southeast: '东南沿海湿地群',
  south: '长江中下游·南方湿地', southwest: '青藏高原西南缘', west: '西部高原湿地群', northwest: '中亚·西北繁殖地群',
}
const migrationWetlandsFor = (record, termIndex = state.termIndex) => {
  const point = migrationTermRecord(record, termIndex)
  if (point?.wetlandId) {
    const wetland = wetlandsById.get(point.wetlandId)
    return wetland ? [wetland] : []
  }
  return birdWetlands(primaryBirdById.get(record?.birdId) || birdsById.get(record?.birdId))
    .map((id) => wetlandsById.get(id)).filter(Boolean)
}
const migrationRoutePoint = (a, b, ratio) => [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio]
// Group mode keeps its Leaflet objects alive between solar terms. Only their
// geometry, icon and opacity are updated, which leaves the map responsive while
// the 2-second choreography runs.
const ensemblePointLayers = new Map()
const ensemblePointLeaderLayers = new Map()
const ensembleTrailLayers = new Map()
const ensembleArrowLayers = new Map()
const ensembleArrowHitLayers = new Map()
const ensembleArrowHeadLayers = new Map()
const ensembleFlightBirdLayers = new Map()
const ensembleSeasonRouteLayers = new Map()
const ensembleSeasonRouteHitLayers = new Map()
const ensembleSeasonRoutePointLayers = new Map()
const ensembleArrowAnimationTimers = new Map()
const ensembleArrowAnimationFrames = new Map()
const ensembleFlightRuntimes = new Map()
const ensemblePointPositions = new Map()
const ensemblePointExitTimers = new Map()
const ensemblePointEnterTimers = new Map()
const ensemblePointPulseTimers = new Map()
let ensembleAnimationToken = 0
let ensembleHasRendered = false
let ensembleSceneKey = null
let ensembleTransitionState = null
let ensemblePlaybackTimer = null
let ensemblePlaybackToken = 0
let ensemblePlaybackDeadline = null
let ensemblePlaybackRemainingMs = null
const ensemblePausedWebAnimations = new Set()
const ENSEMBLE_FLIGHT_BATCH_SIZE = 6
const ENSEMBLE_FLIGHT_DURATION_MS = 2600
const ENSEMBLE_FLIGHT_STAGGER_MS = 180
const ENSEMBLE_FLIGHT_BATCH_GAP_MS = 620
const ENSEMBLE_FLIGHT_FEEDBACK_MS = 900
const ENSEMBLE_EMPTY_TERM_MS = 2400
const ensembleFlightBatchMeta = (eventIndex, eventCount) => {
  const batchStart = Math.floor(eventIndex / ENSEMBLE_FLIGHT_BATCH_SIZE) * ENSEMBLE_FLIGHT_BATCH_SIZE
  return {
    slot: eventIndex - batchStart,
    size: Math.min(ENSEMBLE_FLIGHT_BATCH_SIZE, eventCount - batchStart),
  }
}
const ensembleFlightDelayMs = (eventIndex) => {
  const batch = Math.floor(eventIndex / ENSEMBLE_FLIGHT_BATCH_SIZE)
  const slot = eventIndex % ENSEMBLE_FLIGHT_BATCH_SIZE
  const batchDuration = ENSEMBLE_FLIGHT_DURATION_MS
    + (ENSEMBLE_FLIGHT_BATCH_SIZE - 1) * ENSEMBLE_FLIGHT_STAGGER_MS
    + ENSEMBLE_FLIGHT_BATCH_GAP_MS
  return batch * batchDuration + slot * ENSEMBLE_FLIGHT_STAGGER_MS
}

const ensemblePointIcon = (records, wetlandName = '黄河流域节点', anchorOffset = [0, 0]) => {
  const representativeBirds = records
    .map((record) => primaryBirdById.get(record.birdId) || birdsById.get(record.birdId))
    .filter(Boolean)
  const imageItems = representativeBirds.slice(0, 3).map((bird, index) => {
    const imagePath = birdImagePath(bird, bird.defaultSex || 'default')
    return imagePath
      ? `<img src="${escapeHtml(imagePath)}" alt="" style="--stack-index:${index}" />`
      : '<i aria-hidden="true"></i>'
  }).join('') || '<i aria-hidden="true"></i>'
  const representativeNames = representativeBirds.slice(0, 3).map((bird) => bird.name).join('、')
  const ariaLabel = `${wetlandName}，${records.length} 种候鸟${representativeNames ? `，代表鸟类：${representativeNames}` : ''}`
  const [offsetX, offsetY] = anchorOffset
  return L.divIcon({
    className: 'ensemble-point-wrap',
    iconSize: [58, 52],
    // Keep the Leaflet coordinate at the real wetland while moving only the
    // visual hit area when nearby nodes would overlap on screen.
    iconAnchor: [29 - offsetX, 35 - offsetY],
    html: `<div class="ensemble-point-cluster" role="img" aria-label="${escapeHtml(ariaLabel)}"><span class="ensemble-point-thumbs" aria-hidden="true">${imageItems}</span><em class="ensemble-point-count">${records.length}</em></div>`,
  })
}

const ensemblePointScreenOffsets = (pointGroups) => {
  const mapSize = map.getSize()
  const minDistance = 72
  const edgePadding = 42
  const candidates = [...pointGroups.entries()]
    .map(([wetlandId, records]) => {
      const wetland = wetlandsById.get(wetlandId)
      const target = wetland ? wetlandLatLng(wetland) : null
      return target ? { wetlandId, records, target, pixel: map.latLngToContainerPoint(target) } : null
    })
    .filter(Boolean)
    .sort((a, b) => b.records.length - a.records.length || a.pixel.y - b.pixel.y || a.pixel.x - b.pixel.x)
  const placed = []
  const offsets = new Map()
  const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4, -Math.PI / 4]
  candidates.forEach((candidate) => {
    let selected = null
    for (let radius = 0; radius <= 168 && !selected; radius += radius === 0 ? 62 : 30) {
      const trials = radius === 0 ? [[0, 0]] : angles.map((angle) => [Math.cos(angle) * radius, Math.sin(angle) * radius])
      for (const [dx, dy] of trials) {
        const x = candidate.pixel.x + dx
        const y = candidate.pixel.y + dy
        if (x < edgePadding || x > mapSize.x - edgePadding || y < edgePadding || y > mapSize.y - edgePadding) continue
        if (placed.every((point) => Math.hypot(x - point.x, y - point.y) >= minDistance)) {
          selected = [Math.round(dx), Math.round(dy)]
          break
        }
      }
    }
    if (!selected) selected = [0, 0]
    const placedPixel = { x: candidate.pixel.x + selected[0], y: candidate.pixel.y + selected[1] }
    placed.push(placedPixel)
    offsets.set(candidate.wetlandId, selected)
  })
  return offsets
}

const ensemblePointTooltip = (wetlandName, records) => {
  const summary = ensembleStatusSummary(records) || '迁徙状态'
  return `<strong>${escapeHtml(wetlandName)}</strong><span>${records.length} 种候鸟</span><small>${escapeHtml(summary)}</small>`
}

const ensembleArrowGeometry = (start, end, direction, phase, lane = 0) => {
  const bend = migrationRoutePoint(start, end, .5)
  const deltaLat = end[0] - start[0]
  const deltaLng = end[1] - start[1]
  const length = Math.max(.001, Math.hypot(deltaLat, deltaLng))
  const seasonalSign = phase === 'arrival' ? 1 : -1
  const directionalSign = direction.includes('east') || direction === 'north' ? 1 : -1
  const curve = Math.min(1.35, Math.max(.5, length * .13)) * seasonalSign * directionalSign + lane * .22
  bend[0] += (-deltaLng / length) * curve
  bend[1] += (deltaLat / length) * curve
  const points = Array.from({ length: 64 }, (_, index) => {
    const ratio = index / 63
    const inverse = 1 - ratio
    return [
      inverse * inverse * start[0] + 2 * inverse * ratio * bend[0] + ratio * ratio * end[0],
      inverse * inverse * start[1] + 2 * inverse * ratio * bend[1] + ratio * ratio * end[1],
    ]
  })
  return { start, bend, end, points }
}
const ensembleBezierPoint = (geometry, ratio) => {
  const t = Math.max(0, Math.min(1, ratio))
  const inverse = 1 - t
  return [
    inverse * inverse * geometry.start[0] + 2 * inverse * t * geometry.bend[0] + t * t * geometry.end[0],
    inverse * inverse * geometry.start[1] + 2 * inverse * t * geometry.bend[1] + t * t * geometry.end[1],
  ]
}
const ensembleGrownArrowPoints = (geometry, ratio) => {
  const scaled = Math.max(0, Math.min(1, ratio)) * (geometry.points.length - 1)
  const completedIndex = Math.floor(scaled)
  const points = geometry.points.slice(0, completedIndex + 1)
  const livePoint = ensembleBezierPoint(geometry, ratio)
  if (completedIndex < geometry.points.length - 1) points.push(livePoint)
  else points[points.length - 1] = livePoint
  return points
}
const ensembleRibbonPolygon = (geometry, ratio) => {
  const progress = Math.max(.006, Math.min(1, ratio))
  const sampleCount = Math.max(4, Math.ceil(42 * progress))
  const samples = Array.from({ length: sampleCount }, (_, index) => {
    const localRatio = index / Math.max(1, sampleCount - 1)
    const routeRatio = progress * localRatio
    const latLng = ensembleBezierPoint(geometry, routeRatio)
    return { localRatio, point: map.latLngToLayerPoint(latLng) }
  })
  const left = []
  const right = []
  samples.forEach((sample, index) => {
    const previous = samples[Math.max(0, index - 1)].point
    const next = samples[Math.min(samples.length - 1, index + 1)].point
    const dx = next.x - previous.x
    const dy = next.y - previous.y
    const distance = Math.max(.001, Math.hypot(dx, dy))
    const width = index === samples.length - 1 ? 0 : 1.4 + 6.8 * Math.pow(1 - sample.localRatio, .58)
    const normalX = -dy / distance
    const normalY = dx / distance
    left.push(map.layerPointToLatLng(L.point(sample.point.x + normalX * width, sample.point.y + normalY * width)))
    right.push(map.layerPointToLatLng(L.point(sample.point.x - normalX * width, sample.point.y - normalY * width)))
  })
  return [...left, ...right.reverse()]
}

const migrationPointKey = (point) => {
  if (!point) return null
  if (point.wetlandId) return `wetland:${point.wetlandId}`
  return point.coordinates?.length === 2 ? `coordinates:${point.coordinates.join(',')}` : null
}
const migrationCoordinatesAt = (record, termIndex) => {
  const point = migrationTermRecord(record, termIndex)
  return point?.presence === 'inside' && point.coordinates
    ? [point.coordinates[1], point.coordinates[0]]
    : null
}
const migrationArrowEvent = (record) => {
  const point = migrationTermRecord(record)
  if (!point || !point.coordinates || !point.direction || !['arrival', 'departure'].includes(point.phase)) return null
  const current = [point.coordinates[1], point.coordinates[0]]
  const currentKey = migrationPointKey(point)
  if (point.phase === 'arrival') {
    const previous = state.termIndex > 0 ? migrationTermRecord(record, state.termIndex - 1) : null
    if (previous?.presence === 'inside' && migrationPointKey(previous) === currentKey) return null
    const previousPosition = state.termIndex > 0 ? migrationCoordinatesAt(record, state.termIndex - 1) : null
    return { phase: point.phase, direction: point.direction, start: previousPosition || migrationDirectionAnchors[point.direction], end: current }
  }
  const next = state.termIndex < terms.length - 1 ? migrationTermRecord(record, state.termIndex + 1) : null
  if (next?.presence === 'inside' && migrationPointKey(next) === currentKey) return null
  const nextPosition = state.termIndex < terms.length - 1 ? migrationCoordinatesAt(record, state.termIndex + 1) : null
  return { phase: point.phase, direction: point.direction, start: current, end: nextPosition || migrationDirectionAnchors[point.direction] }
}
const ensembleArrowHeadIcon = (color, angle = 0) => L.divIcon({
  className: 'ensemble-arrow-head-wrap',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
  html: `<span class="ensemble-arrow-head" aria-hidden="true" style="--arrow-color:${escapeHtml(color)};--arrow-angle:${angle.toFixed(1)}deg"></span>`,
})
const ensembleLocationAliases = [
  [/黄河湿地国家级自然保护区.*三门峡/, '三门峡湿地'],
  [/黄河三角洲国家级自然保护区/, '黄河三角洲'],
  [/河南长垣黄河滩/, '长垣黄河滩'],
  [/新乡黄河湿地/, '新乡黄河湿地'],
  [/民权黄河故道/, '民权故道湿地'],
  [/银川黄河外滩/, '银川黄河湿地'],
  [/包头黄河国家湿地/, '包头黄河湿地'],
  [/青铜峡库区湿地/, '青铜峡湿地'],
  [/东平湖国家级湿地/, '东平湖湿地'],
  [/白云湖国家重要湿地/, '白云湖湿地'],
  [/乌梁素海国际重要湿地/, '乌梁素海'],
  [/扎陵湖[—-]鄂陵湖/, '扎陵鄂陵湖'],
  [/兰州黄河湿地/, '兰州黄河湿地'],
  [/若尔盖高原湿地/, '若尔盖湿地'],
  [/隆宝滩湿地/, '隆宝滩湿地'],
  [/洽川黄河湿地/, '洽川黄河湿地'],
  [/江苏盐城/, '盐城'],
  [/江西鄱阳湖/, '鄱阳湖'],
  [/湖南洞庭湖/, '洞庭湖'],
  [/安徽升金湖/, '升金湖'],
  [/黑龙江扎龙/, '扎龙'],
  [/云南纳帕海/, '纳帕海'],
  [/西藏日喀则/, '日喀则'],
  [/黄河三角洲/, '黄河三角洲'],
  [/长江中下游/, '长江中下游'],
  [/黄河中下游/, '黄河中下游'],
  [/俄罗斯西伯利亚北部/, '西伯利亚北'],
  [/俄罗斯西伯利亚/, '西伯利亚'],
  [/俄罗斯远东/, '俄罗斯远东'],
  [/欧亚大陆北部/, '欧亚北部'],
]
const ensembleCompactLocation = (value, fallback = '代表区域') => {
  const source = String(value || fallback).replace(/\s+/g, '').trim()
  const alias = ensembleLocationAliases.find(([pattern]) => pattern.test(source))?.[1]
  if (alias) return alias
  const primary = (source.split(/[、；;，,\/]|(?:及|与|至)/).find(Boolean) || fallback)
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/(?:国际|国家|省级|国家级|自治区级)?重要/g, '')
    .replace(/国家级|省级|自治区级|鸟类/g, '')
    .replace(/国家湿地公园|湿地公园/g, '湿地')
    .replace(/自然保护区|保护区/g, '')
    .replace(/^(?:江苏|河南|山东|陕西|山西|河北|青海|四川|甘肃|宁夏|云南|贵州|江西|湖南|安徽|黑龙江|吉林|辽宁)(?=(?:盐城|长垣|新乡|鄱阳湖|洞庭湖|升金湖|扎龙|纳帕海|日喀则))/, '')
    .trim() || fallback
  return Array.from(primary).slice(0, 6).join('')
}
const ensembleNearbyPlace = (record, phase, termIndex = state.termIndex) => {
  const current = migrationTermRecord(record, termIndex)
  const currentKey = migrationPointKey(current)
  const step = phase === 'arrival' ? -1 : 1
  for (let index = termIndex + step; index >= 0 && index < terms.length; index += step) {
    const point = migrationTermRecord(record, index)
    if (!point) continue
    if (point.presence === 'outside' && (point.outsideRegion || point.locationName)) return point.outsideRegion || point.locationName
    if (point.presence === 'inside' && migrationPointKey(point) !== currentKey) return point.locationName
  }
  const research = migrationResearchById.get(record?.birdId)
  if (phase === 'arrival') return termIndex <= 11 ? research?.winteringArea : research?.breedingArea
  return termIndex <= 11 ? research?.breedingArea : research?.winteringArea
}
const ensembleFlightNarrative = (record, event, termIndex = state.termIndex) => {
  const point = migrationTermRecord(record, termIndex)
  const nearby = ensembleNearbyPlace(record, event.phase, termIndex) || migrationDirectionSources[event.direction]
  const current = point?.locationName || migrationDirectionSources[event.direction]
  const origin = event.phase === 'arrival' ? nearby : current
  const destination = event.phase === 'arrival' ? current : nearby
  return {
    origin,
    destination,
    originShort: ensembleCompactLocation(origin),
    destinationShort: ensembleCompactLocation(destination),
    purpose: ensemblePurposeLabel(record, event.phase, termIndex).replace(/^前往/, ''),
  }
}
const ensembleFlightFacing = (start, end) => {
  const startPoint = map.latLngToContainerPoint(start)
  const endPoint = map.latLngToContainerPoint(end)
  return endPoint.x < startPoint.x ? -1 : 1
}
const ensembleFlightLabelOffset = (geometry, slot, batchSize) => {
  const spacing = batchSize > 3 ? 56 : 92
  const centered = (slot - (batchSize - 1) / 2) * spacing
  const startPoint = map.latLngToContainerPoint(geometry.start)
  const endPoint = map.latLngToContainerPoint(geometry.end)
  const mapHeight = map.getSize().y
  const nearTop = Math.min(startPoint.y, endPoint.y) < 78
  const nearBottom = Math.max(startPoint.y, endPoint.y) > mapHeight - 78
  if (nearTop && nearBottom) return (startPoint.y + endPoint.y) / 2 < mapHeight / 2 ? slot * spacing : (slot - batchSize + 1) * spacing
  if (nearTop) return slot * spacing
  if (nearBottom) return (slot - batchSize + 1) * spacing
  return centered
}
const ensembleFlightBirdIcon = (bird, narrative, color, facing = 1, labelOffset = 0) => {
  const imagePath = birdImagePath(bird, bird?.defaultSex || 'default')
  const animatedImagePath = bird?.id ? `/assets/birds/migration-gif/${encodeURIComponent(bird.id)}.gif` : ''
  const image = imagePath
    ? `<img class="ensemble-flight-bird-static" src="${escapeHtml(imagePath)}" alt="" /><img class="ensemble-flight-bird-animated" src="${escapeHtml(animatedImagePath)}" alt="" aria-hidden="true" onerror="this.parentElement.classList.add('is-gif-failed')" />`
    : `<i aria-hidden="true" style="--bird-color:${escapeHtml(color)}"></i>`
  const purposeKey = Object.entries(migrationStayTypeLabels).find(([, label]) => label === narrative.purpose)?.[0] || 'stopover'
  const facingClass = facing < 0 ? 'is-facing-left' : 'is-facing-right'
  // The copy trails the bird instead of sitting in front of its flight path.
  const anchorX = facing < 0 ? 25 : 259
  return L.divIcon({
    className: 'ensemble-flight-bird-wrap',
    iconSize: [284, 82],
    iconAnchor: [anchorX, 41],
    html: `<div class="ensemble-flight-bird ${facingClass}" style="--bird-color:${escapeHtml(color)};--flight-facing:${facing};--flight-label-offset:${labelOffset}px"><span class="ensemble-flight-bird-visual">${image}</span><span class="ensemble-flight-copy purpose-${escapeHtml(purposeKey)}"><span class="ensemble-flight-copy-head"><strong>${escapeHtml(bird?.name || '候鸟')}</strong><em>${escapeHtml(narrative.purpose)}</em></span><span class="ensemble-flight-route"><span title="${escapeHtml(narrative.origin)}"><em>来源</em><b>${escapeHtml(narrative.originShort)}</b></span><i aria-hidden="true"></i><span title="${escapeHtml(narrative.destination)}"><em>去往</em><b>${escapeHtml(narrative.destinationShort)}</b></span></span></span></div>`,
  })
}
const setEnsembleFlightBirdMoving = (marker, moving) => {
  marker?.getElement?.()?.querySelector('.ensemble-flight-bird-visual')?.classList.toggle('is-moving', Boolean(moving) && !state.ensembleMotionPaused)
}
const updateEnsembleFlightLabelLayout = (marker) => {
  const copy = marker?.getElement?.()?.querySelector('.ensemble-flight-copy')
  const mapElement = map.getContainer()
  if (!copy || !mapElement) return
  const mapRect = mapElement.getBoundingClientRect()
  const copyRect = copy.getBoundingClientRect()
  const inset = 12
  const previousX = marker.__labelShiftX || 0
  const previousY = marker.__labelShiftY || 0
  const rawLeft = copyRect.left - previousX
  const rawRight = copyRect.right - previousX
  const rawTop = copyRect.top - previousY
  const rawBottom = copyRect.bottom - previousY
  let shiftX = 0
  let shiftY = 0
  if (rawLeft < mapRect.left + inset) shiftX = mapRect.left + inset - rawLeft
  else if (rawRight > mapRect.right - inset) shiftX = mapRect.right - inset - rawRight
  if (rawTop < mapRect.top + inset) shiftY = mapRect.top + inset - rawTop
  else if (rawBottom > mapRect.bottom - inset) shiftY = mapRect.bottom - inset - rawBottom

  const gap = 10
  const clampX = (value) => Math.max(mapRect.left + inset - rawLeft, Math.min(mapRect.right - inset - rawRight, value))
  const clampY = (value) => Math.max(mapRect.top + inset - rawTop, Math.min(mapRect.bottom - inset - rawBottom, value))
  const obstacles = [...document.querySelectorAll('.map-overlay-title, .map-tools, .map-compass, .scale-note, #ensemble-state-legend.visible, #ensemble-term-notice.is-active, .ensemble-flight-copy')]
    .filter((element) => {
      if (element === copy) return false
      const style = window.getComputedStyle(element)
      const markerStyle = element.closest('.ensemble-flight-bird-wrap') ? window.getComputedStyle(element.closest('.ensemble-flight-bird-wrap')) : null
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > .04 && (!markerStyle || Number(markerStyle.opacity || 1) > .04)
    })
    .map((element) => {
      const rect = element.getBoundingClientRect()
      return { left: rect.left - gap, right: rect.right + gap, top: rect.top - gap, bottom: rect.bottom + gap }
    })
  const boxAt = (x, y) => ({ left: rawLeft + x, right: rawRight + x, top: rawTop + y, bottom: rawBottom + y })
  const overlapArea = (box, obstacle) => Math.max(0, Math.min(box.right, obstacle.right) - Math.max(box.left, obstacle.left)) * Math.max(0, Math.min(box.bottom, obstacle.bottom) - Math.max(box.top, obstacle.top))
  const base = { x: clampX(shiftX), y: clampY(shiftY) }
  const candidates = [base]
  obstacles.forEach((obstacle) => {
    candidates.push(
      { x: clampX(obstacle.left - rawRight), y: base.y },
      { x: clampX(obstacle.right - rawLeft), y: base.y },
      { x: base.x, y: clampY(obstacle.top - rawBottom) },
      { x: base.x, y: clampY(obstacle.bottom - rawTop) },
    )
  })
  const best = candidates
    .map((candidate, index) => ({
      ...candidate,
      score: obstacles.reduce((sum, obstacle) => sum + overlapArea(boxAt(candidate.x, candidate.y), obstacle), 0) * 1000
        + Math.hypot(candidate.x - base.x, candidate.y - base.y)
        + index * .001,
    }))
    .sort((a, b) => a.score - b.score)[0]
  marker.__labelShiftX = Math.max(-420, Math.min(420, best.x))
  marker.__labelShiftY = Math.max(-260, Math.min(260, best.y))
  copy.style.setProperty('--flight-label-shift-x', `${marker.__labelShiftX}px`)
  copy.style.setProperty('--flight-label-shift-y', `${marker.__labelShiftY}px`)
}
const ensembleArrowAngle = (point, nextPoint) => {
  const start = map.latLngToContainerPoint(point)
  const end = map.latLngToContainerPoint(nextPoint)
  return Math.atan2(end.y - start.y, end.x - start.x) * 180 / Math.PI
}
const ensembleEdgeOffset = (point, direction, index, total) => {
  const spread = (index - (total - 1) / 2) * 0.08
  if (direction === 'north' || direction === 'south') return [point[0], point[1] + spread]
  if (direction === 'east' || direction === 'west') return [point[0] + spread, point[1]]
  return [point[0] + spread * .68, point[1] - spread * .42]
}

const ensembleEventKey = (record, phase, termIndex = state.termIndex) => `${termIndex}:${record?.birdId || ''}:${phase}`
const ensembleArrivalIsNew = (record, termIndex = state.termIndex) => {
  const point = migrationTermRecord(record, termIndex)
  if (point?.presence !== 'inside' || point.phase !== 'arrival') return false
  const previous = termIndex > 0 ? migrationTermRecord(record, termIndex - 1) : null
  return !(previous?.presence === 'inside' && migrationPointKey(previous) === migrationPointKey(point))
}
const ensemblePurposeStayType = (record, phase, termIndex = state.termIndex) => {
  const offsets = phase === 'arrival' ? [1, 2, 0, 3] : [1, 2, 3]
  for (const offset of offsets) {
    const index = phase === 'arrival' ? termIndex + offset : termIndex + offset
    if (index < 0 || index >= terms.length) continue
    const point = migrationTermRecord(record, index)
    if (point?.phase === 'stay' && point.stayType && point.stayType !== 'resident') return point.stayType
  }
  // A departure from a stopover in spring generally continues toward a
  // breeding range; the autumn leg continues toward a wintering range.
  if (phase === 'departure') return termIndex >= 3 && termIndex <= 11 ? 'breeding' : 'wintering'
  const profile = migrationResearchById.get(record?.birdId)
  if (profile?.stayType && profile.stayType !== 'resident') return profile.stayType
  return 'stopover'
}
const ensemblePurposeLabel = (record, phase, termIndex = state.termIndex) => {
  const stayType = ensemblePurposeStayType(record, phase, termIndex)
  return `前往${migrationStayTypeLabels[stayType] || '迁徙地'}`
}
const updateEnsembleArrowHeadHeading = (marker, point, nextPoint) => {
  const element = marker?.getElement?.()?.querySelector('.ensemble-arrow-head')
  if (!element || !point || !nextPoint) return
  element.style.setProperty('--arrow-angle', `${ensembleArrowAngle(point, nextPoint).toFixed(1)}deg`)
}
const triggerEnsemblePointPulse = (wetlandId) => {
  const layer = ensemblePointLayers.get(wetlandId)
  const element = layer?.getElement?.()?.querySelector('.ensemble-point-cluster')
  if (!element) return
  const oldTimer = ensemblePointPulseTimers.get(wetlandId)
  if (oldTimer) clearTimeout(oldTimer)
  element.classList.remove('is-arrival-complete')
  void element.offsetWidth
  element.classList.add('is-arrival-complete')
  const timer = window.setTimeout(() => {
    element.classList.remove('is-arrival-complete')
    ensemblePointPulseTimers.delete(wetlandId)
  }, 760)
  ensemblePointPulseTimers.set(wetlandId, timer)
}

const syncEnsemblePausedAnimations = (paused) => {
  const stage = document.querySelector('.map-stage')
  stage?.classList.toggle('ensemble-motion-paused', paused)
  if (!stage?.getAnimations) return
  if (paused) {
    stage.getAnimations({ subtree: true }).forEach((animation) => {
      if (animation.playState !== 'running') return
      animation.pause()
      ensemblePausedWebAnimations.add(animation)
    })
    return
  }
  ensemblePausedWebAnimations.forEach((animation) => {
    if (animation.playState === 'paused') animation.play()
  })
  ensemblePausedWebAnimations.clear()
}
const stopEnsembleFlightRuntimeFrame = (runtime) => {
  if (!runtime?.frame) return
  window.cancelAnimationFrame(runtime.frame)
  ensembleArrowAnimationFrames.delete(runtime.key)
  runtime.frame = null
  runtime.lastTimestamp = null
}
const runEnsembleFlightRuntime = (runtime) => {
  if (!runtime || runtime.finished || runtime.frame || state.ensembleMotionPaused) return
  const tick = (now) => {
    runtime.frame = null
    ensembleArrowAnimationFrames.delete(runtime.key)
    if (runtime.token !== ensembleAnimationToken || runtime.finished || !runtime.isMounted()) return
    if (state.ensembleMotionPaused) {
      runtime.lastTimestamp = null
      return
    }
    const delta = runtime.lastTimestamp === null ? 0 : Math.min(48, Math.max(0, now - runtime.lastTimestamp))
    runtime.lastTimestamp = now
    let activeDelta = delta
    if (runtime.delayRemaining > 0) {
      const delayStep = Math.min(runtime.delayRemaining, activeDelta)
      runtime.delayRemaining -= delayStep
      activeDelta -= delayStep
    }
    if (runtime.delayRemaining <= 0) {
      if (!runtime.started) {
        runtime.started = true
        runtime.onStart()
      }
      runtime.elapsed = Math.min(runtime.duration, runtime.elapsed + activeDelta)
      const progress = runtime.duration ? runtime.elapsed / runtime.duration : 1
      runtime.onProgress(progress)
      if (progress >= 1) {
        runtime.finished = true
        runtime.onComplete()
        return
      }
    }
    runtime.frame = window.requestAnimationFrame(tick)
    ensembleArrowAnimationFrames.set(runtime.key, runtime.frame)
  }
  runtime.frame = window.requestAnimationFrame(tick)
  ensembleArrowAnimationFrames.set(runtime.key, runtime.frame)
}
const clearEnsembleFlightRuntime = (key) => {
  const runtime = ensembleFlightRuntimes.get(key)
  stopEnsembleFlightRuntimeFrame(runtime)
  ensembleFlightRuntimes.delete(key)
}
const setEnsembleMotionPaused = (paused, { preservePlayback = true } = {}) => {
  state.ensembleMotionPaused = paused
  syncEnsemblePausedAnimations(paused)
  ensembleFlightRuntimes.forEach((runtime) => setEnsembleFlightBirdMoving(runtime.flightBird, runtime.started && !runtime.finished && !paused))
  if (paused) {
    map.stop()
    ensembleFlightRuntimes.forEach(stopEnsembleFlightRuntimeFrame)
    cancelEnsemblePlayback({ preserveRemaining: preservePlayback })
  } else {
    ensembleFlightRuntimes.forEach(runEnsembleFlightRuntime)
  }
  document.querySelector('.shell')?.classList.toggle('ensemble-observation-paused', paused)
}
const focusEnsembleRosterRow = (birdId) => {
  if (!birdId) return
  window.requestAnimationFrame(() => {
    const row = document.querySelector(`#ensemble-roster [data-ensemble-bird="${CSS.escape(birdId)}"]`)
    if (!row) return
    row.classList.remove('attention')
    void row.offsetWidth
    row.classList.add('attention')
    row.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
}
const observeEnsembleFlight = (record) => {
  if (!record) return
  state.playing = false
  state.ensembleFocusBirdId = record.birdId
  state.ensembleContext = null
  setEnsembleMotionPaused(true)
  syncTermPlaybackButton()
  renderEnsemblePanel()
  renderMigrationEnsemble()
  focusEnsembleRosterRow(record.birdId)
}
const showEnsembleTermNotice = (previousIndex, nextIndex) => {
  if (previousIndex === nextIndex || state.view !== 'solar' || state.migrationMode !== 'group') return
  const notice = document.querySelector('#ensemble-term-notice')
  const name = document.querySelector('#ensemble-term-notice-name')
  const meta = document.querySelector('#ensemble-term-notice-meta')
  const season = document.querySelector('#ensemble-term-notice-season')
  const sequence = document.querySelector('#ensemble-term-notice-sequence')
  if (!notice || !name || !meta || !season || !sequence) return
  const calendar = termDate(nextIndex)
  const monthDay = calendar.gregorian?.slice(5)?.replace('-', ' 月 ') ?? ''
  const seasonIndex = Math.floor(nextIndex / 6)
  const seasonLabel = ['春季', '夏季', '秋季', '冬季'][seasonIndex] ?? '节气'
  name.textContent = terms[nextIndex]
  season.textContent = seasonLabel
  sequence.textContent = `${String(nextIndex + 1).padStart(2, '0')} / 24`
  meta.textContent = `${monthDay ? `${monthDay} 日${calendar.lunar ? ' · ' : ''}` : ''}${calendar.lunar}`
  notice.dataset.season = ['spring', 'summer', 'autumn', 'winter'][seasonIndex] ?? 'spring'
  notice.setAttribute('aria-label', `${seasonLabel}，${terms[nextIndex]}，${meta.textContent}`)
  notice.classList.remove('is-active')
  void notice.offsetWidth
  notice.classList.add('is-active')
  notice.setAttribute('aria-hidden', 'false')
  notice.onanimationend = (event) => {
    if (event.target !== notice || !event.animationName.startsWith('ensemble-term-change')) return
    notice.classList.remove('is-active')
    notice.setAttribute('aria-hidden', 'true')
    notice.onanimationend = null
  }
}

function openEnsembleContext(context) {
  const contextKey = context.type === 'point'
    ? `point:${context.wetlandId || context.point?.wetlandId || context.point?.locationName || ''}`
    : `arrow:${context.phase}:${context.direction}:${(context.records || []).map((record) => record.birdId).sort().join(',')}`
  const currentKey = state.ensembleContext
    ? (state.ensembleContext.type === 'point'
      ? `point:${state.ensembleContext.wetlandId || state.ensembleContext.point?.wetlandId || state.ensembleContext.point?.locationName || ''}`
      : `arrow:${state.ensembleContext.phase}:${state.ensembleContext.direction}:${(state.ensembleContext.records || []).map((record) => record.birdId).sort().join(',')}`)
    : null
  if (contextKey === currentKey) {
    closeEnsembleContext()
    return
  }
  state.ensembleContext = context
  renderEnsembleContext()
}

function closeEnsembleContext() {
  state.ensembleContext = null
  state.ensembleFocusBirdId = null
  renderEnsemblePanel()
  renderMarkers()
}

function renderEnsembleContext() {
  const drawer = document.querySelector('#ensemble-context-drawer')
  const context = state.ensembleContext
  if (!drawer) return
  if (!context) {
    drawer.classList.remove('visible')
    drawer.setAttribute('aria-hidden', 'true')
    drawer.innerHTML = ''
    return
  }
  const records = context.records || []
  const point = context.point || migrationTermRecord(records[0])
  const isPoint = context.type === 'point'
  const title = isPoint ? point?.locationName || '黄河流域节点' : `${context.phase === 'arrival' ? '进入' : '离开'} · ${migrationDirectionLabels[context.direction] || '迁徙方向'}`
  const subtitle = isPoint
    ? `${records.length} 种候鸟在${terms[state.termIndex]}关联此节点`
    : `${records.length} 种候鸟 · ${migrationDirectionSources[context.direction] || '流域外迁徙网络'}`
  const outside = [...new Set(records.flatMap((record) => {
    const neighbor = context.phase === 'arrival' ? migrationTermRecord(record, Math.max(0, state.termIndex - 1)) : migrationTermRecord(record, Math.min(terms.length - 1, state.termIndex + 1))
    return neighbor?.outsideRegion ? [neighbor.outsideRegion] : []
  }))]
  const rows = records.map((record) => {
    const term = migrationTermRecord(record)
    const bird = primaryBirdById.get(record.birdId) || birdsById.get(record.birdId)
    const color = birdColor(bird)
    const stateLabel = migrationStateLabels[term?.phase || 'absent']
    const subLabel = term?.stayType ? ` · ${migrationStayTypeLabels[term.stayType]}` : ''
    return `<button type="button" class="ensemble-context-bird" data-context-bird="${escapeHtml(record.birdId)}" style="--bird-color:${color}"><span><strong>${escapeHtml(record.name)}</strong><small>${escapeHtml(stateLabel + subLabel)} · ${escapeHtml(term?.locationName || term?.outsideRegion || '')}</small></span><i>↗</i></button>`
  }).join('')
  const source = migrationResearchById.get(records[0]?.birdId)?.sources?.[0]
  drawer.classList.add('visible')
  drawer.setAttribute('aria-hidden', 'false')
    drawer.innerHTML = `<div class="ensemble-context-head"><span><small>${escapeHtml(terms[state.termIndex])} · 群像节点</small><strong>${escapeHtml(title)}</strong><em>${escapeHtml(subtitle)}</em></span><button type="button" id="close-ensemble-context" aria-label="关闭群像详情">×</button></div>${outside.length ? `<p class="ensemble-context-outside"><b>流域外关联</b>${escapeHtml(outside.join('；'))}</p>` : ''}<div class="ensemble-context-list">${rows}</div><p class="ensemble-context-note">${source?.url ? ` <a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">查看资料来源 ↗</a>` : '资料来源见数据来源面板。'}</p>`
  drawer.querySelector('#close-ensemble-context')?.addEventListener('click', closeEnsembleContext)
  drawer.querySelectorAll('[data-context-bird]').forEach((button) => button.addEventListener('click', () => selectEnsembleBird(button.dataset.contextBird)))
}


const ensembleRouteRoleLabels = { wintering: '越冬地', stopover: '停歇地', breeding: '繁殖地' }
const ensembleConfidenceLabels = { high: '高', medium: '中', low: '低' }
const ensembleRoutePath = (route) => (route?.points ?? []).map((point) => point.name).join(' → ')
const ensembleRouteSourceLabel = (route) => (route?.sourceGroups ?? []).map((group) => group === 'birdlife' ? 'BirdLife' : group === 'gbif' ? 'GBIF' : group).join(' + ')
const ensembleRouteSummaryMarkup = (record) => {
  const routes = migrationRoutesByBirdId.get(record?.birdId) ?? []
  if (!routes.length) return ''
  const rows = ['spring', 'autumn'].map((season) => {
    const route = routes.find((item) => item.season === season)
    if (!route) return ''
    return '<div class="ensemble-route-summary-row season-' + season + '"><span><i></i>' + migrationRouteSeasonLabels[season] + '代表性路线</span><b>' + escapeHtml(ensembleRoutePath(route)) + '</b><small>约 ' + route.distanceKm.toLocaleString('zh-CN') + ' km · ' + escapeHtml(ensembleRouteSourceLabel(route)) + ' · 置信度' + (ensembleConfidenceLabels[route.confidence] || '中') + '</small></div>'
  }).join('')
  return '<div class="ensemble-route-summary"><p><strong>迁徙路线摘要</strong><small>物种层面季节性连接</small></p>' + rows + '<em>路线用于表达季节方向与流域节点关系，不是单只个体 GPS 航迹。</em></div>'
}
const ensembleRouteTooltip = (route) => '<strong>' + escapeHtml(route.birdName) + ' · ' + migrationRouteSeasonLabels[route.season] + '代表性路线</strong><span>' + escapeHtml(ensembleRoutePath(route)) + '</span><small>约 ' + route.distanceKm.toLocaleString('zh-CN') + ' km · ' + escapeHtml(ensembleRouteSourceLabel(route)) + ' · 置信度' + (ensembleConfidenceLabels[route.confidence] || '中') + '<br/>代表性季节连接，不是 GPS 航迹</small>'
const clearEnsembleSeasonRouteLayers = () => {
  ensembleSeasonRouteLayers.forEach((layer) => layer.remove())
  ensembleSeasonRouteHitLayers.forEach((layer) => layer.remove())
  ensembleSeasonRoutePointLayers.forEach((layer) => layer.remove())
  ensembleSeasonRouteLayers.clear()
  ensembleSeasonRouteHitLayers.clear()
  ensembleSeasonRoutePointLayers.clear()
}
function renderEnsembleSeasonRouteLayers() {
  const filter = state.ensembleFilter || 'all'
  const filteredBirdIds = new Set(migratoryBirds.filter((record) => {
    const point = migrationTermRecord(record)
    if (filter === 'inside') return point?.presence === 'inside'
    if (filter === 'moving') return ['arrival', 'departure'].includes(point?.phase)
    if (filter === 'staying') return point?.phase === 'stay'
    return true
  }).map((record) => record.birdId))
  const focusId = state.ensembleFocusBirdId
  const desiredRoutes = new Set()
  migrationRouteRecords.forEach((route) => {
    if (!focusId || route.birdId !== focusId) return
    const record = migrationBirdById.get(route.birdId)
    if (!record) return
    const bird = primaryBirdById.get(route.birdId) || birdsById.get(route.birdId)
    const color = birdColor(bird)
    const opacity = .94
    const weight = 3.3
    const dashArray = route.season === 'autumn' ? '9 7' : null
    const latlngs = route.points.map((point) => [point.coordinates[1], point.coordinates[0]])
    const key = route.id
    desiredRoutes.add(key)
    let layer = ensembleSeasonRouteLayers.get(key)
    if (!layer) {
      layer = L.polyline(latlngs, { pane: 'ensembleSeasonRoutePane', color, weight, opacity, dashArray, lineCap: 'round', lineJoin: 'round', interactive: false, bubblingMouseEvents: true, className: 'ensemble-season-route season-' + route.season }).addTo(migrationRouteGroup)
      ensembleSeasonRouteLayers.set(key, layer)
    } else {
      layer.setLatLngs(latlngs)
    }
    layer.setStyle({ color, weight, opacity, dashArray })
    let hitLayer = ensembleSeasonRouteHitLayers.get(key)
    if (!hitLayer) {
      hitLayer = L.polyline(latlngs, { pane: 'ensembleSeasonRoutePane', color: '#000', weight: 22, opacity: 0, lineCap: 'round', interactive: true, bubblingMouseEvents: true, className: 'ensemble-season-route-hit' }).addTo(migrationRouteGroup)
      hitLayer.on('click', () => selectEnsembleBird(route.birdId))
      hitLayer.bindTooltip(ensembleRouteTooltip(route), { sticky: true, direction: 'top', opacity: .98, className: 'ensemble-season-route-tooltip' })
      ensembleSeasonRouteHitLayers.set(key, hitLayer)
    } else {
      hitLayer.setLatLngs(latlngs)
      hitLayer.setStyle({ weight: 22 })
      hitLayer.setTooltipContent(ensembleRouteTooltip(route))
    }
  })
  ensembleSeasonRouteLayers.forEach((layer, key) => { if (!desiredRoutes.has(key)) { layer.remove(); ensembleSeasonRouteLayers.delete(key) } })
  ensembleSeasonRouteHitLayers.forEach((layer, key) => { if (!desiredRoutes.has(key)) { layer.remove(); ensembleSeasonRouteHitLayers.delete(key) } })
  const desiredNodes = new Set()
  if (focusId) {
    migrationRouteRecords.filter((route) => route.birdId === focusId).forEach((route) => {
      route.points.forEach((point) => {
        const key = focusId + ':' + point.role + ':' + point.coordinates.join(',')
        if (desiredNodes.has(key)) return
        desiredNodes.add(key)
        const latlng = [point.coordinates[1], point.coordinates[0]]
        const roleColor = point.role === 'wintering' ? '#607fa1' : point.role === 'breeding' ? '#9b7650' : '#4b8583'
        let node = ensembleSeasonRoutePointLayers.get(key)
        if (!node) {
          node = L.circleMarker(latlng, { pane: 'migrationBirdPane', radius: point.role === 'stopover' ? 5.4 : 4.6, color: 'rgba(251,249,242,.96)', weight: 1.5, fillColor: roleColor, fillOpacity: .96, className: 'ensemble-season-route-node role-' + point.role }).addTo(migrationBirdGroup)
          node.on('click', () => selectEnsembleBird(focusId))
          node.bindTooltip('<strong>' + ensembleRouteRoleLabels[point.role] + '</strong> ' + escapeHtml(point.name) + '<small>代表性路线节点 · ' + (point.inBasin ? '黄河流域内' : '流域外') + '</small>', { direction: 'top', opacity: .98, className: 'ensemble-season-route-tooltip' })
          ensembleSeasonRoutePointLayers.set(key, node)
        }
        node.setLatLng(latlng)
      })
    })
  }
  ensembleSeasonRoutePointLayers.forEach((layer, key) => { if (!desiredNodes.has(key)) { layer.remove(); ensembleSeasonRoutePointLayers.delete(key) } })
  const ledger = document.querySelector('#ensemble-route-count')
  if (ledger) {
    const focusRecord = focusId ? migrationBirdById.get(focusId) : null
    const focusedRouteCount = focusId ? migrationRouteRecords.filter((route) => route.birdId === focusId).length : 0
    const text = focusRecord
      ? focusRecord.name + ' · ' + focusedRouteCount + ' 条代表性路线'
      : filteredBirdIds.size + ' 种 · ' + migrationRouteRecords.length + ' 条 · 选中显示'
    ledger.textContent = text
    ledger.title = text
  }
}
function renderMigrationEnsemble() {
  const overlay = document.querySelector('#migration-ensemble-overlay')
  const stateLegend = document.querySelector('#ensemble-state-legend')
  const active = state.view === 'solar' && state.migrationMode === 'group'
  if (!active) {
    overlay?.classList.remove('visible')
    stateLegend?.classList.remove('visible')
    ensembleAnimationToken += 1
    ensemblePointExitTimers.forEach((entry) => clearTimeout(entry.timer))
    ensemblePointPulseTimers.forEach((timer) => clearTimeout(timer))
    ensembleArrowAnimationTimers.forEach((timer) => clearTimeout(timer))
    ensembleArrowAnimationFrames.forEach((frame) => cancelAnimationFrame(frame))
    ensembleFlightRuntimes.forEach(stopEnsembleFlightRuntimeFrame)
    ensemblePointExitTimers.clear(); ensemblePointPulseTimers.clear(); ensemblePointEnterTimers.forEach((timer) => clearTimeout(timer)); ensemblePointEnterTimers.clear()
    ensemblePointLayers.forEach((layer) => layer.remove())
    ensemblePointLeaderLayers.forEach((layer) => layer.remove())
    ensembleTrailLayers.forEach((layer) => layer.remove())
    ensembleArrowLayers.forEach((layer) => layer.remove())
    ensembleArrowHitLayers.forEach((layer) => layer.remove())
    ensembleArrowHeadLayers.forEach((layer) => layer.remove())
    ensembleFlightBirdLayers.forEach((layer) => layer.remove())
    clearEnsembleSeasonRouteLayers()
    ensemblePointLayers.clear(); ensemblePointLeaderLayers.clear(); ensembleTrailLayers.clear(); ensembleArrowLayers.clear(); ensembleArrowHitLayers.clear(); ensembleArrowHeadLayers.clear(); ensembleFlightBirdLayers.clear(); ensembleArrowAnimationTimers.clear(); ensembleArrowAnimationFrames.clear(); ensembleFlightRuntimes.clear(); ensemblePointPositions.clear()
    ensembleHasRendered = false
    ensembleSceneKey = null
    ensembleTransitionState = null
    renderEnsembleContext()
    return
  }
  const focused = state.ensembleFocusBirdId ? migrationBirdById.get(state.ensembleFocusBirdId) : null
  const visible = activeMigrationBirds()
  const sceneKey = `${state.termIndex}`
  if (sceneKey !== ensembleSceneKey) {
    ensembleAnimationToken += 1
    ensembleArrowAnimationTimers.forEach((timer) => clearTimeout(timer))
    ensembleArrowAnimationFrames.forEach((frame) => cancelAnimationFrame(frame))
    ensembleFlightRuntimes.forEach(stopEnsembleFlightRuntimeFrame)
    ensembleArrowAnimationTimers.clear(); ensembleArrowAnimationFrames.clear(); ensembleFlightRuntimes.clear()
    ensembleSceneKey = sceneKey
    ensembleTransitionState = { key: sceneKey, completedArrivals: new Set(), completedDepartures: new Set() }
  }
  const token = ensembleAnimationToken
  const transition = ensembleTransitionState || { completedArrivals: new Set(), completedDepartures: new Set() }
  const arrowEvents = visible
    .map((record) => ({ record, event: migrationArrowEvent(record) }))
    .filter(({ event }) => event && migrationDirectionAnchors[event.direction])
  const eventByBird = new Map(arrowEvents.map(({ record, event }) => [record.birdId, event]))
  const displayRecords = visible.filter((record) => {
    const point = migrationTermRecord(record)
    if (point?.presence !== 'inside' || !point.wetlandId || !point.coordinates) return false
    const event = eventByBird.get(record.birdId)
    const key = event ? ensembleEventKey(record, event.phase) : null
    if (event?.phase === 'arrival' && ensembleArrivalIsNew(record) && !transition.completedArrivals.has(key)) return false
    if (event?.phase === 'departure' && transition.completedDepartures.has(key)) return false
    return true
  })
  const pointGroups = new Map()
  displayRecords.forEach((record) => {
    const point = migrationTermRecord(record)
    if (!pointGroups.has(point.wetlandId)) pointGroups.set(point.wetlandId, [])
    pointGroups.get(point.wetlandId).push(record)
  })
  const pointOffsets = ensemblePointScreenOffsets(pointGroups)
  const desiredLeaderKeys = new Set()
  const nextPointKeys = new Set(pointGroups.keys())
  ensemblePointExitTimers.forEach((entry, key) => {
    clearTimeout(entry.timer)
    if (nextPointKeys.has(key)) entry.layer.setOpacity(1)
    else {
      entry.layer.remove(); ensemblePointLayers.delete(key); ensemblePointLeaderLayers.get(key)?.remove(); ensemblePointLeaderLayers.delete(key); ensemblePointPositions.delete(key)
    }
    ensemblePointExitTimers.delete(key)
  })
  ensemblePointLayers.forEach((layer, key) => {
    if (nextPointKeys.has(key)) return
    const timer = window.setTimeout(() => {
      if (token !== ensembleAnimationToken) return
      layer.remove(); ensemblePointLayers.delete(key); ensemblePointLeaderLayers.get(key)?.remove(); ensemblePointLeaderLayers.delete(key); ensemblePointPositions.delete(key); ensemblePointExitTimers.delete(key)
    }, 420)
    ensemblePointExitTimers.set(key, { layer, timer })
    window.requestAnimationFrame(() => { if (token === ensembleAnimationToken) layer.setOpacity(0) })
  })
  pointGroups.forEach((records, wetlandId) => {
    const wetland = wetlandsById.get(wetlandId)
    if (!wetland) return
    const target = wetlandLatLng(wetland)
    const offset = pointOffsets.get(wetlandId) || [0, 0]
    const targetPixel = map.latLngToContainerPoint(target)
    const displayPoint = map.containerPointToLatLng(L.point(targetPixel.x + offset[0], targetPixel.y + offset[1]))
    let layer = ensemblePointLayers.get(wetlandId)
    if (!layer) {
      const wetlandName = wetland.name || '群像节点'
      layer = L.marker(target, { pane: 'migrationBirdPane', icon: ensemblePointIcon(records, wetlandName, offset), title: `${wetlandName} · ${records.length} 种`, keyboard: true, opacity: 1 }).addTo(migrationBirdGroup)
      layer.bindTooltip(ensemblePointTooltip(wetlandName, records), { direction: 'top', offset: [offset[0], offset[1] - 38], opacity: .98, className: 'ensemble-point-tooltip' })
      layer.on('click', () => openEnsembleContext({ type: 'point', wetlandId, point: migrationTermRecord(layer.__records?.[0]), records: layer.__records || [] }))
      ensemblePointLayers.set(wetlandId, layer)
    }
    const pendingExit = ensemblePointExitTimers.get(wetlandId)
    if (pendingExit) { clearTimeout(pendingExit.timer); ensemblePointExitTimers.delete(wetlandId); layer.setOpacity(1) }
    layer.__records = records
    const wetlandName = wetland.name || '群像节点'
    layer.setIcon(ensemblePointIcon(records, wetlandName, offset))
    layer.setTooltipContent(ensemblePointTooltip(wetlandName, records))
    if (layer.getTooltip()) { layer.getTooltip().options.offset = L.point(offset[0], offset[1] - 38); if (layer.isTooltipOpen?.()) layer.getTooltip().update() }
    if (Math.hypot(offset[0], offset[1]) > 8) {
      desiredLeaderKeys.add(wetlandId)
      let leader = ensemblePointLeaderLayers.get(wetlandId)
      if (!leader) { leader = L.polyline([target, displayPoint], { pane: 'migrationRoutePane', color: '#4b8583', weight: 1, opacity: .34, dashArray: '2 4', lineCap: 'round', interactive: false, className: 'ensemble-point-leader' }).addTo(migrationRouteGroup); ensemblePointLeaderLayers.set(wetlandId, leader) }
      else leader.setLatLngs([target, displayPoint])
    } else if (ensemblePointLeaderLayers.has(wetlandId)) { ensemblePointLeaderLayers.get(wetlandId).remove(); ensemblePointLeaderLayers.delete(wetlandId) }
    const from = ensemblePointPositions.get(wetlandId)
    ensemblePointPositions.set(wetlandId, target)
    if (!from || Math.hypot(from[0] - target[0], from[1] - target[1]) < .0001) { layer.setLatLng(target); return }
    let elapsed = 0
    let lastTimestamp = null
    const animatePoint = (now) => {
      if (token !== ensembleAnimationToken) return
      if (state.ensembleMotionPaused) {
        lastTimestamp = null
        requestAnimationFrame(animatePoint)
        return
      }
      if (lastTimestamp !== null) elapsed += Math.min(48, Math.max(0, now - lastTimestamp))
      lastTimestamp = now
      const progress = Math.min(1, elapsed / 900)
      const eased = 1 - Math.pow(1 - progress, 3)
      layer.setLatLng(interpolateLatLng(from, target, eased))
      if (progress < 1) requestAnimationFrame(animatePoint)
    }
    requestAnimationFrame(animatePoint)
  })
  ensemblePointLeaderLayers.forEach((layer, key) => { if (!desiredLeaderKeys.has(key)) { layer.remove(); ensemblePointLeaderLayers.delete(key) } })

  const desiredTrailKeys = new Set()
  const trailRecords = focused ? displayRecords.filter((record) => record.birdId === focused.birdId) : []
  trailRecords.forEach((record) => {
    const positions = []
    for (let index = Math.max(0, state.termIndex - 3); index <= state.termIndex; index += 1) {
      const point = migrationTermRecord(record, index)
      if (point?.presence === 'inside' && point.coordinates) positions.push([point.coordinates[1], point.coordinates[0]])
    }
    if (positions.length < 2) return
    const key = record.birdId
    desiredTrailKeys.add(key)
    const bird = primaryBirdById.get(record.birdId) || birdsById.get(record.birdId)
    const isHighlighted = !focused || focused.birdId === record.birdId
    let trail = ensembleTrailLayers.get(key)
    if (!trail) { trail = L.polyline(positions, { pane: 'migrationRoutePane', color: birdColor(bird), weight: isHighlighted && focused ? 2.6 : 1.4, opacity: isHighlighted ? (focused ? .72 : .24) : .08, dashArray: isHighlighted && focused ? '4 5' : '2 7', lineCap: 'round', interactive: false, className: 'ensemble-point-trail' }).addTo(migrationRouteGroup); ensembleTrailLayers.set(key, trail) }
    trail.setLatLngs(positions); trail.setStyle({ opacity: isHighlighted ? (focused ? .72 : .24) : .08, weight: isHighlighted && focused ? 2.6 : 1.4 })
  })
  ensembleTrailLayers.forEach((layer, key) => { if (!desiredTrailKeys.has(key)) { layer.remove(); ensembleTrailLayers.delete(key) } })

  renderEnsembleSeasonRouteLayers()
  const desiredArrowKeys = new Set(arrowEvents.map(({ record, event }) => ensembleEventKey(record, event.phase)))
  ensembleArrowLayers.forEach((layer, key) => {
    if (desiredArrowKeys.has(key)) return
    layer.remove(); ensembleArrowLayers.delete(key); ensembleArrowHitLayers.get(key)?.remove(); ensembleArrowHitLayers.delete(key); ensembleArrowHeadLayers.get(key)?.remove(); ensembleArrowHeadLayers.delete(key); ensembleFlightBirdLayers.get(key)?.remove(); ensembleFlightBirdLayers.delete(key)
    clearEnsembleFlightRuntime(key)
    const timer = ensembleArrowAnimationTimers.get(key); if (timer) clearTimeout(timer); ensembleArrowAnimationTimers.delete(key)
    const frame = ensembleArrowAnimationFrames.get(key); if (frame) cancelAnimationFrame(frame); ensembleArrowAnimationFrames.delete(key)
  })
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const completeArrowEvent = ({ key, record, event, arrow, head, flightBird, geometry }) => {
    if (token !== ensembleAnimationToken || arrow.__eventCommitted) return
    arrow.__eventCommitted = true; arrow.__animationDone = true
    if (event.phase === 'arrival') transition.completedArrivals.add(key)
    else transition.completedDepartures.add(key)
    if (flightBird) flightBird.__visible = false
    flightBird?.setOpacity(0)
    window.setTimeout(() => {
      if (token !== ensembleAnimationToken) return
      renderMigrationEnsemble()
      if (event.phase === 'arrival' && event.end && migrationTermRecord(record)?.wetlandId) triggerEnsemblePointPulse(migrationTermRecord(record).wetlandId)
    }, 0)
  }
  arrowEvents.forEach(({ record, event }, eventIndex) => {
    const key = ensembleEventKey(record, event.phase)
    const batchMeta = ensembleFlightBatchMeta(eventIndex, arrowEvents.length)
    const start = event.phase === 'arrival' ? ensembleEdgeOffset(event.start, event.direction, eventIndex, arrowEvents.length) : event.start
    const end = event.phase === 'departure' ? ensembleEdgeOffset(event.end, event.direction, eventIndex, arrowEvents.length) : event.end
    const lane = batchMeta.slot - (batchMeta.size - 1) / 2
    const geometry = ensembleArrowGeometry(start, end, event.direction, event.phase, lane)
    const bird = primaryBirdById.get(record.birdId) || birdsById.get(record.birdId)
    const color = birdColor(bird)
    const narrative = ensembleFlightNarrative(record, event)
    const facing = ensembleFlightFacing(start, end)
    const labelOffset = ensembleFlightLabelOffset(geometry, batchMeta.slot, batchMeta.size)
    const description = `${record.name} · 来源：${narrative.origin} · 去往：${narrative.destination} · ${narrative.purpose}`
    const isHighlighted = () => !state.ensembleFocusBirdId || state.ensembleFocusBirdId === record.birdId
    const activeRibbonOpacity = () => isHighlighted() ? .7 : .11
    const restingRibbonOpacity = () => isHighlighted() ? (state.ensembleFocusBirdId ? .58 : .3) : .07
    const activeBirdOpacity = () => isHighlighted() ? 1 : .24
    let arrow = ensembleArrowLayers.get(key)
    const isNewArrow = !arrow
    if (!arrow) {
      arrow = L.polygon(ensembleRibbonPolygon(geometry, .006), { pane: 'migrationRoutePane', stroke: false, fill: true, fillColor: color, fillOpacity: 0, bubblingMouseEvents: false, interactive: false, className: `ensemble-flight-arrow phase-${event.phase}` }).addTo(migrationRouteGroup)
      ensembleArrowLayers.set(key, arrow)
    }
    arrow.__records = [record]; arrow.__geometry = geometry
    let hitLayer = ensembleArrowHitLayers.get(key)
    if (!hitLayer) {
      hitLayer = L.polyline(geometry.points, { pane: 'migrationRoutePane', color: '#000', weight: 26, opacity: 0, lineCap: 'round', bubblingMouseEvents: false, interactive: true, className: 'ensemble-flight-hit' }).addTo(migrationRouteGroup)
      hitLayer.on('click', () => observeEnsembleFlight(record))
      ensembleArrowHitLayers.set(key, hitLayer)
    } else hitLayer.setLatLngs(geometry.points)
    let head = ensembleArrowHeadLayers.get(key)
    if (!head) {
      head = L.marker(geometry.points[0], { pane: 'migrationBirdPane', icon: ensembleArrowHeadIcon(color), title: description, keyboard: true, opacity: 0 }).addTo(migrationBirdGroup)
      head.on('click', () => observeEnsembleFlight(record))
      ensembleArrowHeadLayers.set(key, head)
    }
    head.__records = [record]
    let flightBird = ensembleFlightBirdLayers.get(key)
    const flightIconSignature = `${description}|${facing}|${labelOffset}`
    if (!flightBird) {
      flightBird = L.marker(geometry.points[0], { pane: 'migrationBirdPane', icon: ensembleFlightBirdIcon(bird, narrative, color, facing, labelOffset), title: description, keyboard: true, opacity: 0 }).addTo(migrationBirdGroup)
      flightBird.on('click', () => observeEnsembleFlight(record))
      flightBird.__iconSignature = flightIconSignature
      flightBird.__labelShiftX = 0
      flightBird.__labelShiftY = 0
      flightBird.__visible = false
      ensembleFlightBirdLayers.set(key, flightBird)
    } else if (flightBird.__iconSignature !== flightIconSignature) {
      flightBird.setIcon(ensembleFlightBirdIcon(bird, narrative, color, facing, labelOffset))
      flightBird.__iconSignature = flightIconSignature
      flightBird.__labelShiftX = 0
      flightBird.__labelShiftY = 0
    }
    flightBird.__records = [record]
    const runtime = ensembleFlightRuntimes.get(key)
    const currentProgress = runtime?.lastEased ?? (arrow.__animationDone ? 1 : .006)
    arrow.setLatLngs(ensembleRibbonPolygon(geometry, currentProgress))
    arrow.setStyle({ fillOpacity: arrow.__animationDone ? restingRibbonOpacity() : (runtime?.started ? activeRibbonOpacity() : 0) })
    if (flightBird.__visible) flightBird.setOpacity(activeBirdOpacity())
    const flightElement = flightBird.getElement?.()?.querySelector('.ensemble-flight-bird')
    flightElement?.classList.toggle('is-observed', state.ensembleFocusBirdId === record.birdId)
    flightElement?.classList.toggle('is-muted', Boolean(state.ensembleFocusBirdId) && state.ensembleFocusBirdId !== record.birdId)
    setEnsembleFlightBirdMoving(flightBird, Boolean(runtime?.started && !runtime?.finished))
    if (flightBird.__visible) updateEnsembleFlightLabelLayout(flightBird)
    if (!isNewArrow || arrow.__animationStarted) return
    arrow.__animationStarted = true
    if (reducedMotion) {
      arrow.setLatLngs(ensembleRibbonPolygon(geometry, 1)); arrow.setStyle({ fillOpacity: restingRibbonOpacity() }); head.setLatLng(geometry.points.at(-1)); head.setIcon(ensembleArrowHeadIcon(color, ensembleArrowAngle(geometry.points.at(-2), geometry.points.at(-1)))); head.setOpacity(1); flightBird.setLatLng(ensembleBezierPoint(geometry, .965)); flightBird.__visible = true; flightBird.setOpacity(.72); updateEnsembleFlightLabelLayout(flightBird); completeArrowEvent({ key, record, event, arrow, head, flightBird, geometry }); return
    }
    const flightRuntime = {
      key,
      token,
      duration: ENSEMBLE_FLIGHT_DURATION_MS,
      delayRemaining: ensembleFlightDelayMs(eventIndex),
      elapsed: 0,
      lastTimestamp: null,
      lastEased: .006,
      started: false,
      finished: false,
      frame: null,
      flightBird,
      isMounted: () => Boolean(arrow._map),
      onStart: () => {
        arrow.setStyle({ fillOpacity: activeRibbonOpacity() })
        head.setOpacity(1)
        flightBird.__visible = true
        flightBird.setOpacity(activeBirdOpacity())
        setEnsembleFlightBirdMoving(flightBird, true)
        updateEnsembleFlightLabelLayout(flightBird)
      },
      onProgress: (progress) => {
        const eased = 1 - Math.pow(1 - progress, 3)
        flightRuntime.lastEased = eased
        arrow.setLatLngs(ensembleRibbonPolygon(geometry, eased))
        arrow.setStyle({ fillOpacity: activeRibbonOpacity() })
        const headPoint = ensembleBezierPoint(geometry, eased)
        const previousPoint = ensembleBezierPoint(geometry, Math.max(0, eased - .012))
        const birdPoint = ensembleBezierPoint(geometry, Math.max(0, eased - Math.min(.055, .022 + eased * .026)))
        head.setLatLng(headPoint); updateEnsembleArrowHeadHeading(head, previousPoint, headPoint)
        flightBird.setLatLng(birdPoint); flightBird.setOpacity(activeBirdOpacity()); updateEnsembleFlightLabelLayout(flightBird)
      },
      onComplete: () => {
        setEnsembleFlightBirdMoving(flightBird, false)
        arrow.setLatLngs(ensembleRibbonPolygon(geometry, 1)); arrow.setStyle({ fillOpacity: restingRibbonOpacity() })
        head.setLatLng(geometry.points.at(-1))
        flightBird.setLatLng(ensembleBezierPoint(geometry, .965))
        completeArrowEvent({ key, record, event, arrow, head, flightBird, geometry })
      },
    }
    ensembleFlightRuntimes.set(key, flightRuntime)
    runEnsembleFlightRuntime(flightRuntime)
  })
  overlay?.classList.remove('visible'); if (overlay) overlay.innerHTML = ''
  stateLegend?.classList.add('visible')
  ensembleHasRendered = true
  renderEnsembleContext()
}
map.on('zoomend', () => {
  if (state.view === 'solar' && state.migrationMode === 'group') renderMigrationEnsemble()
})

const normalizeAssistName = (name) => String(name ?? '').replace(/[\s·—\-（）()]/g, '')
const hydroAssistName = (name) => /(湖|湿地|水库|海子|盐湖|保护区|滩涂)/.test(String(name ?? ''))
const wetlandAssistTokens = (wetland) => {
  const raw = String(wetland?.name ?? '')
  return [...new Set([raw, ...raw.split(/[—·（）()]/)])]
    .map(normalizeAssistName)
    .filter((token) => token.length >= 2)
}
const findAmapAssistPoints = (wetland) => {
  if (!wetland || !amapHydroFeatures.length) return []
  const tokens = wetlandAssistTokens(wetland)
  const [wetlandLongitude, wetlandLatitude] = wetlandCoordinates(wetland)
  const latitudeScale = Math.cos((wetlandLatitude * Math.PI) / 180)
  return amapHydroFeatures
    .map((feature) => {
      const [lon, lat] = feature.geometry?.coordinates ?? []
      const name = String(feature.properties?.name ?? '')
      const normalizedName = normalizeAssistName(name)
      const nameScore = tokens.reduce((score, token) => normalizedName.includes(token) ? Math.max(score, token.length) : score, 0)
      const distance = Math.hypot((lon - wetlandLongitude) * latitudeScale, lat - wetlandLatitude)
      return { feature, name, nameScore, distance }
    })
    .filter(({ name, nameScore, distance }) => nameScore >= 2 && distance <= 0.65 && hydroAssistName(name))
    .sort((a, b) => b.nameScore - a.nameScore || a.distance - b.distance)
    .slice(0, 4)
}
const renderAmapAssist = (wetland) => {
  amapAssistGroup.clearLayers()
  const matches = findAmapAssistPoints(wetland)
  matches.forEach(({ feature }) => {
    const [lon, lat] = feature.geometry.coordinates
    L.marker([lat, lon], {
      pane: 'amapPane',
      icon: L.divIcon({ className: 'amap-assist-icon', html: '<span></span>', iconSize: [18, 18], iconAnchor: [9, 9] }),
      interactive: false,
      keyboard: false,
    }).addTo(amapAssistGroup)
  })
  return matches
}

const amapLookupStatusText = (lookup) => {
  if (lookup.status === 'loading') return '正在向高德检索附近地点…'
  if (lookup.status === 'success') return `${lookup.records.length} 个近邻地点 · 仅作位置核验`
  if (lookup.status === 'error') return lookup.message || '高德检索失败，请稍后重试'
  if (!AMAP_WEB_KEY) return '未配置高德 Web 服务 Key'
  return '按需检索名称、地址与近邻水体'
}

const renderAmapLivePanel = (wetland) => {
  const panel = document.querySelector('#amap-live-panel')
  if (!panel || !wetland || window.innerWidth < 901) return
  const lookup = state.amapLookup.wetlandId === wetland.id
    ? state.amapLookup
    : { wetlandId: wetland.id, status: 'idle', records: [], address: '', message: '' }
  state.amapLookup = lookup
  const disabled = lookup.status === 'loading' || !AMAP_WEB_KEY
  panel.innerHTML = `<div class="amap-live-heading"><span><b>高德位置核验</b><small>Web 服务 · 按需调用</small></span><button type="button" id="amap-live-lookup" ${disabled ? 'disabled' : ''}>${lookup.status === 'loading' ? '检索中…' : '检索近邻'}</button></div><p class="amap-live-status ${lookup.status}">${escapeHtml(amapLookupStatusText(lookup))}</p>${lookup.address ? `<p class="amap-live-address"><span>逆地理编码</span>${escapeHtml(lookup.address)}</p>` : ''}${lookup.records.length ? `<ul class="amap-live-results">${lookup.records.map((record) => `<li><strong>${escapeHtml(record.name || '未命名地点')}</strong><span>${escapeHtml(record.type || '地点')} · ${escapeHtml(record.address || record.adname || '地址未收录')}</span></li>`).join('')}</ul>` : ''}<small class="amap-live-note">结果来自高德地点检索与逆地理编码，不作为湿地法定边界或鸟类观测证据。</small>`
  panel.querySelector('#amap-live-lookup')?.addEventListener('click', () => lookupAmapWetland(wetland))
}

const lookupAmapWetland = async (wetland) => {
  if (!wetland || !AMAP_WEB_KEY) return
  const [longitude, latitude] = wetlandCoordinates(wetland)
  state.amapLookup = { wetlandId: wetland.id, status: 'loading', records: [], address: '', message: '' }
  renderAmapLivePanel(wetland)
  const common = { key: AMAP_WEB_KEY, output: 'json', extensions: 'all' }
  const textParams = new URLSearchParams({ ...common, keywords: wetland.name, location: `${longitude},${latitude}`, radius: '50000', page_size: '5', page_num: '1' })
  const regeoParams = new URLSearchParams({ ...common, location: `${longitude},${latitude}`, radius: '1000', roadlevel: 'street' })
  try {
    const [placeResponse, regeoResponse] = await Promise.all([
      fetch(`${AMAP_PLACE_TEXT_ENDPOINT}?${textParams}`),
      fetch(`${AMAP_REVERSE_GEOCODE_ENDPOINT}?${regeoParams}`),
    ])
    const [placeBody, regeoBody] = await Promise.all([placeResponse.json(), regeoResponse.json()])
    if (!placeResponse.ok || String(placeBody.status) !== '1') throw new Error(placeBody.info || `地点检索 HTTP ${placeResponse.status}`)
    if (!regeoResponse.ok || String(regeoBody.status) !== '1') throw new Error(regeoBody.info || `逆地理编码 HTTP ${regeoResponse.status}`)
    const records = (Array.isArray(placeBody.pois) ? placeBody.pois : []).map((poi) => ({
      id: poi.id,
      name: poi.name,
      type: poi.type,
      address: poi.address,
      adname: poi.adname,
      location: String(poi.location || '').split(',').map(Number),
    })).filter((record) => record.location.length === 2 && record.location.every(Number.isFinite))
    const address = regeoBody.regeocode?.formatted_address || ''
    state.amapLookup = { wetlandId: wetland.id, status: 'success', records, address, message: '' }
    amapLiveGroup.clearLayers()
    records.forEach((record) => L.marker([record.location[1], record.location[0]], {
      pane: 'amapPane',
      icon: L.divIcon({ className: 'amap-live-icon', html: '<span></span>', iconSize: [20, 20], iconAnchor: [10, 10] }),
      title: record.name || '高德检索点位',
    }).bindTooltip(`${escapeHtml(record.name || '高德地点')} · ${escapeHtml(record.address || record.adname || '')}`, { direction: 'top', className: 'amap-live-tooltip' }).addTo(amapLiveGroup))
  } catch (error) {
    state.amapLookup = { wetlandId: wetland.id, status: 'error', records: [], address: '', message: error?.message || '请求失败' }
    amapLiveGroup.clearLayers()
  }
  renderAmapLivePanel(wetland)
}

fetch('/data/amap-hydro-pois-wgs84.geojson')
  .then((response) => { if (!response.ok) throw new Error('AMap enrichment layer unavailable'); return response.json() })
  .then((data) => {
    amapHydroFeatures = Array.isArray(data.features) ? data.features.filter((feature) => feature.geometry?.type === 'Point') : []
  })
  .catch(() => {})

const wetlandLabelText = (wetland) => {
  const source = String(wetland?.name || '生境').replace(/[（(](?:国际重要湿地|国家重要湿地|国家级自然保护区|省级自然保护区|自治区级自然保护区|湿地公园|自然保护区)[）)]/g, '')
  const compact = source
    .replace(/国际重要湿地|国家重要湿地|国家级自然保护区|省级自然保护区|自治区级自然保护区|湿地公园|自然保护区/g, '')
    .replace(/[·\s]+$/g, '')
    .trim()
  return compact.length > 12 ? `${compact.slice(0, 11)}…` : compact || source || '生境'
}
const wetlandLabelVisible = (wetland, active = false) => {
  if (!wetland) return false
  if (window.innerWidth < 901) return false
  if (active || wetland.featured || wetland.relationToBasin !== 'outside-context' || wetlandLayoutRelated?.has(wetland.id)) return true
  return map.getZoom() >= 6.65
}
const markerIcon = (wetland, active = false, muted = false, activityCount = 0) => L.divIcon({
  className: 'wetland-marker-icon',
  iconSize: [180, 140],
  iconAnchor: [90, 70],
  html: (() => {
    const scale = wetlandDisplayScale(wetland)
    const placement = wetlandButtonPlacements.get(wetland.id) ?? { offsetX: 0, offsetY: 0 }
    const isOffset = Number(placement.offsetX || 0) !== 0 || Number(placement.offsetY || 0) !== 0
    const labelVisible = wetlandLabelVisible(wetland, active)
    const labelSide = Number(placement.offsetX || 0) < -5 ? 'left' : 'right'
    return `<div class="wetland-marker wetland-${escapeHtml(wetland.id)} ${isOffset ? 'is-offset' : ''} ${wetland.featured ? 'featured' : ''} ${wetland.relationToBasin === 'outside-context' ? 'context-node' : ''} ${wetlandAnchorClass(wetland)} ${active ? 'active' : ''} ${muted ? 'muted' : ''} ${activityCount ? 'ensemble-active' : ''}" style="--wetland-scale:${scale};--wetland-hover-scale:${(scale * 1.18).toFixed(2)};--wetland-offset-x:${Number(placement.offsetX || 0)}px;--wetland-offset-y:${Number(placement.offsetY || 0)}px"><div class="wetland-button-wrap label-${labelSide}"><button type="button" class="wetland-button" aria-label="打开${escapeHtml(wetland.name)}详情" title="${escapeHtml(wetland.name)}详情"><span class="wetland-button-glyph" aria-hidden="true"><i></i><i></i><i></i></span><span class="wetland-button-mark" aria-hidden="true"></span></button><span class="wetland-name-label ${labelVisible ? 'is-visible' : ''}" aria-hidden="true">${escapeHtml(wetlandLabelText(wetland))}</span>${activityCount > 1 ? `<em>${activityCount}</em>` : ''}</div></div>`
  })(),
})

const wetlandButtonDirections = [
  [0, -1], [1, -1], [1, 0], [1, 1],
  [0, 1], [-1, 1], [-1, 0], [-1, -1],
]
const boxOverlapArea = (a, b) => {
  const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  return width * height
}
const wetlandLakeExclusionBoxes = () => {
  const size = map.getSize()
  const surfaceLayers = [classifiedLakeLayer, representativeWaterLayer, habitatSurfaceLayer]
    .filter(Boolean)
    .flatMap((layer) => layer.getLayers())
  return surfaceLayers.map((layer) => {
    const bounds = layer.getBounds?.()
    if (!bounds?.isValid()) return null
    const northWest = map.latLngToContainerPoint(bounds.getNorthWest())
    const southEast = map.latLngToContainerPoint(bounds.getSouthEast())
    return {
      left: Math.max(-40, Math.min(northWest.x, southEast.x) - 3),
      right: Math.min(size.x + 40, Math.max(northWest.x, southEast.x) + 3),
      top: Math.max(-40, Math.min(northWest.y, southEast.y) - 3),
      bottom: Math.min(size.y + 40, Math.max(northWest.y, southEast.y) + 3),
    }
  }).filter(Boolean)
}
const wetlandButtonBox = (center, wetland, direction = [1, 0]) => {
  const scale = wetlandDisplayScale(wetland)
  const buttonWidth = (wetland.featured || wetland.id === 'w16' ? 38 : 34) * scale * 1.18 + 8
  const labelWidth = Math.min(126, Math.max(42, wetlandLabelText(wetland).length * 10 + 8))
  const gap = 8
  const showLabel = wetlandLabelVisible(wetland)
  const height = Math.max(buttonWidth, showLabel ? 24 : buttonWidth)
  const labelOnLeft = direction[0] < -0.25
  return {
    left: labelOnLeft ? center.x - buttonWidth / 2 - gap - labelWidth : center.x - buttonWidth / 2,
    right: labelOnLeft ? center.x + buttonWidth / 2 : center.x + buttonWidth / 2 + (showLabel ? labelWidth + gap : 0),
    top: center.y - height / 2,
    bottom: center.y + height / 2,
  }
}
const wetlandAnchorBox = (point) => ({ left: point.x - 6, right: point.x + 6, top: point.y - 6, bottom: point.y + 6 })
const wetlandPlacementCandidate = (anchorPoint, wetland, distance, direction) => {
  const center = L.point(anchorPoint.x + direction[0] * distance, anchorPoint.y + direction[1] * distance)
  return { center, box: wetlandButtonBox(center, wetland, direction), offsetX: center.x - anchorPoint.x, offsetY: center.y - anchorPoint.y }
}
const wetlandRiverGridSize = 80
let wetlandRiverScreenCache = { key: '', grid: new Map() }
const wetlandPriorityRiverIndex = () => {
  const origin = map.getPixelOrigin()
  const key = `${map.getZoom()}:${Math.round(origin.x)}:${Math.round(origin.y)}`
  if (wetlandRiverScreenCache.key === key) return wetlandRiverScreenCache
  const grid = new Map()
  const longSegments = []
  const addSegment = (segment) => {
    const minX = Math.floor(Math.min(segment.start.x, segment.end.x) / wetlandRiverGridSize)
    const maxX = Math.floor(Math.max(segment.start.x, segment.end.x) / wetlandRiverGridSize)
    const minY = Math.floor(Math.min(segment.start.y, segment.end.y) / wetlandRiverGridSize)
    const maxY = Math.floor(Math.max(segment.start.y, segment.end.y) / wetlandRiverGridSize)
    // Avoid expanding a single generalized line into thousands of cells.
    // Long segments are rare and checked directly for each candidate box.
    if ((maxX - minX + 1) * (maxY - minY + 1) > 64) {
      longSegments.push(segment)
      return
    }
    for (let gx = minX; gx <= maxX; gx += 1) for (let gy = minY; gy <= maxY; gy += 1) {
      const cell = `${gx}:${gy}`
      const bucket = grid.get(cell)
      if (bucket) bucket.push(segment)
      else grid.set(cell, [segment])
    }
  }
  riverLabelFeatures
    .filter((feature) => {
      if (feature.properties?.inside_basin === false) return false
      const level = riverFeatureLevel(feature)
      return feature.properties?.main_stem === true || level <= 2
    })
    .forEach((feature) => {
      const coordinates = feature.geometry?.coordinates ?? []
      const lines = feature.geometry?.type === 'LineString' ? [coordinates] : coordinates
      lines.forEach((line) => line.slice(1).forEach((coordinate, index) => addSegment({
        start: map.latLngToContainerPoint([line[index][1], line[index][0]]),
        end: map.latLngToContainerPoint([coordinate[1], coordinate[0]]),
      })))
    })
  wetlandRiverScreenCache = { key, grid, longSegments }
  return wetlandRiverScreenCache
}
const wetlandBoxCrossesPriorityRiver = (box, index) => {
  const minX = Math.floor(box.left / wetlandRiverGridSize)
  const maxX = Math.floor(box.right / wetlandRiverGridSize)
  const minY = Math.floor(box.top / wetlandRiverGridSize)
  const maxY = Math.floor(box.bottom / wetlandRiverGridSize)
  const segments = new Set()
  for (let gx = minX; gx <= maxX; gx += 1) for (let gy = minY; gy <= maxY; gy += 1) {
    const bucket = index.grid.get(`${gx}:${gy}`)
    bucket?.forEach((segment) => segments.add(segment))
  }
  return [...segments, ...(index.longSegments ?? [])].some(({ start, end }) => segmentIntersectsBox(start, end, box))
}
const wetlandPlacementValid = (candidate, obstacles, mapSize, riverSegments) => {
  const margin = 4
  if (candidate.box.left < margin || candidate.box.top < margin || candidate.box.right > mapSize.x - margin || candidate.box.bottom > mapSize.y - margin) return false
  if (obstacles.some((obstacle) => boxesOverlap(candidate.box, obstacle))) return false
  return !wetlandBoxCrossesPriorityRiver(candidate.box, riverSegments)
}
const renderWetlandButtonLayout = (related = null) => {
  if (state.view === 'home') {
    wetlandButtonPlacements.clear()
    return []
  }
  const mapSize = map.getSize()
  const riverIndex = wetlandPriorityRiverIndex()
  const visible = wetlands.filter((wetland) => {
    const point = map.latLngToContainerPoint(wetlandLatLng(wetland))
    return point.x > -90 && point.x < mapSize.x + 90 && point.y > -90 && point.y < mapSize.y + 90
  })
  const sourceOrder = (wetland) => {
    const isRelated = related?.has(wetland.id)
    return wetland.id === state.selectedWetland ? 0 : wetland.featured ? 1 : isRelated ? 2 : 3
  }
  const occupied = [...visibleInterfaceExclusionBoxes(), ...visibleGeoUnitExclusionBoxes(), ...wetlandLakeExclusionBoxes()]
  visible.forEach((wetland) => {
    const anchorPoint = map.latLngToContainerPoint(wetlandLatLng(wetland))
    occupied.push(wetlandAnchorBox(anchorPoint))
  })
  const placements = visible
    .slice()
    .sort((a, b) => sourceOrder(a) - sourceOrder(b) || a.id.localeCompare(b.id))
    .map((wetland) => {
      const anchorPoint = map.latLngToContainerPoint(wetlandLatLng(wetland))
      const obstacles = occupied.slice()
      let selected = null
      for (const distance of [42, 56, 70]) {
        for (const direction of wetlandButtonDirections) {
          const candidate = wetlandPlacementCandidate(anchorPoint, wetland, distance, direction)
          if (wetlandPlacementValid(candidate, obstacles, mapSize, riverIndex)) {
            selected = candidate
            break
          }
        }
        if (selected) break
      }
      if (!selected) {
        const candidates = [42, 56, 70].flatMap((distance) => wetlandButtonDirections.map((direction) => wetlandPlacementCandidate(anchorPoint, wetland, distance, direction)))
        selected = candidates.sort((a, b) => {
          const score = (candidate) => candidate.box.left < 0 || candidate.box.top < 0 || candidate.box.right > mapSize.x || candidate.box.bottom > mapSize.y
            ? 100000 + Math.max(0, -candidate.box.left) + Math.max(0, -candidate.box.top) + Math.max(0, candidate.box.right - mapSize.x) + Math.max(0, candidate.box.bottom - mapSize.y)
            : obstacles.reduce((total, obstacle) => total + boxOverlapArea(candidate.box, obstacle), 0) + (wetlandBoxCrossesPriorityRiver(candidate.box, riverIndex) ? 50000 : 0)
          return score(a) - score(b)
        })[0]
      }
      const placement = {
        anchorPoint: { x: anchorPoint.x, y: anchorPoint.y },
        anchorBox: wetlandAnchorBox(anchorPoint),
        buttonPoint: { x: selected.center.x, y: selected.center.y },
        buttonBox: selected.box,
        offsetX: selected.offsetX,
        offsetY: selected.offsetY,
      }
      occupied.push(selected.box)
      wetlandButtonPlacements.set(wetland.id, placement)
      return placement
    })
  const visibleIds = new Set(visible.map((wetland) => wetland.id))
  for (const id of wetlandButtonPlacements.keys()) if (!visibleIds.has(id)) wetlandButtonPlacements.delete(id)
  return placements
}
const applyWetlandButtonPlacements = () => {
  const mapRect = map.getContainer().getBoundingClientRect()
  const interfaceBoxes = visibleInterfaceExclusionBoxes()
  markers.forEach((marker, id) => {
    const placement = wetlandButtonPlacements.get(id)
    const root = marker.getElement()?.querySelector('.wetland-marker')
    if (!placement || !root) return
    const wetland = wetlandsById.get(id)
    root.style.setProperty('--wetland-offset-x', `${placement.offsetX}px`)
    root.style.setProperty('--wetland-offset-y', `${placement.offsetY}px`)
    root.classList.toggle('is-offset', Number(placement.offsetX || 0) !== 0 || Number(placement.offsetY || 0) !== 0)
    const buttonWrap = root.querySelector('.wetland-button-wrap')
    buttonWrap?.classList.toggle('label-left', Number(placement.offsetX || 0) < -5)
    const label = root.querySelector('.wetland-name-label')
    if (label) {
      const rect = label.getBoundingClientRect()
      const labelBox = { left: rect.left - mapRect.left, right: rect.right - mapRect.left, top: rect.top - mapRect.top, bottom: rect.bottom - mapRect.top }
      const visible = wetlandLabelVisible(wetland, wetlandMarkerVisuals.get(id)?.active) && !interfaceBoxes.some((box) => boxesOverlap(labelBox, box))
      label.classList.toggle('is-visible', visible)
    }
  })
}
const renderWetlandLeaderLines = () => {
  wetlandLeaderGroup.clearLayers()
  wetlands.forEach((wetland) => {
    const placement = wetlandButtonPlacements.get(wetland.id)
    if (!placement) return
    const visual = wetlandMarkerVisuals.get(wetland.id) ?? {}
    const anchor = wetlandLatLng(wetland)
    const button = map.containerPointToLatLng(L.point(placement.buttonPoint.x, placement.buttonPoint.y))
    const color = visual.active ? '#d26b4b' : '#4f8583'
    const opacity = visual.muted ? 0.22 : visual.active ? 0.82 : 0.56
    L.polyline([anchor, button], { pane: 'wetlandLeaderPane', className: 'wetland-leader-line', color, weight: visual.active ? 1.2 : 0.9, opacity, interactive: false }).addTo(wetlandLeaderGroup)
    L.circleMarker(anchor, { pane: 'wetlandLeaderPane', className: 'wetland-anchor-dot', radius: visual.active ? 3.5 : 3, color, weight: 1, opacity, fillColor: color, fillOpacity: Math.min(1, opacity + 0.18), interactive: false }).addTo(wetlandLeaderGroup)
  })
}
function refreshWetlandButtonLayout() {
  if (state.view === 'home' || state.experienceJourneyActive || (state.view === 'solar' && state.migrationMode === 'individual')) {
    wetlandButtonPlacements.clear()
    wetlandLeaderGroup.clearLayers()
    return
  }
  renderWetlandButtonLayout(wetlandLayoutRelated)
  applyWetlandButtonPlacements()
  renderWetlandLeaderLines()
}

const habitatGuideStorageKey = 'habitat-guide-completed-v1'
let habitatGuideMemoryCompleted = false
let habitatGuideFrame = null
let habitatGuideTargetButton = null
const habitatGuideElement = () => document.querySelector('#habitat-guide')
const habitatGuideCompleted = () => {
  try {
    return habitatGuideMemoryCompleted || window.sessionStorage.getItem(habitatGuideStorageKey) === '1'
  } catch {
    return habitatGuideMemoryCompleted
  }
}
const persistHabitatGuideCompletion = () => {
  habitatGuideMemoryCompleted = true
  try { window.sessionStorage.setItem(habitatGuideStorageKey, '1') } catch { /* in-memory state still prevents repeats */ }
}
const clearHabitatGuideTarget = () => {
  if (!habitatGuideTargetButton) return
  habitatGuideTargetButton.removeAttribute('aria-describedby')
  habitatGuideTargetButton.closest('.wetland-marker')?.classList.remove('is-guide-target')
  habitatGuideTargetButton = null
}
const setHabitatGuideTarget = (wetland, button) => {
  clearHabitatGuideTarget()
  habitatGuideTargetButton = button
  state.habitatGuideTargetId = wetland.id
  button.setAttribute('aria-describedby', 'habitat-guide-description habitat-guide-target-name')
  button.closest('.wetland-marker')?.classList.add('is-guide-target')
  const targetName = document.querySelector('#habitat-guide-target-name')
  if (targetName) targetName.textContent = `点击「${wetlandLabelText(wetland)}」查看详情`
}
const habitatGuideTarget = () => {
  if (state.view !== 'wetland' || window.innerWidth < 901 || !habitatSurfaceWetlandIds.size) return null
  const mapRect = map.getContainer().getBoundingClientRect()
  const interfaceBoxes = visibleInterfaceExclusionBoxes()
  const center = { x: mapRect.width / 2, y: mapRect.height / 2 }
  return wetlands
    .filter((wetland) => habitatSurfaceWetlandIds.has(wetland.id))
    .map((wetland) => {
      const button = markers.get(wetland.id)?.getElement()?.querySelector('.wetland-button')
      if (!button || button.disabled) return null
      const rect = button.getBoundingClientRect()
      const box = {
        left: rect.left - mapRect.left,
        right: rect.right - mapRect.left,
        top: rect.top - mapRect.top,
        bottom: rect.bottom - mapRect.top,
      }
      const margin = 24
      const visible = box.left >= margin && box.top >= margin && box.right <= mapRect.width - margin && box.bottom <= mapRect.height - margin
      if (!visible || interfaceBoxes.some((obstacle) => boxesOverlap(box, obstacle))) return null
      const x = (box.left + box.right) / 2
      const y = (box.top + box.bottom) / 2
      return { wetland, button, distance: Math.hypot(x - center.x, y - center.y) }
    })
    .filter(Boolean)
    .sort((a, b) => a.distance - b.distance || a.wetland.id.localeCompare(b.wetland.id))[0] ?? null
}
const habitatGuideCardPosition = (targetRect, cardRect, stageRect) => {
  const margin = 22
  const gap = 30
  const target = {
    left: targetRect.left - stageRect.left,
    right: targetRect.right - stageRect.left,
    top: targetRect.top - stageRect.top,
    bottom: targetRect.bottom - stageRect.top,
  }
  const centerX = (target.left + target.right) / 2
  const centerY = (target.top + target.bottom) / 2
  const width = cardRect.width
  const height = cardRect.height
  const candidates = [
    { side: 'right', left: target.right + gap, top: centerY - height / 2 },
    { side: 'left', left: target.left - width - gap, top: centerY - height / 2 },
    { side: 'bottom', left: centerX - width / 2, top: target.bottom + gap },
    { side: 'top', left: centerX - width / 2, top: target.top - height - gap },
  ]
  const obstacles = [...document.querySelectorAll('.map-overlay-title, .map-tools, .map-legend, .map-compass, .scale-note')]
    .filter((element) => {
      const style = window.getComputedStyle(element)
      return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0
    })
    .map((element) => {
      const rect = element.getBoundingClientRect()
      return { left: rect.left - stageRect.left - 10, right: rect.right - stageRect.left + 10, top: rect.top - stageRect.top - 10, bottom: rect.bottom - stageRect.top + 10 }
    })
  const targetObstacle = { left: target.left - 18, right: target.right + 18, top: target.top - 18, bottom: target.bottom + 18 }
  const overlapArea = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  return candidates.map((candidate, index) => {
    const left = Math.max(margin, Math.min(stageRect.width - width - margin, candidate.left))
    const top = Math.max(margin, Math.min(stageRect.height - height - margin, candidate.top))
    const box = { left, right: left + width, top, bottom: top + height }
    const overlap = obstacles.reduce((sum, obstacle) => sum + overlapArea(box, obstacle), 0) + overlapArea(box, targetObstacle) * 4
    const clampDistance = Math.abs(left - candidate.left) + Math.abs(top - candidate.top)
    return { ...candidate, left, top, score: overlap * 100 + clampDistance + index }
  }).sort((a, b) => a.score - b.score)[0]
}
const updateHabitatGuidePosition = () => {
  habitatGuideFrame = null
  if (!state.habitatGuideActive || state.view !== 'wetland') return
  const guide = habitatGuideElement()
  const stage = document.querySelector('.map-stage')
  const currentButton = markers.get(state.habitatGuideTargetId)?.getElement()?.querySelector('.wetland-button')
  let target = currentButton ? { wetland: wetlandsById.get(state.habitatGuideTargetId), button: currentButton } : null
  if (target?.button) {
    const mapRect = map.getContainer().getBoundingClientRect()
    const rect = target.button.getBoundingClientRect()
    const box = { left: rect.left - mapRect.left, right: rect.right - mapRect.left, top: rect.top - mapRect.top, bottom: rect.bottom - mapRect.top }
    const margin = 24
    const visible = box.left >= margin && box.top >= margin && box.right <= mapRect.width - margin && box.bottom <= mapRect.height - margin
    if (!visible || visibleInterfaceExclusionBoxes().some((obstacle) => boxesOverlap(box, obstacle))) target = null
  }
  if (!target?.wetland || !target.button.getClientRects().length) target = habitatGuideTarget()
  if (!guide || !stage || !target) {
    guide?.classList.remove('is-visible')
    guide?.setAttribute('aria-hidden', 'true')
    clearHabitatGuideTarget()
    state.habitatGuideTargetId = null
    return
  }
  guide.classList.add('is-visible')
  guide.setAttribute('aria-hidden', 'false')
  if (target.button !== habitatGuideTargetButton) setHabitatGuideTarget(target.wetland, target.button)
  const stageRect = stage.getBoundingClientRect()
  const targetRect = target.button.getBoundingClientRect()
  const card = guide.querySelector('.habitat-guide-card')
  const cardRect = card.getBoundingClientRect()
  const position = habitatGuideCardPosition(targetRect, cardRect, stageRect)
  const padding = 12
  guide.style.setProperty('--habitat-guide-target-left', `${targetRect.left - stageRect.left - padding}px`)
  guide.style.setProperty('--habitat-guide-target-top', `${targetRect.top - stageRect.top - padding}px`)
  guide.style.setProperty('--habitat-guide-target-width', `${targetRect.width + padding * 2}px`)
  guide.style.setProperty('--habitat-guide-target-height', `${targetRect.height + padding * 2}px`)
  guide.style.setProperty('--habitat-guide-card-left', `${position.left}px`)
  guide.style.setProperty('--habitat-guide-card-top', `${position.top}px`)
  guide.dataset.cardSide = position.side
}
let habitatGuideRetryTimer = null
let habitatGuideRetryCount = 0
const scheduleHabitatGuide = () => {
  if (habitatGuideFrame !== null) window.cancelAnimationFrame(habitatGuideFrame)
  habitatGuideFrame = window.requestAnimationFrame(() => {
    habitatGuideFrame = null
    if (state.habitatGuideActive) {
      updateHabitatGuidePosition()
      return
    }
    if (state.view !== 'wetland' || habitatGuideCompleted()) {
      habitatGuideRetryCount = 0
      return
    }
    if (startHabitatGuide()) {
      habitatGuideRetryCount = 0
      return
    }
    if (habitatGuideRetryCount >= 12 || habitatGuideRetryTimer !== null) return
    habitatGuideRetryCount += 1
    habitatGuideRetryTimer = window.setTimeout(() => {
      habitatGuideRetryTimer = null
      if (state.view === 'wetland' && !state.habitatGuideActive) scheduleHabitatGuide()
    }, 180)
  })
}
const startHabitatGuide = ({ force = false } = {}) => {
  if (state.view !== 'wetland' || window.innerWidth < 901 || (!force && habitatGuideCompleted())) return false
  const guide = habitatGuideElement()
  const target = habitatGuideTarget()
  if (!guide || !target) return false
  state.habitatGuideActive = true
  setHabitatGuideTarget(target.wetland, target.button)
  guide.setAttribute('aria-hidden', 'false')
  guide.classList.add('is-visible')
  updateHabitatGuidePosition()
  window.requestAnimationFrame(() => target.button.focus({ preventScroll: true }))
  return true
}
const completeHabitatGuide = ({ restoreFocus = false } = {}) => {
  if (!state.habitatGuideActive && habitatGuideCompleted()) return
  persistHabitatGuideCompletion()
  state.habitatGuideActive = false
  state.habitatGuideTargetId = null
  if (habitatGuideFrame !== null) window.cancelAnimationFrame(habitatGuideFrame)
  habitatGuideFrame = null
  if (habitatGuideRetryTimer !== null) window.clearTimeout(habitatGuideRetryTimer)
  habitatGuideRetryTimer = null
  habitatGuideRetryCount = 0
  const guide = habitatGuideElement()
  guide?.classList.remove('is-visible')
  guide?.setAttribute('aria-hidden', 'true')
  clearHabitatGuideTarget()
  if (restoreFocus) document.querySelector('#open-habitat-guide')?.focus({ preventScroll: true })
}

fetch('/data/wetland-anchor-overrides.json')
  .then((response) => { if (!response.ok) throw new Error(`Wetland anchor HTTP ${response.status}`); return response.json() })
  .then((data) => {
    ;(data.anchors ?? []).forEach((anchor) => wetlandAnchors.set(anchor.wetlandId, anchor))
    markers.forEach((marker, id) => {
      const wetland = wetlands.find((item) => item.id === id)
      if (wetland) marker.setLatLng(wetlandLatLng(wetland))
    })
    renderMarkers()
  })
  .catch((error) => console.warn('Wetland anchors unavailable; using source coordinates.', error))

function birdIsPresent(bird) {
  const { arrival, departure } = bird
  // The 8.22 tables provide residency types, not exact节气 dates. Unknown
  // timing stays neutral in the solar view instead of being hidden or guessed.
  if (!Number.isFinite(arrival) || !Number.isFinite(departure)) return true
  if (arrival > departure) return state.termIndex >= arrival || state.termIndex <= departure
  return state.termIndex >= arrival && state.termIndex <= departure
}
function selectedBirdWetlands() {
  if (!state.selectedBird) return null
  const mappedIds = birdWetlands(birdsById.get(state.selectedBird))
  return mappedIds.length ? new Set(mappedIds) : null
}
function renderMarkers() {
  const homeMode = state.view === 'home'
  const ensembleMode = state.view === 'solar' && state.migrationMode === 'group'
  const qualityMode = state.view === 'wetland' && habitatQualityIsActive()
  const focusedMigration = state.view === 'solar' && state.migrationMode === 'group' && state.ensembleFocusBirdId
    ? migrationBirdById.get(state.ensembleFocusBirdId)
    : null
  const focusedMigrationWetlands = focusedMigration ? new Set(migrationWetlandsFor(focusedMigration).map((wetland) => wetland.id)) : null
  const related = focusedMigrationWetlands || selectedBirdWetlands()
  wetlandLayoutRelated = related
  const activeEnsemble = state.view === 'solar' && state.migrationMode === 'group'
    ? (focusedMigration && migrationState(focusedMigration) !== 'absent' ? [focusedMigration] : focusedMigration ? [] : activeMigrationBirds())
    : []
  if (homeMode) wetlandButtonPlacements.clear()
  else renderWetlandButtonLayout(related)
  wetlands.forEach((wetland) => {
    const isRelated = !related || related.has(wetland.id)
    const isActive = wetland.id === state.selectedWetland || (related?.has(wetland.id) && state.view === 'bird')
    const qualityMute = qualityMode && wetland.id !== state.habitatQualitySiteId && !habitatQualitySiteByWetlandId.has(wetland.id)
    const shouldMute = Boolean(related && !isRelated) || qualityMute
    const activityCount = activeEnsemble.filter((record) => migrationState(record) !== 'absent' && migrationWetlandsFor(record).some((site) => site.id === wetland.id)).length
    const marker = markers.get(wetland.id)
    wetlandMarkerVisuals.set(wetland.id, { active: isActive, muted: shouldMute })
    marker.setLatLng(wetlandLatLng(wetland))
    marker.setIcon(markerIcon(wetland, isActive, shouldMute, activityCount))
    marker.setOpacity(homeMode || ensembleMode ? 0 : (shouldMute ? .24 : 1))
    const seasonReady = state.view !== 'solar' || (state.migrationMode === 'group'
      ? activityCount > 0
      : primaryBirds.some((bird) => birdWetlands(bird).includes(wetland.id) && birdIsPresent(bird)))
    marker.setZIndexOffset(isActive ? 1000 : 0)
    marker.getElement()?.classList.toggle('out-of-season', !seasonReady)
    marker.getElement()?.classList.toggle('in-season', seasonReady)
    if (marker.getElement()) {
      const interactionHidden = homeMode || ensembleMode
      const markerElement = marker.getElement()
      const button = markerElement.querySelector('.wetland-button')
      markerElement.style.pointerEvents = interactionHidden ? 'none' : ''
      markerElement.toggleAttribute('aria-hidden', interactionHidden)
      markerElement.querySelectorAll('*').forEach((child) => { child.style.pointerEvents = interactionHidden ? 'none' : '' })
      if (button) {
        button.disabled = interactionHidden
        button.tabIndex = interactionHidden ? -1 : 0
      }
    }
  })
  updateRepresentativeWaterStyles()
  updateHabitatSurfaceStyles()
  if (!homeMode) applyWetlandButtonPlacements()
  if (homeMode || ensembleMode) wetlandLeaderGroup.clearLayers()
  else renderWetlandLeaderLines()
  updateMapState()
  renderConnections()
  renderHabitatExperience()
  renderMigrationEnsemble()
  renderTermUI()
}
function updateMapState() {
  const stage = document.querySelector('.map-stage')
  const chip = document.querySelector('#map-mode-chip')
  if (!stage || !chip) return
  stage.dataset.view = state.view
  stage.dataset.migrationMode = state.migrationMode
  const selectedBird = state.selectedBird ? birdsById.get(state.selectedBird) : null
  const ensembleMode = state.view === 'solar' && state.migrationMode === 'group'
  const amapBackgroundActive = useAmapGroupBasemap && ensembleMode && !amapGroupUnavailable && amapGroupSurface?.classList.contains('is-ready')
  const qualitySite = habitatQualityIsActive() ? habitatQualitySiteFor(state.habitatQualitySiteId) : null
  const qualityRecord = qualitySite ? habitatQualityRecordFor(qualitySite) : null
  const labels = { home: '全流域总览', wetland: qualitySite ? `生境质量 · ${qualitySite.shortName} ${qualityRecord?.year ?? state.habitatQualityYear}` : '生境节点模式', bird: selectedBird ? `${selectedBird.name}关联模式` : '候鸟关联模式', solar: state.migrationMode === 'individual' ? `${getExperienceBird()?.name || '个体'}生境体验` : '群像迁徙' }
  chip.textContent = labels[state.view]
  stage.dataset.habitatQuality = qualitySite ? 'active' : 'off'
  stage.classList.toggle('amap-group-mode', amapBackgroundActive)
  stage.classList.toggle('habitat-quality-mode', Boolean(qualitySite))
  document.querySelector('#open-habitat-guide')?.classList.toggle('hidden', state.view !== 'wetland')
  if (ensembleMode && useAmapGroupBasemap) scheduleAmapGroupMapInit()
  else cancelAmapGroupMapInit()
  renderMapLegend()
}
function renderConnections() {
  connectionGroup.clearLayers()
  if (!state.selectedBird) return
  const bird = birdsById.get(state.selectedBird)
  if (!bird) return
  const selectedWetlands = wetlands.filter((item) => birdWetlands(bird).includes(item.id))
  for (let i = 0; i < selectedWetlands.length - 1; i += 1) {
    const a = selectedWetlands[i]
    const b = selectedWetlands[i + 1]
    L.polyline([wetlandLatLng(a), wetlandLatLng(b)], { pane: 'connectionPane', color: birdColor(bird), weight: 1.5, opacity: .52, dashArray: '3 7', className: 'connection-line', interactive: false }).addTo(connectionGroup)
  }
}
function selectWetland(id, { restore = false, history = true } = {}) {
  map.stop()
  if (state.habitatGuideActive) completeHabitatGuide()
  state.habitatBirdReturnWetlandId = null
  state.selectedWetland = id
  const wetland = wetlands.find((item) => item.id === id)
  const qualitySite = habitatQualitySiteFor(id)
  const shouldPushNavigation = history && !restoringNavigation && state.view === 'wetland' && Boolean(wetland)
  if (qualitySite) {
    const year = state.habitatQualitySiteId === id ? state.habitatQualityYear : qualitySite.defaultYear
    openHabitatQuality(id, { year, fit: false })
  } else {
    clearHabitatQuality()
  }
  renderDetail(wetland)
  renderMarkers()
  if (!wetland) return
  if (shouldPushNavigation) writeNavigationState()
  if (qualitySite) {
    if (!restore) {
      let arrived = false
      const arrive = () => {
        if (arrived) return
        arrived = true
        if (state.selectedWetland !== id) return
        syncHabitatTransitionOrigin(wetland)
        startHabitatBirdTransition(wetland)
      }
      map.once('moveend', arrive)
      // flyToBounds can settle without emitting moveend on some viewport
      // sizes (for example when the raster already fills the safe area).
      window.setTimeout(arrive, 1400)
    }
    focusHabitatQualityView(qualitySite, { animate: !restore })
    return
  }
  const targetZoom = Math.min(focusMaxZoom, Math.max(studyMinZoom + 0.8, map.getZoom() + 0.9))
  const targetCenter = clampFocusCenter(wetlandLatLng(wetland), targetZoom)
  openHabitatCloseup(wetland, { animate: !restore })
  if (restore) {
    map.setView(targetCenter, targetZoom, { animate: false })
    return
  }
  map.flyTo(targetCenter, targetZoom, { duration: 0.85, easeLinearity: 0.18 })
  map.once('moveend', () => {
    if (state.selectedWetland !== id) return
    syncHabitatTransitionOrigin(wetland)
    startHabitatBirdTransition(wetland)
  })
}
function renderSidebarChrome() {
  const breadcrumb = document.querySelector('#sidebar-breadcrumb')
  const label = document.querySelector('#sidebar-breadcrumb-label')
  if (!breadcrumb || !label) return
  let text = ''
  if (state.selectedBird) {
    const returnWetland = state.habitatBirdReturnWetlandId ? wetlandsById.get(state.habitatBirdReturnWetlandId) : null
    text = returnWetland
      ? `${returnWetland.name} / ${birdsById.get(state.selectedBird)?.name || '物种详情'}`
      : `候鸟 / ${birdsById.get(state.selectedBird)?.name || '物种详情'}`
  } else if (state.selectedWetland) {
    text = `生境 / ${wetlandsById.get(state.selectedWetland)?.name || '节点详情'}`
  } else if (state.view === 'solar' && state.migrationMode === 'individual' && state.experienceJourneyActive) {
    text = `迁徙 / ${getExperienceBird()?.name || '个体旅程'}`
  }
  breadcrumb.classList.toggle('hidden', !text)
  label.textContent = text
  breadcrumb.setAttribute('aria-hidden', String(!text))
}
function returnToHabitatOverview({ history = true } = {}) {
  if (state.habitatGuideActive) completeHabitatGuide()
  const wasWetlandView = state.view === 'wetland'
  state.selectedWetland = null
  state.habitatBirdReturnWetlandId = null
  renderDetail(null)
  if (!wasWetlandView) {
    switchView('wetland', { history })
  } else {
    renderBirdList()
    updatePanel()
    renderMarkers()
    if (history && !restoringNavigation) writeNavigationState({ replace: true })
  }
  setWholeBasinView({ animate: true })
}
function navigateSidebarBack({ revealViewChooser = false } = {}) {
  if (revealViewChooser) revealViewChooserAfterRestore = true
  const navigationDepth = Number(window.history.state?.[navigationStateKey]?.depth || 0)
  if (navigationDepth > 0) {
    window.history.back()
    return
  }
  if (state.selectedBird) {
    const returnWetlandId = state.habitatBirdReturnWetlandId
    state.selectedBird = null
    state.habitatBirdReturnWetlandId = null
    renderBirdDetail(null)
    if (returnWetlandId) {
      switchView('wetland', { history: false })
      selectWetland(returnWetlandId, { restore: true, history: false })
      return
    }
    renderBirdList()
    renderMarkers()
    updatePanel()
    return
  }
  if (state.selectedWetland) {
    state.selectedWetland = null
    renderDetail(null)
    renderMarkers()
    updatePanel()
    return
  }
  if (state.view === 'solar' && state.migrationMode === 'individual' && state.experienceJourneyActive) {
    cancelEnsemblePlayback()
    state.migrationMode = 'group'
    state.termIndex = 0
    state.migrationFrame = frameForTerm(0)
    ensembleSceneKey = null
    state.migrationModeChooserOpen = false
    exitJourneyMode()
    renderMigrationPanel()
    renderMarkers()
    updatePanel()
    return
  }
  switchView('home', { history: false })
  if (revealViewChooser) {
    revealViewChooserAfterRestore = false
    setViewsCollapsed(false)
  }
}
let habitatTransitionToken = 0
let habitatTransitionTimers = new Map()
let habitatTransitionAnimations = []
const habitatTransitionLayer = document.querySelector('#habitat-bird-transition')

const cancelHabitatBirdTransition = () => {
  habitatTransitionToken += 1
  habitatTransitionTimers.forEach((resolve, timer) => {
    window.clearTimeout(timer)
    resolve(false)
  })
  habitatTransitionTimers.clear()
  habitatTransitionAnimations.forEach((animation) => animation.cancel())
  habitatTransitionAnimations = []
  if (habitatTransitionLayer) habitatTransitionLayer.innerHTML = ''
  document.querySelector('.map-stage')?.classList.remove('habitat-transition-active')
  document.querySelectorAll('.habitat-bird-row.is-drawer-queued, .habitat-bird-row.is-drawer-target, .habitat-bird-row.is-drawer-received').forEach((row) => {
    row.classList.remove('is-drawer-queued', 'is-drawer-target', 'is-drawer-received')
    row.disabled = false
    row.removeAttribute('aria-hidden')
  })
  document.querySelectorAll('.habitat-bird-section.is-drawer-loading').forEach((section) => section.classList.remove('is-drawer-loading'))
  document.querySelectorAll('.habitat-drawer-progress.is-active').forEach((progress) => progress.classList.remove('is-active'))
}

const habitatTransitionDelay = (duration, token) => new Promise((resolve) => {
  const timer = window.setTimeout(() => {
    habitatTransitionTimers.delete(timer)
    resolve(token === habitatTransitionToken)
  }, duration)
  habitatTransitionTimers.set(timer, resolve)
})

const trackHabitatTransitionAnimation = (animation) => {
  habitatTransitionAnimations.push(animation)
  return animation
}

const habitatTransitionBirds = (wetland) => {
  const roleRecords = habitatRoleRecordsFor(wetland.id)
  const roleByBird = new Map(roleRecords.map((record) => [record.birdId, record]))
  const candidates = []
  const seen = new Set()
  const addBird = (bird) => {
    const path = birdImagePath(bird, bird?.defaultSex || 'default')
    if (!bird || !path || seen.has(bird.id)) return
    seen.add(bird.id)
    candidates.push({ bird, path, record: roleByBird.get(bird.id) })
  }
  roleRecords.forEach((record) => addBird(birdsById.get(record.birdId)))
  if (!roleRecords.length) catalogBirds.filter((bird) => birdWetlands(bird).includes(wetland.id)).forEach(addBird)
  return candidates.slice(0, 5)
}

const habitatTransitionOrigin = (wetland) => {
  const amapMarkerElement = document.querySelector('.amap-habitat-marker')
  if (state.habitatCloseupActive && amapHabitatSurface?.classList.contains('is-ready') && amapMarkerElement) {
    const rect = amapMarkerElement.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  }
  const mapRect = map.getContainer().getBoundingClientRect()
  const point = map.latLngToContainerPoint(wetlandLatLng(wetland))
  return { x: mapRect.left + point.x, y: mapRect.top + point.y }
}

const syncHabitatTransitionOrigin = (wetland) => {
  if (!habitatTransitionLayer || !wetland) return
  const origin = habitatTransitionOrigin(wetland)
  habitatTransitionLayer.style.setProperty('--habitat-origin-x', `${origin.x}px`)
  habitatTransitionLayer.style.setProperty('--habitat-origin-y', `${origin.y}px`)
}

const prepareHabitatDrawerRows = (items) => {
  const rows = new Map()
  items.forEach(({ bird }) => {
    const row = document.querySelector(`.habitat-bird-row[data-habitat-bird="${CSS.escape(bird.id)}"]`)
    if (!row) return
    row.classList.add('is-drawer-queued')
    row.disabled = true
    row.setAttribute('aria-hidden', 'true')
    rows.set(bird.id, row)
  })
  const section = rows.values().next().value?.closest('.habitat-bird-section') ?? null
  const progress = section?.querySelector('.habitat-drawer-progress') ?? null
  section?.classList.add('is-drawer-loading')
  if (progress) {
    progress.classList.add('is-active')
    progress.querySelector('small').textContent = `0/${rows.size}`
  }
  return { rows, section, progress }
}

const revealHabitatDrawerRow = (row) => {
  if (!row) return null
  row.classList.remove('is-drawer-queued', 'is-drawer-target')
  row.classList.add('is-drawer-received')
  row.disabled = false
  row.removeAttribute('aria-hidden')
  const animation = row.animate([
    { opacity: 0, transform: 'translate3d(-18px,0,0) scaleX(.94)', clipPath: 'inset(0 100% 0 0)', boxShadow: '0 14px 26px rgba(73,62,51,.2)' },
    { opacity: 1, transform: 'translate3d(3px,0,0) scaleX(1.01)', clipPath: 'inset(0 0 0 0)', boxShadow: '0 6px 15px rgba(73,62,51,.14)', offset: .72 },
    { opacity: 1, transform: 'translate3d(0,0,0) scaleX(1)', clipPath: 'inset(0 0 0 0)', boxShadow: 'inset 0 0 0 rgba(198,89,56,0)' },
  ], { duration: 460, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' })
  trackHabitatTransitionAnimation(animation)
  return animation
}

const runHabitatBirdTransition = async (wetland, token) => {
  if (!habitatTransitionLayer || token !== habitatTransitionToken || state.selectedWetland !== wetland.id) return
  const items = habitatTransitionBirds(wetland)
  if (!items.length) return
  const origin = habitatTransitionOrigin(wetland)
  syncHabitatTransitionOrigin(wetland)
  const mapRect = map.getContainer().getBoundingClientRect()
  const drawer = prepareHabitatDrawerRows(items)
  document.querySelector('.map-stage')?.classList.add('habitat-transition-active')
  habitatTransitionLayer.innerHTML = items.map(({ bird, path }, index) => {
    return `<figure class="habitat-transition-bird" data-transition-bird="${escapeHtml(bird.id)}" style="--transition-index:${index}" aria-hidden="true"><span class="habitat-transition-shadow"></span><img src="${escapeHtml(path)}" alt="" /><span class="habitat-transition-impact"></span></figure>`
  }).join('')
  const cards = [...habitatTransitionLayer.querySelectorAll('.habitat-transition-bird')]
  if (habitatMotionReduced()) {
    cards.forEach((card) => card.remove())
    drawer.rows.forEach((row) => revealHabitatDrawerRow(row))
    drawer.section?.classList.remove('is-drawer-loading')
    drawer.progress?.classList.remove('is-active')
    document.querySelector('.map-stage')?.classList.remove('habitat-transition-active')
    return
  }
  const landings = cards.map((card, index) => {
    const centeredIndex = index - ((cards.length - 1) / 2)
    const spread = Math.min(138, mapRect.width / (cards.length + 2))
    return {
      x: Math.min(mapRect.right - 126, Math.max(mapRect.left + 126, origin.x + centeredIndex * spread)),
      y: Math.min(mapRect.bottom - 126, Math.max(mapRect.top + 300, mapRect.top + mapRect.height * (.66 + (index % 2) * .055))),
    }
  })
  const dropAnimations = cards.map((card, index) => {
    const landing = landings[index]
    const direction = index % 2 === 0 ? -1 : 1
    const spawnX = landing.x + direction * (46 + index * 8)
    const spawnY = mapRect.top - 180 - index * 18
    const delay = index * 165
    const animation = card.animate([
      { opacity: 0, transform: `translate3d(${spawnX - 102}px, ${spawnY - 82}px, 0) rotate(${direction * 12}deg) scale(.72)`, filter: 'blur(5px)', offset: 0 },
      { opacity: 1, transform: `translate3d(${spawnX - 102}px, ${mapRect.top + 72 - 82}px, 0) rotate(${direction * 5}deg) scale(.92)`, filter: 'blur(0)', offset: .24 },
      { opacity: 1, transform: `translate3d(${landing.x - 102}px, ${landing.y - 82}px, 0) rotate(${direction * -1.5}deg) scale(1.08,.9)`, filter: 'blur(0)', offset: .78 },
      { opacity: 1, transform: `translate3d(${landing.x - 102}px, ${landing.y - 92}px, 0) rotate(${direction}deg) scale(.98,1.04)`, filter: 'blur(0)', offset: .9 },
      { opacity: 1, transform: `translate3d(${landing.x - 102}px, ${landing.y - 82}px, 0) rotate(0deg) scale(1)`, filter: 'blur(0)', offset: 1 },
    ], { duration: 780, delay, easing: 'cubic-bezier(.2,.78,.22,1)', fill: 'forwards' })
    trackHabitatTransitionAnimation(animation)
    const impact = card.querySelector('.habitat-transition-impact')?.animate([
      { opacity: 0, transform: 'translate(-50%,-50%) scale(.25)' },
      { opacity: .72, transform: 'translate(-50%,-50%) scale(.72)', offset: .22 },
      { opacity: 0, transform: 'translate(-50%,-50%) scale(1.7)' },
    ], { duration: 520, delay: delay + 560, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' })
    if (impact) trackHabitatTransitionAnimation(impact)
    const shadow = card.querySelector('.habitat-transition-shadow')?.animate([
      { opacity: 0, transform: 'translateX(-50%) scaleX(.35)' },
      { opacity: .58, transform: 'translateX(-50%) scaleX(1)', offset: .82 },
      { opacity: .38, transform: 'translateX(-50%) scaleX(.78)' },
    ], { duration: 780, delay, easing: 'cubic-bezier(.2,.78,.22,1)', fill: 'forwards' })
    if (shadow) trackHabitatTransitionAnimation(shadow)
    return animation.finished.then(() => token === habitatTransitionToken).catch(() => false)
  })
  const dropped = await Promise.all(dropAnimations)
  if (!dropped.every(Boolean) || token !== habitatTransitionToken) return
  if (!await habitatTransitionDelay(320, token)) return

  const collectAnimations = cards.map(async (card, index) => {
    if (!await habitatTransitionDelay(index * 220, token)) return false
    const birdId = card.dataset.transitionBird
    const row = drawer.rows.get(birdId)
    const target = row?.querySelector('.habitat-bird-thumb')
    const targetRect = target?.getBoundingClientRect()
    const end = targetRect && targetRect.bottom > 0 && targetRect.top < window.innerHeight
      ? { x: targetRect.left + targetRect.width / 2, y: targetRect.top + targetRect.height / 2 }
      : { x: mapRect.left - 42, y: mapRect.top + 178 + index * 58 }
    const landing = landings[index]
    const drawerMouth = { x: Math.max(end.x + 36, mapRect.left - 26), y: end.y }
    row?.classList.add('is-drawer-target')
    const animation = card.animate([
      { opacity: 1, transform: `translate3d(${landing.x - 102}px, ${landing.y - 82}px, 0) rotate(0deg) scale(1)`, filter: 'blur(0)', offset: 0 },
      { opacity: 1, transform: `translate3d(${landing.x - 102}px, ${landing.y - 112}px, 0) rotate(-3deg) scale(.94)`, filter: 'blur(0)', offset: .18 },
      { opacity: .98, transform: `translate3d(${drawerMouth.x - 102}px, ${drawerMouth.y - 82}px, 0) rotate(-7deg) scale(.58)`, filter: 'blur(.5px)', offset: .72 },
      { opacity: 0, transform: `translate3d(${end.x - 102}px, ${end.y - 82}px, 0) rotate(0deg) scale(.12,.28)`, filter: 'blur(2px)', offset: 1 },
    ], { duration: 720, easing: 'cubic-bezier(.3,.05,.18,1)', fill: 'forwards' })
    trackHabitatTransitionAnimation(animation)
    const arrived = await animation.finished.then(() => token === habitatTransitionToken).catch(() => false)
    if (!arrived) return false
    revealHabitatDrawerRow(row)
    if (drawer.progress) drawer.progress.querySelector('small').textContent = `${index + 1}/${drawer.rows.size}`
    return true
  })
  const collected = await Promise.all(collectAnimations)
  if (!collected.every(Boolean) || token !== habitatTransitionToken) return
  if (habitatTransitionLayer) habitatTransitionLayer.innerHTML = ''
  drawer.section?.classList.remove('is-drawer-loading')
  drawer.progress?.classList.remove('is-active')
  drawer.rows.forEach((row) => row.classList.remove('is-drawer-received'))
  document.querySelector('.map-stage')?.classList.remove('habitat-transition-active')
}

const startHabitatBirdTransition = (wetland) => {
  cancelHabitatBirdTransition()
  if (!wetland || window.innerWidth < 901) return
  const token = habitatTransitionToken
  habitatTransitionDelay(90, token).then((current) => {
    if (current) runHabitatBirdTransition(wetland, token)
  })
}

const habitatRoleRecordsFor = (wetlandId) => habitatBirdRolesByWetland.get(wetlandId) ?? []
const habitatBirdImageMarkup = (bird) => {
  const path = birdImagePath(bird, bird?.defaultSex || 'default')
  return path
    ? `<span class="habitat-bird-thumb"><img src="${escapeHtml(path)}" alt="" loading="eager" /></span>`
    : `<span class="habitat-bird-thumb is-empty" aria-hidden="true"><i></i><i></i><i></i></span>`
}
const habitatBirdSectionMarkup = (wetland, linkedBirds) => {
  if (window.innerWidth < 901) {
    const rows = linkedBirds.map((bird) => `<li><strong>${escapeHtml(bird.name)}</strong><span>${escapeHtml(bird.latin)} · ${escapeHtml(bird.protection)} · ${escapeHtml(bird.residency)}</span></li>`).join('')
    return rows ? `<details class="catalog-details"><summary>相关鸟类 ${linkedBirds.length} 种</summary><ul>${rows}</ul></details>` : ''
  }
  const roleRecords = habitatRoleRecordsFor(wetland.id)
  const roleByBird = new Map(roleRecords.map((record) => [record.birdId, record]))
  const allBirds = []
  const included = new Set()
  roleRecords.forEach((record) => {
    const bird = birdsById.get(record.birdId)
    if (bird && !included.has(bird.id)) { included.add(bird.id); allBirds.push(bird) }
  })
  linkedBirds.forEach((bird) => {
    if (!included.has(bird.id)) { included.add(bird.id); allBirds.push(bird) }
  })
  if (!allBirds.length) return ''
  const counts = habitatRoleOrder
    .map((role) => ({ role, count: roleRecords.filter((record) => record.roles.includes(role)).length }))
    .filter((item) => item.count)
  const countMarkup = counts.length
    ? `<div class="habitat-role-summary" aria-label="生境鸟种角色统计">${counts.map(({ role, count }) => `<span class="role-${role}"><i></i>${habitatRoleLabels[role]} <strong>${count}</strong></span>`).join('')}</div>`
    : ''
  const rows = allBirds.map((bird) => {
    const record = roleByBird.get(bird.id)
    const badges = record?.roles?.map((role) => `<span class="habitat-role-badge role-${role}">${habitatRoleLabels[role]}</span>`).join('') ?? ''
    const supportingCopy = record
      ? `<span class="habitat-bird-season">${escapeHtml(record.seasonWindow)}</span><p>${escapeHtml(record.summary)}</p>`
      : `<span class="habitat-bird-season">${escapeHtml([bird.group, bird.protection].filter((value) => value && !/待核|待补|未提供/.test(value)).join(' · '))}</span>`
    return `<button class="habitat-bird-row ${record ? 'has-role' : ''}" type="button" data-habitat-bird="${escapeHtml(bird.id)}" data-wetland-id="${escapeHtml(wetland.id)}">${habitatBirdImageMarkup(bird)}<span class="habitat-bird-copy"><span class="habitat-bird-title"><strong>${escapeHtml(bird.name)}</strong>${badges ? `<span class="habitat-role-badges">${badges}</span>` : ''}</span><em>${escapeHtml(bird.latin || '')}</em>${supportingCopy}</span><span class="habitat-bird-open" aria-hidden="true">›</span></button>`
  }).join('')
  return `<section class="habitat-bird-section"><header><span><small>此节点鸟种</small><strong>在这里的鸟</strong></span><span class="habitat-drawer-progress" aria-hidden="true"><i></i><small>0/0</small></span><b>${String(allBirds.length).padStart(2, '0')}</b></header>${countMarkup}<div class="habitat-bird-rows">${rows}</div></section>`
}
function renderDetail(wetland) {
  const detail = document.querySelector('#detail-panel')
  if (!wetland) {
    detail.classList.add('hidden')
    cancelHabitatBirdTransition()
    clearHabitatQuality()
    closeHabitatCloseup()
    renderAmapAssist(null)
    amapLiveGroup.clearLayers()
    renderSidebarChrome()
    syncNavigationLabel()
    return
  }
  const linkedCatalogBirds = catalogBirds.filter((bird) => birdWetlands(bird).includes(wetland.id))
  renderAmapAssist(null)
  amapLiveGroup.clearLayers()
  detail.classList.remove('hidden')
  const [anchorLongitude, anchorLatitude] = wetlandCoordinates(wetland)
  const waterClass = habitatWaterClasses[wetland.waterClass]
  const waterClassLabel = waterClass?.label || '其他水体'
  const protection = wetland.protection && !/来源表未提供|待核验|待补充/.test(wetland.protection) ? wetland.protection : ''
  const tags = [wetland.type, protection].filter(Boolean).map((value) => `<span>${escapeHtml(value)}</span>`).join('')
  const featuredCell = wetland.featuredSpecies?.length ? `<div class="detail-meta-cell detail-meta-wide"><span>特色物种</span><strong>${escapeHtml(wetland.featuredSpecies.join(' · '))}</strong></div>` : ''
  const qualityProfile = habitatQualityProfileMarkup(wetland)
  detail.innerHTML = `<h3 class="detail-name">${escapeHtml(wetland.name)}</h3><p class="detail-location">${escapeHtml(wetland.province)} · ${escapeHtml(wetland.flowSegment ?? '黄河流域')} <span>${anchorLatitude.toFixed(3)}°N, ${anchorLongitude.toFixed(3)}°E</span></p><div class="detail-tags">${tags}</div><button class="application-brief-trigger" type="button" data-application-brief-open="wetland" data-application-brief-target="${escapeHtml(wetland.id)}"><span>查看湿地资料</span><small>资料卡</small></button><div class="detail-meta-strip"><div class="detail-meta-cell"><span>水体分类</span><strong>${escapeHtml(waterClassLabel)}</strong></div><div class="detail-meta-cell"><span>鸟类记录</span><strong>${escapeHtml(wetland.totalBirds ?? '')}</strong></div>${featuredCell}</div>${qualityProfile}${habitatBirdSectionMarkup(wetland, linkedCatalogBirds)}`
  detail.querySelectorAll('[data-habitat-bird]').forEach((button) => button.addEventListener('click', () => selectBirdFromHabitat(button.dataset.habitatBird, button.dataset.wetlandId)))
  detail.querySelectorAll('[data-quality-year]').forEach((button) => button.addEventListener('click', () => setHabitatQualityYear(Number(button.dataset.qualityYear))))
  detail.querySelector('[data-quality-focus]')?.addEventListener('click', () => {
    const site = habitatQualitySiteFor(wetland.id)
    if (!site) return
    if (!state.habitatQualityActive || state.habitatQualitySiteId !== wetland.id) {
      openHabitatQuality(wetland.id, { year: state.habitatQualityYear })
      renderDetail(wetland)
      renderMarkers()
      return
    }
    focusHabitatQualityView(site)
  })
  detail.querySelector('[data-quality-closeup]')?.addEventListener('click', () => openHabitatCloseup(wetland, { animate: true }))
  renderSidebarChrome()
  syncNavigationLabel()
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character]))
}
const omitEditorialReviewNotes = (value, fallback = '') => {
  const clauses = String(value ?? '')
    .split(/(?<=[。；])/)
    .map((clause) => clause.trim())
    .filter((clause) => clause && !/(待复核|待确认|待审核|待核验|待补|直至复核|演示接口)/.test(clause))
  return clauses.join('') || fallback
}
const sourceToneClass = (tone) => ['authority', 'integration', 'derived', 'compiled', 'literature'].includes(tone) ? tone : 'compiled'
const sourceLinkMarkup = (link) => {
  if (!link?.url) return ''
  try {
    const url = new URL(link.url)
    if (!['http:', 'https:'].includes(url.protocol)) return ''
    const safeUrl = escapeHtml(url.href)
    return `<div class="map-source-link-row"><span class="map-source-url">${safeUrl}</span><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label || '查看来源')}</a></div>`
  } catch {
    return ''
  }
}
const renderMapSourcePanel = (ledger) => {
  const container = document.querySelector('#map-source-groups')
  if (!container) return
  const groups = Array.isArray(ledger?.display?.groups) ? ledger.display.groups : []
  if (!groups.length) {
    container.innerHTML = '<p class="map-source-error">来源台账暂不可用，请刷新后重试。</p>'
    return
  }
  container.innerHTML = groups.map((group, groupIndex) => {
    const items = Array.isArray(group.items) ? group.items : []
    const sortedItems = items
      .map((item, index) => ({ item, index }))
      .sort((a, b) => {
        const aHasUrl = Boolean(a.item?.url || a.item?.links?.some((link) => link?.url))
        const bHasUrl = Boolean(b.item?.url || b.item?.links?.some((link) => link?.url))
        return Number(bHasUrl) - Number(aHasUrl) || a.index - b.index
      })
      .map(({ item }) => item)
    const rows = sortedItems.map((item) => {
      const links = (Array.isArray(item.links) ? item.links : item.url ? [{ url: item.url, label: item.linkLabel }] : [])
        .map(sourceLinkMarkup)
        .filter(Boolean)
        .join('')
      return `<article class="map-source-item"><div class="map-source-item-meta"><span class="source-role ${sourceToneClass(item.tone)}">${escapeHtml(item.role || '专题资料')}</span>${item.year ? `<small>${escapeHtml(item.year)}</small>` : ''}</div><strong>${escapeHtml(item.title)}</strong>${item.credit ? `<span class="map-source-credit">${escapeHtml(item.credit)}</span>` : ''}${item.use ? `<p>${escapeHtml(item.use)}</p>` : ''}${links ? `<div class="map-source-links">${links}</div>` : ''}</article>`
    }).join('')
    return `<details class="map-source-group" ${groupIndex === 0 ? 'open' : ''}><summary><span><strong>${escapeHtml(group.title)}</strong><small>${escapeHtml(group.summary || '')}</small></span><em>${sortedItems.length} 项</em></summary><div class="map-source-group-body">${rows}</div></details>`
  }).join('')
}
fetch('/data/source-ledger.json')
  .then((response) => {
    if (!response.ok) throw new Error(`Source ledger HTTP ${response.status}`)
    return response.json()
  })
  .then(renderMapSourcePanel)
  .catch((error) => {
    console.warn('Map source ledger unavailable.', error)
    renderMapSourcePanel(null)
  })
function birdProtectionLabel(bird) {
  const value = String(bird?.protection || '').trim()
  return value && !/(待核|待补|未提供|未确认|未知)/.test(value) ? value : ''
}
function birdMatchesFilters(bird) {
  const query = state.birdSearch.trim().toLocaleLowerCase()
  const haystack = [bird.name, bird.latin, bird.group, bird.introduction, bird.wetlandText].join(' ').toLocaleLowerCase()
  return (!query || haystack.includes(query))
    && (state.birdGroup === 'all' || bird.group === state.birdGroup)
    && (state.birdProtection === 'all' || bird.protection === state.birdProtection)
    && (state.birdResidency === 'all' || bird.residency === state.birdResidency)
    && (state.birdStatus === 'all' || (bird.tier ?? 'catalog') === state.birdStatus)
}
function buildBirdFilters() {
  const fields = [
    ['#bird-group-filter', [...new Set(explorerBirds.map((bird) => bird.group).filter(Boolean))].sort()],
    ['#bird-protection-filter', [...new Set(explorerBirds.map((bird) => bird.protection).filter(Boolean))].sort()],
    ['#bird-residency-filter', [...new Set(explorerBirds.map((bird) => bird.residency).filter(Boolean))].sort()],
  ]
  fields.forEach(([selector, values]) => {
    const select = document.querySelector(selector)
    if (!select) return
    select.insertAdjacentHTML('beforeend', values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join(''))
  })
}
function selectBirdFromHabitat(id, wetlandId) {
  if (!birdsById.has(id) || !wetlandsById.has(wetlandId)) return
  state.habitatBirdReturnWetlandId = wetlandId
  cancelHabitatBirdTransition()
  closeHabitatCloseup()
  state.selectedWetland = null
  switchView('bird', { history: false })
  selectBird(id, { preserveHabitatReturn: true, history: false })
  writeNavigationState()
}
function selectBird(id, { preserveHabitatReturn = false, history = true } = {}) {
  map.stop()
  setCatalogFullscreen(false)
  birdCardAudio?.pause()
  if (!preserveHabitatReturn) state.habitatBirdReturnWetlandId = null
  state.selectedBird = id
  state.selectedWetland = null
  const shouldPushNavigation = history && !restoringNavigation && Boolean(birdsById.get(id))
  setLegendCollapsed(true)
  renderDetail(null)
  renderBirdDetail(birdsById.get(id))
  renderBirdList(); renderMarkers(); updatePanel()
  if (shouldPushNavigation) writeNavigationState()
  const bird = birdsById.get(id)
  const points = birdWetlands(bird).map((wetlandId) => wetlands.find((wetland) => wetland.id === wetlandId)).filter(Boolean)
  if (!points.length) return
  const pointBounds = L.latLngBounds(points.map(wetlandLatLng))
  const fitZoom = points.length > 1
    ? map.getBoundsZoom(pointBounds, false, [focusPadding.x, focusPadding.y])
    : map.getZoom()
  const targetZoom = Math.min(focusMaxZoom, Math.max(studyMinZoom + 0.45, fitZoom))
  const targetCenter = clampFocusCenter(pointBounds.getCenter(), targetZoom)
  map.flyTo(targetCenter, targetZoom, { duration: 0.58, easeLinearity: 0.22 })
}
function birdImageMarkup(bird, className = '', sex = bird?.defaultSex || 'default') {
  const path = birdImagePath(bird, sex)
  if (!path) {
    const status = birdImageStatus(bird)
    const label = status === 'reference-photo' ? '参考图已归档' : status === 'generated-plate' ? '生成画像' : sex === 'female' ? '暂无雌性画像' : '暂无画像'
    return `<div class="bird-image-placeholder ${className}" aria-label="${escapeHtml(bird.name)}${label}"><span>${label}</span><small>${escapeHtml(bird.latin)}</small></div>`
  }
  const status = birdImageStatus(bird)
  const hasSexVariants = Boolean(bird?.imageVariants?.male && bird?.imageVariants?.female)
  const sexLabel = sex === 'female' ? '雌性' : '雄性'
  const sexSuffix = hasSexVariants ? `（${sexLabel}）` : ''
  const loading = className.includes('bird-detail-image') ? 'eager' : 'lazy'
  return `<div class="bird-image-frame ${className} image-status-${status}"><img data-bird-image="${escapeHtml(bird.id)}" data-bird-sex="${sex}" src="${escapeHtml(path)}" alt="${escapeHtml(bird.name)}${sexSuffix}" loading="${loading}" /></div>`
}
function bindBirdImageFallback(container) {
  container?.querySelectorAll('img[data-bird-image]').forEach((image) => {
    image.addEventListener('error', () => {
      const bird = birdsById.get(image.dataset.birdImage)
      if (!bird) return
      const placeholder = document.createElement('div')
      placeholder.className = 'bird-image-placeholder'
      placeholder.setAttribute('aria-label', `${bird.name}画像加载失败`)
      placeholder.innerHTML = `<span>画像加载失败</span><small>${escapeHtml(bird.latin)}</small>`
      image.closest('.bird-image-frame')?.replaceWith(placeholder)
    }, { once: true })
  })
}
function audioStatusLabel(audio) {
  if (!audio) return '暂无本地录音'
  if (audio.status === 'local') return '本地音频'
  if (audio.status === 'source-only') return '仅保留来源'
  if (audio.status === 'needs-authorized-file') return '来源可查'
  return '暂无本地录音'
}
function birdAudioMarkup(bird) {
  const audio = bird?.audio
  if (!audio || audio.status !== 'local' || !audio.localPath) return ''
  const sourceUrl = audio.sourcePage || audio.macaulayUrl
  const sourceLink = sourceUrl
    ? `<a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">打开官方来源</a>`
    : ''
  const metadata = [audio.title, audio.recordist, audio.location, audio.recordedDate].filter(Boolean).map(escapeHtml).join(' · ')
  return `<section class="bird-audio-block" data-bird-audio-block><div class="bird-audio-heading"><span>物种声音</span><strong>${escapeHtml(audioStatusLabel(audio))}</strong></div><div class="bird-audio-player" data-audio-player data-bird-name="${escapeHtml(bird.name)}"><audio data-bird-audio preload="metadata" aria-label="播放${escapeHtml(bird.name)}声音"><source src="${escapeHtml(audio.localPath)}" type="${escapeHtml(audio.contentType || 'audio/mpeg')}" /></audio><button class="bird-audio-toggle" type="button" data-audio-toggle aria-label="播放${escapeHtml(bird.name)}声音" aria-pressed="false"><svg class="audio-icon-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2 12.5 8 5 12.8Z" fill="currentColor"/></svg><svg class="audio-icon-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.6 3.5h2.5v9H4.6zm4.3 0h2.5v9H8.9z" fill="currentColor"/></svg></button><div class="bird-audio-track" data-audio-track role="slider" aria-label="播放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0"><span class="bird-audio-fill" data-audio-fill></span></div><span class="bird-audio-time"><b data-audio-current>0:00</b><i>/</i><b data-audio-duration>--:--</b></span></div><p class="bird-audio-meta">${metadata || '代表性录音'}${sourceLink ? ` · ${sourceLink}` : ''}</p><p class="bird-audio-fallback" data-audio-fallback hidden>本地音频加载失败。${sourceLink}</p></section>`
}

let birdCardAudio = null
let birdCardAudioId = null
const syncBirdCardAudioMarks = () => {
  const playing = birdCardAudio && !birdCardAudio.paused
  document.querySelectorAll('[data-bird-audio]').forEach((mark) => {
    const active = playing && mark.dataset.birdAudio === birdCardAudioId
    mark.textContent = active ? '暂停' : '声音'
    mark.setAttribute('aria-label', active ? '暂停声音' : '播放鸟类声音')
    mark.setAttribute('aria-pressed', String(active))
    mark.classList.toggle('is-playing', active)
  })
}
const toggleBirdCardAudio = (birdId) => {
  const bird = birdsById.get(birdId)
  const path = bird?.audio?.status === 'local' ? bird.audio.localPath : null
  if (!path) return
  if (birdCardAudio && birdCardAudioId === birdId) {
    if (birdCardAudio.paused) birdCardAudio.play().catch(() => {})
    else birdCardAudio.pause()
    syncBirdCardAudioMarks()
    return
  }
  birdCardAudio?.pause()
  birdCardAudio = new Audio(path)
  birdCardAudioId = birdId
  birdCardAudio.addEventListener('play', syncBirdCardAudioMarks)
  birdCardAudio.addEventListener('pause', syncBirdCardAudioMarks)
  birdCardAudio.addEventListener('ended', syncBirdCardAudioMarks)
  birdCardAudio.play().catch(() => syncBirdCardAudioMarks())
  syncBirdCardAudioMarks()
}
function formatAudioTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
function bindBirdAudioFallback(container) {
  container?.querySelectorAll('audio[data-bird-audio]').forEach((audio) => {
    const block = audio.closest('[data-bird-audio-block]')
    const player = block?.querySelector('[data-audio-player]')
    const toggle = block?.querySelector('[data-audio-toggle]')
    const track = block?.querySelector('[data-audio-track]')
    const fill = block?.querySelector('[data-audio-fill]')
    const current = block?.querySelector('[data-audio-current]')
    const duration = block?.querySelector('[data-audio-duration]')
    const fallback = block?.querySelector('[data-audio-fallback]')
    if (!player || !toggle || !track || !fill) return
    const sync = () => {
      const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0
      const ratio = total ? Math.min(1, Math.max(0, audio.currentTime / total)) : 0
      fill.style.width = `${ratio * 100}%`
      track.setAttribute('aria-valuenow', String(Math.round(ratio * 100)))
      if (current) current.textContent = formatAudioTime(audio.currentTime)
      if (duration) duration.textContent = total ? formatAudioTime(total) : '--:--'
      const playing = !audio.paused && !audio.ended
      player.classList.toggle('is-playing', playing)
      player.classList.toggle('is-ready', Boolean(total))
      toggle.setAttribute('aria-pressed', String(playing))
      toggle.setAttribute('aria-label', playing ? '暂停声音' : `播放${player.dataset.birdName || '鸟类'}声音`)
    }
    const seekFromClientX = (clientX) => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return
      const rect = track.getBoundingClientRect()
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
      audio.currentTime = ratio * audio.duration
      sync()
    }
    toggle.addEventListener('click', () => {
      if (audio.paused || audio.ended) audio.play().catch(() => {})
      else audio.pause()
    })
    track.addEventListener('click', (event) => seekFromClientX(event.clientX))
    track.addEventListener('keydown', (event) => {
      if (!Number.isFinite(audio.duration) || !audio.duration) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      const delta = event.key === 'ArrowRight' ? 5 : -5
      audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + delta))
      sync()
    })
    audio.addEventListener('loadedmetadata', sync)
    audio.addEventListener('durationchange', sync)
    audio.addEventListener('timeupdate', sync)
    audio.addEventListener('play', sync)
    audio.addEventListener('pause', sync)
    audio.addEventListener('ended', sync)
    audio.addEventListener('error', () => {
      player.hidden = true
      if (fallback) fallback.hidden = false
    }, { once: true })
    sync()
  })
}
function renderWetlandSearch() {
  const list = document.querySelector('#wetland-search-list')
  const input = document.querySelector('#wetland-search')
  if (!list || !input) return
  const query = input.value.trim().toLowerCase()
  const matched = wetlands
    .filter((wetland) => !query || `${wetland.name} ${wetland.province ?? ''} ${wetland.flowSegment ?? ''}`.toLowerCase().includes(query))
    .slice(0, query ? 14 : 8)
  list.innerHTML = matched.length
    ? matched.map((wetland) => `<button type="button" class="wetland-search-item" data-wetland-id="${escapeHtml(wetland.id)}"><span><strong>${escapeHtml(wetland.name)}</strong><small>${escapeHtml(wetland.province ?? '')} · ${escapeHtml(wetland.flowSegment ?? '黄河流域')}</small></span><i aria-hidden="true">›</i></button>`).join('')
    : '<p class="wetland-search-empty">未找到匹配湿地</p>'
  list.querySelectorAll('[data-wetland-id]').forEach((button) => button.addEventListener('click', () => selectWetland(button.dataset.wetlandId)))
}
function renderBirdList() {
  const list = document.querySelector('#bird-list')
  const summary = document.querySelector('#bird-list-summary')
  if (!list) return
  const filtered = explorerBirds
    .filter(birdMatchesFilters)
    .sort((a, b) => (Number(b.tier === 'primary') - Number(a.tier === 'primary')) || ((a.primaryRank ?? 999) - (b.primaryRank ?? 999)) || (Number(b.occurrenceCount ?? birdWetlands(b).length) - Number(a.occurrenceCount ?? birdWetlands(a).length)) || a.name.localeCompare(b.name, 'zh-CN'))
  if (summary) summary.textContent = `收录 ${explorerBirds.length} 条`
  list.innerHTML = filtered.map((bird) => {
    const isSelected = state.selectedBird === bird.id
    const protection = birdProtectionLabel(bird)
    const nodeCount = birdWetlands(bird).length
    const audioMark = bird.audio?.status === 'local' && bird.audio.localPath
      ? `<button class="bird-audio-mark" type="button" data-bird-audio="${escapeHtml(bird.id)}" title="播放${escapeHtml(bird.name)}声音" aria-label="播放鸟类声音" aria-pressed="false">声音</button>`
      : ''
    return `<article class="bird-card ${isSelected ? 'selected' : ''}" data-bird="${escapeHtml(bird.id)}" tabindex="0" role="button" aria-label="查看${escapeHtml(bird.name)}资料">${birdImageMarkup(bird, 'bird-card-image', bird.defaultSex || 'default')}${audioMark}<span class="bird-card-copy"><strong>${escapeHtml(bird.name)}${protection ? `<em>${escapeHtml(protection)}</em>` : ''}</strong><small>${escapeHtml(bird.latin)}</small><span class="bird-card-meta"><i style="--bird-color:${birdColor(bird)}"></i>${escapeHtml(bird.group || '候鸟')}${nodeCount ? ` · ${nodeCount} 个节点` : ''}</span></span></article>`
  }).join('') || '<div class="bird-empty">没有符合条件的物种记录</div>'
  bindBirdImageFallback(list)
  list.querySelectorAll('[data-bird]').forEach((card) => {
    card.addEventListener('click', () => selectBird(card.dataset.bird))
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectBird(card.dataset.bird) }
    })
  })
  list.querySelectorAll('[data-bird-audio]').forEach((button) => {
    button.addEventListener('click', (event) => { event.stopPropagation(); toggleBirdCardAudio(button.dataset.birdAudio) })
    button.addEventListener('keydown', (event) => event.stopPropagation())
  })
  syncBirdCardAudioMarks()
}
function renderBirdDetail(bird) {
  const panel = document.querySelector('#bird-detail-panel')
  if (!panel) return
  if (!bird) { panel.querySelectorAll('audio').forEach((audio) => audio.pause()); panel.classList.add('hidden'); panel.innerHTML = ''; renderSidebarChrome(); return }
  panel.querySelectorAll('audio').forEach((audio) => audio.pause())
  const mapped = birdWetlands(bird).map((id) => wetlands.find((wetland) => wetland.id === id)).filter(Boolean)
  panel.classList.remove('hidden')
  const imageVariants = bird?.imageVariants || {}
  const hasSexVariants = Boolean(imageVariants.male && imageVariants.female)
  const detailHero = hasSexVariants
    ? `<div class="bird-sex-stack" data-sex-stack data-active-sex="male" aria-label="${escapeHtml(bird.name)}雌雄画像">
        <div class="bird-sex-layer is-active" data-sex-layer="male">${birdImageMarkup(bird, 'bird-detail-image', 'male')}</div>
        <div class="bird-sex-layer" data-sex-layer="female">${birdImageMarkup(bird, 'bird-detail-image', 'female')}</div>
        <button class="bird-sex-toggle" type="button" data-sex-toggle aria-pressed="false"><span class="bird-sex-toggle-kicker">性别形态</span><strong data-sex-current>雄性</strong><span class="bird-sex-toggle-hint">点击切换</span></button>
      </div>`
    : birdImageMarkup(bird, 'bird-detail-image')
  const detailTags = [bird.protection, bird.iucn, bird.residency]
    .filter((value) => value && !/(待核|待补|待确认|待复核)/.test(value))
    .map((value) => `<span>${escapeHtml(value)}</span>`).join('')
  panel.innerHTML = `<div class="bird-detail-top"><span class="section-kicker">物种档案</span></div><div class="bird-detail-hero ${hasSexVariants ? 'has-sex-toggle' : ''}">${detailHero}</div><div class="bird-detail-kicker">${escapeHtml(bird.group || '候鸟')}</div><h3>${escapeHtml(bird.name)}</h3><p class="bird-detail-latin">${escapeHtml(bird.latin)}</p>${detailTags ? `<div class="bird-detail-tags">${detailTags}</div>` : ''}<p class="bird-detail-intro">${escapeHtml(bird.introduction || bird.note || '')}</p><button class="application-brief-trigger" type="button" data-application-brief-open="bird" data-application-brief-target="${escapeHtml(bird.id)}"><span>生成物种科普卡</span><small>物种科普卡</small></button>${birdAudioMarkup(bird)}<div class="bird-info-block"><div class="bird-info-heading"><span>黄河关联湿地</span><strong>${mapped.length ? String(mapped.length).padStart(2, '0') : '—'}</strong></div>${mapped.length ? `<div class="bird-wetland-chips">${mapped.map((wetland) => `<span>${escapeHtml(wetland.name)}</span>`).join('')}</div>` : ''}</div><div class="bird-info-block"><div class="bird-info-heading"><span>分布记录</span></div><p class="bird-detail-text">${escapeHtml(bird.distribution || bird.wetlandText || '')}</p></div>`
  bindBirdImageFallback(panel)
  bindBirdAudioFallback(panel)
  const sexStack = panel.querySelector('[data-sex-stack]')
  const sexToggle = panel.querySelector('[data-sex-toggle]')
  if (sexStack && sexToggle) {
    sexToggle.addEventListener('click', () => {
      const sex = sexStack.dataset.activeSex === 'female' ? 'male' : 'female'
      sexStack.dataset.activeSex = sex
      sexStack.querySelectorAll('[data-sex-layer]').forEach((layer) => layer.classList.toggle('is-active', layer.dataset.sexLayer === sex))
      sexToggle.setAttribute('aria-pressed', String(sex === 'female'))
      const current = sexToggle.querySelector('[data-sex-current]')
      if (current) current.textContent = sex === 'female' ? '雌性' : '雄性'
      sexToggle.classList.toggle('is-female', sex === 'female')
    })
  }
  renderSidebarChrome()
}
function buildTermTrack() { document.querySelector('#term-track').innerHTML = terms.map((term, index) => `<span class="term-tick ${index === state.termIndex ? 'current' : ''}" style="--i:${index}" title="${term} · ${escapeHtml(termDate(index).lunar)}"><i></i><b>${term}</b></span>`).join('') }
function renderTermUI() {
  document.querySelector('#term-name').textContent = terms[state.termIndex]
  document.querySelector('#ensemble-term-title')?.replaceChildren(document.createTextNode(terms[state.termIndex]))
  const date = termDate(state.termIndex)
  document.querySelector('#term-index').textContent = date.lunar
  document.querySelector('#term-index').title = `${date.gregorian} · ${solarTermsData.cycleYear || '节气年'}`
  const slider = document.querySelector('#term-slider')
  const individualTimeline = desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' && state.experienceJourneyActive
  if (slider) {
    slider.min = '0'
    slider.max = individualTimeline ? String(MIGRATION_DURATION_IN_FRAMES - 1) : '23'
    slider.step = '1'
    slider.value = String(individualTimeline ? state.migrationFrame : state.termIndex)
  }
  const presentBirds = state.migrationMode === 'group' ? activeMigrationBirds() : primaryBirds.filter((bird) => birdIsPresent(bird))
  const termStatus = document.querySelector('#term-status')
  if (termStatus) termStatus.textContent = state.migrationMode === 'group'
    ? ''
    : `${journeyProfile()?.name || getExperienceBird()?.name || '当前物种'} · ${terms[state.termIndex]}${individualTimeline ? ` · ${(storkBehaviorEnabled() ? storkJourneyScore.secondsForFrame(state.migrationFrame) : state.migrationFrame / MIGRATION_FPS).toFixed(1)}s` : ''}`
  document.querySelectorAll('.term-tick').forEach((tick, index) => tick.classList.toggle('current', index === state.termIndex))
  document.querySelector('#term-track')?.style.setProperty('--term-progress', `${(individualTimeline ? state.migrationFrame / Math.max(1, MIGRATION_DURATION_IN_FRAMES - 1) : state.termIndex / 23) * 100}%`)
  if (state.ensembleScoreOpen) renderEnsembleScore()
  updateMapState()
}
function metricDisplay(metric, scenario = state.experienceScenario) {
  if (!metric) return { label: '暂无数据', value: '—', tone: 'pending', note: '当前未收录定量指标' }
  const value = scenario === 'protected' && Number.isFinite(metric.protectedValue) ? metric.protectedValue : metric.value
  if (!Number.isFinite(value)) return { label: '暂无数据', value: '—', tone: 'pending', note: '当前未收录定量指标' }
  return { label: `${value}/5`, value, tone: value >= 4 ? 'high' : value >= 3 ? 'medium' : 'low', note: scenario === 'protected' && metric.protectedValue ? '保护情景推演' : metric.status === 'illustrative' ? '示范性推演' : '来源指标' }
}
function renderEnsembleSources() {
  const list = document.querySelector('#ensemble-source-list')
  if (!list || list.dataset.ready === 'true') return
  const sourceKindOrder = ['species-account', 'wetland-network', 'flyway-context', 'tracking-repository', 'china-policy']
  const uniqueSources = []
  const seen = new Set()
  migrationSourceById.forEach((source) => {
    if (!source?.id || seen.has(source.id)) return
    seen.add(source.id)
    uniqueSources.push(source)
  })
  const sourceGroups = sourceKindOrder.map((kind) => ({
    kind,
    label: migrationSourceKindLabels[kind],
    sources: uniqueSources.filter((source) => source.kind === kind),
  })).filter((group) => group.sources.length)
  const levelLabels = {
    'species-direct': '物种直接证据',
    'taxon-direct': '类群直接证据',
    'regional-proxy': '区域代理证据',
    'flyway-proxy': '迁飞区代理证据',
  }
  const evidenceGroup = {
    kind: 'migration-threat-evidence',
    label: '迁徙威胁量化证据',
    sources: migrationThreatEvidence,
  }
  const evidenceMarkup = `<section class="ensemble-source-group ensemble-threat-evidence"><div class="ensemble-source-group-heading"><span>${evidenceGroup.label}</span></div><p class="ensemble-source-evidence-note">数值用于表达趋势、样本覆盖或潜在暴露，不等同于单只鸟的死亡概率。节气点为代表性季节锚点。</p><div class="ensemble-source-items">${evidenceGroup.sources.map((source) => {
    const value = Array.isArray(source.value) ? source.value.join('–') : source.value
    const metric = value === null || value === undefined ? '定性证据' : `${value} ${source.unit || ''}`.trim()
    const doiUrl = source.doi ? `https://doi.org/${source.doi}` : ''
    return `<article class="evidence-item ensemble-source-item"><div class="ensemble-evidence-meta"><span class="source-role literature">${escapeHtml(levelLabels[source.evidenceLevel] || '证据记录')}</span>${source.period ? `<small>${escapeHtml(source.period)}</small>` : ''}</div><strong>${escapeHtml(source.metric || source.threat)}</strong><span class="ensemble-evidence-value">${escapeHtml(metric)}</span><small>${escapeHtml(source.note || '')}</small>${doiUrl ? `<a href="${doiUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.source || '查看论文来源')} ↗</a>` : ''}</article>`
  }).join('')}</div></section>`
  list.innerHTML = sourceGroups.map((group) => `<section class="ensemble-source-group"><div class="ensemble-source-group-heading"><span>${escapeHtml(group.label)}</span></div><div class="ensemble-source-items">${group.sources.map((source) => {
    const host = String(source.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '')
    return `<article class="evidence-item ensemble-source-item"><strong>${escapeHtml(source.title || host)}</strong><span>${escapeHtml(host)}</span><small>${escapeHtml(source.note || '用于群像资料的交叉核对。')}</small>${source.url ? `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">打开网站 ↗</a>` : ''}</article>`
  }).join('')}</div></section>`).join('') + evidenceMarkup
  list.dataset.ready = 'true'
}
let ensembleDashboardSavedView = null
const ensembleDashboardMapPadding = () => {
  const mapRect = map.getContainer().getBoundingClientRect()
  const sidebarRect = document.querySelector('.sidebar')?.getBoundingClientRect()
  const timelineRect = document.querySelector('.timeline')?.getBoundingClientRect()
  const left = sidebarRect ? Math.max(0, sidebarRect.right - mapRect.left) + 16 : 16
  const bottom = timelineRect ? Math.max(0, mapRect.bottom - timelineRect.top) + 14 : 18
  return {
    paddingTopLeft: L.point(Math.round(left), 16),
    paddingBottomRight: L.point(18, Math.round(bottom)),
  }
}
const fitEnsembleDashboardBasin = ({ animate = true } = {}) => {
  // The sidebar floats above the map, so the basin must be fitted into the
  // visible strip on its right rather than into the full map container.
  map.setMaxBounds(null)
  map.setMinZoom(3)
  const { paddingTopLeft, paddingBottomRight } = ensembleDashboardMapPadding()
  // Leave breathing room around the basin so the whole Yellow River frame
  // reads at a glance rather than pressing against the sidebar and timeline.
  const dashboardBounds = basinBounds.pad(0.05)
  const fitZoom = map.getBoundsZoom(dashboardBounds, false, paddingTopLeft.clone().add(paddingBottomRight))
  if (!Number.isFinite(fitZoom)) return
  const dashboardMinZoom = Math.min(studyMinZoom, Math.max(3, Math.floor((fitZoom - 0.01) * 4) / 4))
  map.setMinZoom(dashboardMinZoom)
  map.fitBounds(dashboardBounds, {
    paddingTopLeft,
    paddingBottomRight,
    animate,
    duration: animate ? 0.55 : 0,
  })
}
const releaseEnsembleDashboardMapView = ({ restoreView = false } = {}) => {
  const saved = ensembleDashboardSavedView
  ensembleDashboardSavedView = null
  map.setMinZoom(studyMinZoom)
  map.setMaxBounds(studyBounds)
  if (restoreView && saved) {
    map.setView(saved.center, Math.max(studyMinZoom, saved.zoom), { animate: true, duration: 0.5 })
  }
}
function setEnsembleDashboardExpanded(expanded) {
  const next = Boolean(expanded)
  if (next && !state.ensembleDashboardExpanded) {
    ensembleDashboardSavedView = { center: map.getCenter(), zoom: map.getZoom() }
  }
  state.ensembleDashboardExpanded = next
  document.querySelector('.shell')?.classList.toggle('ensemble-dashboard-open', state.ensembleDashboardExpanded)
  renderEnsemblePanel()
  const roster = document.querySelector('#ensemble-roster')
  if (roster) roster.scrollTop = 0
  window.requestAnimationFrame(() => {
    map.invalidateSize({ pan: false })
    if (next) fitEnsembleDashboardBasin({ animate: true })
    else releaseEnsembleDashboardMapView({ restoreView: true })
    renderMigrationEnsemble()
  })
}
const ensembleRosterRoute = (record) => {
  const event = migrationArrowEvent(record)
  if (event) {
    const narrative = ensembleFlightNarrative(record, event)
    return { origin: narrative.originShort, destination: narrative.destinationShort, originFull: narrative.origin, destinationFull: narrative.destination }
  }
  const research = migrationResearchById.get(record.birdId)
  const northbound = state.termIndex <= 11
  const origin = northbound ? research?.winteringArea || record.winteringArea : research?.breedingArea || record.breedingArea
  const destination = northbound ? research?.breedingArea || record.breedingArea : research?.winteringArea || record.winteringArea
  return { origin: ensembleCompactLocation(origin), destination: ensembleCompactLocation(destination), originFull: origin, destinationFull: destination }
}
const ensembleRosterRowMarkup = ({ record, point }, expanded = false) => {
  const bird = primaryBirdById.get(record.birdId) || birdsById.get(record.birdId)
  const imagePath = birdImagePath(bird, bird?.defaultSex || 'default')
  const phase = point?.phase || 'absent'
  const statusLabel = point?.phase ? migrationStateLabels[point.phase] : '流域外'
  const subLabel = point?.stayType ? migrationStayTypeLabels[point.stayType] : ''
  const location = point?.presence === 'inside' ? point.locationName : `流域外${point?.outsideRegion ? ` · ${point.outsideRegion}` : ''}`
  const active = state.ensembleFocusBirdId === record.birdId
  const rowClasses = `ensemble-bird-row phase-${phase} state-${point?.stayType || phase} ${expanded ? 'is-dashboard-row' : ''} ${point?.presence === 'outside' ? 'is-outside' : ''} ${active ? 'active' : ''}`
  const imageMarkup = imagePath ? `<img src="${escapeHtml(imagePath)}" alt="" />` : '<span class="ensemble-bird-dot"></span>'
  if (expanded) {
    const badgeLabel = point?.presence === 'inside' ? (subLabel || statusLabel) : '流域外'
    const place = point?.presence === 'inside' ? location : point?.outsideRegion || location
    const route = ensembleRosterRoute(record)
    const tooltip = [record.name, badgeLabel, place, `来源 ${route.originFull}`, `去往 ${route.destinationFull}`].filter(Boolean).join(' · ')
    return `<button type="button" class="${rowClasses}" data-ensemble-bird="${escapeHtml(record.birdId)}" title="${escapeHtml(tooltip)}">${imageMarkup}<span class="dashboard-bird-copy"><strong>${escapeHtml(record.name)}</strong><small>${escapeHtml(place || '流域外')}</small></span><em class="ensemble-state-badge phase-${phase} state-${point?.stayType || phase}"><b>${escapeHtml(badgeLabel)}</b></em></button>`
  }
  return `<button type="button" class="${rowClasses}" data-ensemble-bird="${escapeHtml(record.birdId)}">${imageMarkup}<span><strong>${escapeHtml(record.name)}</strong><small>${escapeHtml(location)}</small></span><em class="ensemble-state-badge phase-${phase} state-${point?.stayType || phase}"><b>${escapeHtml(statusLabel)}</b>${subLabel ? `<small>${escapeHtml(subLabel)}</small>` : ''}</em></button>`
}
function renderEnsemblePanel() {
  // 总台要回答“流域内现在有哪些鸟”，因此展开时纳入全年留居鸟；
  // 折叠态仍聚焦迁徙鸟，避免与迁徙叙事、路线统计混在一起。
  const rows = (state.ensembleDashboardExpanded ? migrationBirds : migratoryBirds).map((record) => ({ record, point: migrationTermRecord(record) }))
  const active = rows.filter(({ point }) => point?.presence === 'inside')
  const moving = rows.filter(({ point }) => ['arrival', 'departure'].includes(point?.phase))
  const counts = {
    arrival: active.filter(({ point }) => point.phase === 'arrival').length,
    stopover: active.filter(({ point }) => point.phase === 'stay' && point.stayType === 'stopover').length,
    breeding: active.filter(({ point }) => point.phase === 'stay' && point.stayType === 'breeding').length,
    wintering: active.filter(({ point }) => point.phase === 'stay' && point.stayType === 'wintering').length,
    resident: active.filter(({ point }) => point.phase === 'stay' && point.stayType === 'resident').length,
    departure: active.filter(({ point }) => point.phase === 'departure').length,
  }
  document.querySelector('.shell')?.classList.toggle('ensemble-dashboard-open', state.ensembleDashboardExpanded)
  document.querySelector('#open-ensemble-dashboard')?.setAttribute('aria-expanded', String(state.ensembleDashboardExpanded))
  const dashboardTerm = document.querySelector('#ensemble-dashboard-term')
  if (dashboardTerm) dashboardTerm.textContent = terms[state.termIndex]
  const dashboardSummary = document.querySelector('#ensemble-dashboard-summary')
  if (dashboardSummary) {
    const statusSummary = [
      counts.arrival ? `到达 ${counts.arrival}` : '',
      counts.stopover ? `停歇 ${counts.stopover}` : '',
      counts.breeding ? `繁殖 ${counts.breeding}` : '',
      counts.wintering ? `越冬 ${counts.wintering}` : '',
      counts.resident ? `留居 ${counts.resident}` : '',
      counts.departure ? `离开 ${counts.departure}` : '',
    ].filter(Boolean).join(' · ')
    dashboardSummary.textContent = `流域内 ${active.length} 种全部列出${statusSummary ? ` · ${statusSummary}` : ''} · 流域外 ${rows.length - active.length} 种`
  }
  const phaseCounts = document.querySelector('#ensemble-phase-counts')
  if (phaseCounts) phaseCounts.innerHTML = `<div class="phase-arrival"><span>到达</span><strong>${String(counts.arrival).padStart(2, '0')}</strong></div><div class="phase-stopover"><span>停歇</span><strong>${String(counts.stopover).padStart(2, '0')}</strong></div><div class="phase-breeding"><span>繁殖/留居</span><strong>${String(counts.breeding + counts.resident).padStart(2, '0')}</strong></div><div class="phase-wintering"><span>越冬</span><strong>${String(counts.wintering).padStart(2, '0')}</strong></div><div class="phase-departure"><span>离开</span><strong>${String(counts.departure).padStart(2, '0')}</strong></div>`
  const currentLabel = document.querySelector('#ensemble-current-label')
  if (currentLabel) currentLabel.textContent = active.length ? `${active.length} 种在流域内` : '暂无地图内记录'
  document.querySelector('#ensemble-term-title')?.replaceChildren(document.createTextNode(terms[state.termIndex]))
  const roster = document.querySelector('#ensemble-roster')
  const filter = state.ensembleFilter || 'all'
  const filtered = state.ensembleDashboardExpanded ? rows : rows.filter(({ point }) => filter === 'inside' ? point?.presence === 'inside' : filter === 'moving' ? ['arrival', 'departure'].includes(point?.phase) : filter === 'staying' ? point?.phase === 'stay' : true)
  const phaseOrder = { arrival: 0, departure: 1, stay: 2, absent: 3 }
  if (roster) {
    const previousScrollTop = roster.scrollTop
    if (state.ensembleDashboardExpanded) {
      const insideRows = filtered.filter(({ point }) => point?.presence === 'inside')
      const outsideRows = filtered.filter(({ point }) => point?.presence !== 'inside')
      const stayRows = (stayType) => insideRows.filter(({ point }) => point?.phase === 'stay' && point?.stayType === stayType)
      const dashboardGroupColors = { arrival: '#b08a4e', stopover: '#4b8583', breeding: '#9b7650', wintering: '#607fa1', resident: '#6c8d76', departure: '#c76f55' }
      const dashboardGroups = [
        { key: 'arrival', label: '到达', note: '正在进入流域', rows: insideRows.filter(({ point }) => point?.phase === 'arrival') },
        { key: 'stopover', label: '停歇', note: '过境补给', rows: stayRows('stopover') },
        { key: 'breeding', label: '繁殖', note: '流域内繁殖 / 育雏', rows: stayRows('breeding') },
        { key: 'wintering', label: '越冬', note: '在流域内越冬', rows: stayRows('wintering') },
        { key: 'resident', label: '留居', note: '全年可见', rows: stayRows('resident') },
        { key: 'departure', label: '离开', note: '正在迁出流域', rows: insideRows.filter(({ point }) => point?.phase === 'departure') },
      ].filter((group) => group.rows.length)
      const sortDashboardRows = (groupRows) => groupRows.sort((a, b) => Number(b.record.birdId === state.ensembleFocusBirdId) - Number(a.record.birdId === state.ensembleFocusBirdId) || phaseOrder[a.point?.phase || 'absent'] - phaseOrder[b.point?.phase || 'absent'] || a.record.name.localeCompare(b.record.name, 'zh-CN'))
      const insideMarkup = dashboardGroups.map((group) => `<section class="ensemble-role-group dashboard-group dashboard-${group.key}"><div class="ensemble-role-heading"><span><i style="--role-color:${dashboardGroupColors[group.key]}"></i><strong>${group.label}</strong><small>${group.rows.length} 种</small></span><em>${group.note}</em></div><div class="ensemble-role-list">${sortDashboardRows(group.rows).map((row) => ensembleRosterRowMarkup(row, true)).join('')}</div></section>`).join('')
      const outsideMarkup = outsideRows.length
        ? `<details class="dashboard-outside-group"><summary><span><strong>流域外关联</strong><small>${outsideRows.length} 种</small></span><em>当前节气不在黄河流域内</em></summary><div class="ensemble-role-list dashboard-outside-list">${sortDashboardRows(outsideRows).map((row) => ensembleRosterRowMarkup(row, true)).join('')}</div></details>`
        : ''
      const denseDashboard = insideRows.length > 32 || (window.innerHeight <= 820 && insideRows.length > 28)
      roster.classList.toggle('dashboard-dense', denseDashboard)
      // 1366×768 等短屏遇到 40 种以上一起在流域内时，改用四列“索引式”鸟卡，
      // 保留鸟名与状态、隐藏次要落点文字（落点仍可在 title 中查看），确保全部首屏可见。
      roster.classList.toggle('dashboard-index', window.innerHeight <= 820 && insideRows.length >= 40)
      roster.setAttribute('aria-label', `流域内 ${insideRows.length} 种鸟类，按迁徙状态分组`)
      roster.innerHTML = insideRows.length
        ? `${insideMarkup}${outsideMarkup}`
        : outsideMarkup || '<p class="ensemble-empty">当前节气没有匹配的鸟种。</p>'
    } else {
      roster.classList.remove('dashboard-dense', 'dashboard-index')
      roster.removeAttribute('aria-label')
      const roleGroups = ensembleRoleOrder.map((role) => {
        const groupRows = filtered.filter(({ record }) => migrationRoleFor(record) === role).sort((a, b) => phaseOrder[a.point?.phase || 'absent'] - phaseOrder[b.point?.phase || 'absent'] || a.record.name.localeCompare(b.record.name, 'zh-CN'))
        return { role, rows: groupRows }
      }).filter((group) => group.rows.length)
      roster.innerHTML = roleGroups.length
        ? roleGroups.map(({ role, rows: groupRows }) => {
            const meta = ensembleRoleMeta[role]
            const insideCount = groupRows.filter(({ point }) => point?.presence === 'inside').length
            return `<section class="ensemble-role-group role-${role}"><div class="ensemble-role-heading"><span><i style="--role-color:${meta.color}"></i><strong>${escapeHtml(meta.label)}</strong><small>${groupRows.length} 种</small></span><em>${insideCount}/${groupRows.length} 在流域内</em></div><div class="ensemble-role-list">${groupRows.map((row) => ensembleRosterRowMarkup(row)).join('')}</div></section>`
          }).join('')
        : '<p class="ensemble-empty">当前筛选没有匹配的鸟种。</p>'
    }
    if (state.ensembleDashboardExpanded && previousScrollTop > 0) roster.scrollTop = previousScrollTop
    roster.querySelectorAll('[data-ensemble-bird]').forEach((button) => button.addEventListener('click', () => selectEnsembleBird(button.dataset.ensembleBird)))
  }
  const focus = document.querySelector('#ensemble-focus')
  const record = state.ensembleFocusBirdId ? migrationBirdById.get(state.ensembleFocusBirdId) : null
  const point = record ? migrationTermRecord(record) : null
  if (focus) {
    focus.classList.toggle('visible', Boolean(record))
    focus.innerHTML = record ? `<div class="ensemble-focus-heading"><span>${escapeHtml(record.birdId)}</span><button type="button" id="clear-ensemble-focus" aria-label="关闭鸟种迁徙档案"><i aria-hidden="true"></i></button></div><strong>${escapeHtml(record.name)} · ${escapeHtml(point?.phase ? migrationStateLabels[point.phase] : '流域外')}${point?.stayType ? ` · ${escapeHtml(migrationStayTypeLabels[point.stayType])}` : ''}</strong><p>${escapeHtml(point?.locationName || point?.outsideRegion || record.routeSummary)}</p><dl><div><dt>繁殖地</dt><dd>${escapeHtml(record.breedingArea)}</dd></div><div><dt>越冬地</dt><dd>${escapeHtml(record.winteringArea)}</dd></div><div><dt>时间窗口</dt><dd>${escapeHtml(record.annualWindow)}</dd></div></dl>${ensembleRouteSummaryMarkup(record)}<small>${escapeHtml(omitEditorialReviewNotes(record.sourceText || point?.note, '来源未收录'))}</small>` : ''
    focus.querySelector('#clear-ensemble-focus')?.addEventListener('click', () => selectEnsembleBird(null))
  }
  document.querySelectorAll('[data-ensemble-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.ensembleFilter === filter)
    button.onclick = () => { state.ensembleFilter = button.dataset.ensembleFilter; renderEnsemblePanel(); renderMigrationEnsemble() }
  })
  const openDashboard = document.querySelector('#open-ensemble-dashboard')
  const closeDashboard = document.querySelector('#close-ensemble-dashboard')
  if (openDashboard) openDashboard.onclick = () => setEnsembleDashboardExpanded(true)
  if (closeDashboard) closeDashboard.onclick = () => setEnsembleDashboardExpanded(false)
  renderEnsembleSources()
  renderEnsembleContext()
}
function pauseEnsembleForScoreNavigation() {
  if (!state.playing) return
  state.playing = false
  cancelEnsemblePlayback()
  syncTermPlaybackButton()
}
function navigateEnsembleScoreTerm(termIndex) {
  pauseEnsembleForScoreNavigation()
  state.ensembleFocusBirdId = null
  state.ensembleContext = null
  setEnsembleScoreOpen(false)
  setTermIndex(termIndex, { animate: false })
}
function navigateEnsembleScoreCell(birdId, termIndex) {
  const record = migrationBirdById.get(birdId)
  const point = record ? migrationTermRecord(record, termIndex) : null
  if (!record || point?.presence !== 'inside' || !point.coordinates) return
  pauseEnsembleForScoreNavigation()
  state.ensembleFocusBirdId = birdId
  state.ensembleContext = null
  setEnsembleScoreOpen(false)
  setTermIndex(termIndex, { animate: false })
  const target = L.latLng(point.coordinates[1], point.coordinates[0])
  const zoom = Math.min(focusMaxZoom, Math.max(studyMinZoom + .7, map.getZoom()))
  map.flyTo(clampFocusCenter(target, zoom), zoom, { duration: .5, easeLinearity: .22 })
}
function renderEnsembleScore() {
  const grid = document.querySelector('#ensemble-score-grid')
  if (!grid) return
  const desktopScore = window.innerWidth >= 901
  const termHeaders = terms.map((term, index) => desktopScore
    ? `<button type="button" class="score-term ${index === state.termIndex ? 'current' : ''}" data-score-term="${index}" aria-label="切换到${escapeHtml(term)}"><span>${escapeHtml(term)}</span></button>`
    : `<div class="score-term ${index === state.termIndex ? 'current' : ''}"><span>${escapeHtml(term)}</span></div>`).join('')
  const header = `<div class="score-corner">鸟种 / 节气</div>${termHeaders}`
  const rows = migratoryBirds.map((record) => {
    const bird = primaryBirdById.get(record.birdId) || birdsById.get(record.birdId)
    const pointBird = migrationPointsById.get(record.birdId)
    const color = birdColor(bird)
    const label = `<button type="button" class="score-bird-label ${state.ensembleFocusBirdId === record.birdId ? 'active' : ''}" data-score-bird="${escapeHtml(record.birdId)}" style="--score-bird-color:${color}"><span>${escapeHtml(record.name)}</span><small>${escapeHtml(record.birdId)}</small></button>`
    const cells = (pointBird?.terms || terms.map((term, index) => ({ term, termIndex: index, phase: null, presence: 'outside' }))).map((point, index) => {
      const phase = point.phase || 'absent'
      const sub = point.stayType ? ` · ${migrationStayTypeLabels[point.stayType]}` : ''
      const place = point.locationName || point.outsideRegion || ''
      const title = `${record.name} · ${terms[index]} · ${migrationStateLabels[phase] + sub} · ${place}`
      const classes = `score-cell phase-${phase} stay-${point.stayType || 'none'} ${point.presence === 'outside' ? 'is-outside' : ''} ${index === state.termIndex ? 'current' : ''}`
      return desktopScore
        ? `<button type="button" class="${classes}" ${point.presence === 'inside' && point.coordinates ? `data-score-cell="${escapeHtml(record.birdId)}" data-score-term-index="${index}" aria-label="定位${escapeHtml(terms[index])}的${escapeHtml(record.name)}，${escapeHtml(migrationStateLabels[phase] + sub)}，${escapeHtml(place)}"` : `disabled aria-label="${escapeHtml(terms[index])}的${escapeHtml(record.name)}位于流域外"`} title="${escapeHtml(title)}"><i style="--score-bird-color:${color}"></i></button>`
        : `<div class="${classes}" title="${escapeHtml(title)}"><i style="--score-bird-color:${color}"></i></div>`
    }).join('')
    return label + cells
  }).join('')
  grid.innerHTML = header + rows
  grid.querySelectorAll('[data-score-bird]').forEach((button) => button.addEventListener('click', () => selectEnsembleBird(button.dataset.scoreBird)))
  grid.querySelectorAll('[data-score-term]').forEach((button) => button.addEventListener('click', () => navigateEnsembleScoreTerm(Number(button.dataset.scoreTerm))))
  grid.querySelectorAll('[data-score-cell]').forEach((button) => button.addEventListener('click', () => navigateEnsembleScoreCell(button.dataset.scoreCell, Number(button.dataset.scoreTermIndex))))
}
function setEnsembleScoreOpen(open) {
  state.ensembleScoreOpen = open
  const drawer = document.querySelector('#ensemble-score-drawer')
  drawer?.classList.toggle('visible', open)
  drawer?.setAttribute('aria-hidden', String(!open))
  if (open) renderEnsembleScore()
}
function selectEnsembleBird(id) {
  state.ensembleFocusBirdId = id && state.ensembleFocusBirdId !== id ? id : null
  renderEnsemblePanel()
  renderMarkers()
  if (state.view === 'solar' && state.migrationMode === 'group') renderMigrationEnsemble()
  if (state.ensembleScoreOpen) renderEnsembleScore()
  const record = state.ensembleFocusBirdId ? migrationBirdById.get(state.ensembleFocusBirdId) : null
  const point = record ? migrationTermRecord(record) : null
  const sites = point?.wetlandId ? migrationWetlandsFor(record) : []
  if (!sites.length) return
  const bounds = L.latLngBounds(sites.map(wetlandLatLng))
  const zoom = Math.min(focusMaxZoom, Math.max(studyMinZoom + .35, map.getBoundsZoom(bounds, false, [focusPadding.x, focusPadding.y])))
  map.flyTo(clampFocusCenter(bounds.getCenter(), zoom), zoom, { duration: .55, easeLinearity: .22 })
}
function selectExperienceStage(id) {
  const stage = storkExperienceStages.find((item) => item.id === id)
  if (!stage) return
  state.experienceStage = stage.id
  if (stage.mapSiteId) state.experienceWetlandId = stage.mapSiteId
  renderExperiencePanel()
  renderHabitatExperience()
  const wetland = stage.mapSiteId ? wetlands.find((item) => item.id === stage.mapSiteId) : null
  if (wetland) {
    const zoom = Math.min(focusMaxZoom, Math.max(studyMinZoom + 1.15, map.getZoom()))
    map.flyTo(clampFocusCenter(wetlandLatLng(wetland), zoom), zoom, { duration: .65, easeLinearity: .22 })
  }
}
function selectExperienceRoute(id) {
  if (!storkMigrationRouteData?.features?.some((feature) => feature.properties?.route_id === id)) return
  state.experienceRouteId = id
  state.experienceProgress = journeyProgressForTerm() * 100
  state.experiencePlaying = false
  journeyStaticReady = false
  renderExperiencePanel()
  renderJourneyMap({ fit: true })
}
const termIndexForRouteProgress = (routeProgress) => {
  const vertices = journeyRoute()?.properties?.vertices || []
  return vertices.reduce((best, vertex) => Math.abs(vertex.route_progress - routeProgress) < Math.abs((vertices[best]?.route_progress ?? 0) - routeProgress) ? vertex.termIndex : best, 0)
}
const journeyStopProgresses = () => {
  const vertices = journeyRoute()?.properties?.vertices || []
  const values = vertices.map((vertex) => vertex.route_progress * 100)
  return [...new Set(values.map((value) => Math.round(value * 10) / 10))].sort((a, b) => a - b)
}
function updateJourneyUI() {
  const sample = journeySample()
  if (!sample) return
  state.experienceProgress = (sample.routeProgress ?? journeyProgressForFrame()) * 100
  const node = journeyNodeContext(sample)
  const slider = document.querySelector('#journey-slider')
  if (slider) slider.value = Math.round(state.experienceProgress * 10)
  const phase = document.querySelector('#journey-phase')
  if (phase) phase.textContent = sample.phase.label
  const location = document.querySelector('#journey-location')
  if (location) location.textContent = `${node?.current ? String(node.current.label).replace(/\(.+\)$/, '') : `飞往${node?.label || '下一站'}`} · ${Math.round(sample.target)} / ${Math.round(sample.total)} km`
  const journeyPhaseInline = document.querySelector('#journey-phase-inline')
  if (journeyPhaseInline) journeyPhaseInline.textContent = sample.phase.label
  const journeyLocationInline = document.querySelector('#journey-location-inline')
  if (journeyLocationInline) journeyLocationInline.textContent = node?.current ? String(node.current.label).replace(/\(.+\)$/, '') : `飞往${node?.label || '下一站'}`
  const track = document.querySelector('#journey-track')
  if (track) {
    track.style.setProperty('--journey-progress', `${state.experienceProgress}%`)
    track.parentElement?.style.setProperty('--journey-progress', `${state.experienceProgress}%`)
    if (!track.children.length) track.innerHTML = journeyStopProgresses().map((value) => `<i style="left:${value}%"></i>`).join('')
  }
  const play = document.querySelector('#journey-play')
  if (play) { play.classList.toggle('playing', state.experiencePlaying); play.innerHTML = state.experiencePlaying ? '<span>Ⅱ</span> 暂停跟随' : '<span>▶</span> 自动跟随' }
}
const journeyZonePalette = {
  passage: { fillColor: '#4f9f98', color: '#397f7b', fillOpacity: .2 },
  breeding: { fillColor: '#d47761', color: '#b25d4d', fillOpacity: .24 },
  stopover: { fillColor: '#c89a58', color: '#9f7a42', fillOpacity: .22 },
  wintering: { fillColor: '#607fa1', color: '#4d6789', fillOpacity: .24 },
}
const zoneRings = (feature) => {
  if (feature?.geometry?.type === 'Polygon') return feature.geometry.coordinates || []
  if (feature?.geometry?.type === 'MultiPolygon') return (feature.geometry.coordinates || []).flatMap((polygon) => polygon || [])
  return []
}
const nearestPointOnSegment = (point, a, b) => {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const denominator = dx * dx + dy * dy
  const ratio = denominator > 0 ? Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / denominator)) : 0
  return { ratio, point: [a[0] + dx * ratio, a[1] + dy * ratio], distance: Math.hypot(point[0] - (a[0] + dx * ratio), point[1] - (a[1] + dy * ratio)) }
}
const splitZoneRing = (ring, anchor) => {
  const source = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring.slice()
  if (source.length < 3) return []
  let nearest = { index: 0, ratio: 0, point: source[0], distance: Infinity }
  source.forEach((point, index) => {
    const next = source[(index + 1) % source.length]
    const candidate = nearestPointOnSegment(anchor, point, next)
    if (candidate.distance < nearest.distance) nearest = { index, ...candidate }
  })
  const forward = [nearest.point]
  for (let step = 1; step <= source.length; step += 1) forward.push(source[(nearest.index + step) % source.length])
  const backward = [nearest.point]
  for (let step = 1; step <= source.length; step += 1) backward.push(source[(nearest.index - step + source.length) % source.length])
  return [forward, backward]
}
const buildJourneyZoneRevealLayers = () => {
  journeyZoneRevealGroup.clearLayers()
  journeyZoneRevealLayers = new Map()
  if (!storkDistributionData?.features?.length) return
  journeyZoneEvents.forEach((event) => {
    const features = storkDistributionData.features.filter((feature) => feature.properties?.id === event.id)
    const arcs = features.flatMap((feature) => zoneRings(feature).flatMap((ring) => splitZoneRing(ring, event.anchor)))
    journeyZoneRevealLayers.set(event.id, arcs.map((coordinates) => L.polyline(coordinates.map(([lon, lat]) => [lat, lon]), {
      pane: 'journeyZoneRevealPane', renderer: journeyRenderers.reveal, color: '#16dcff', weight: 2.2, opacity: 0, lineCap: 'round', lineJoin: 'round', interactive: false,
      className: `journey-zone-trace journey-zone-trace-${event.id}`,
    })))
  })
}
const setJourneyZoneFill = (id, visible, progress = 1) => {
  const style = journeyZonePalette[id] || journeyZonePalette.passage
  journeyZoneLayers.get(id)?.forEach((layer) => {
    layer.getElement()?.classList.toggle('stork-zone-fill-active', visible && progress < 1)
    layer.setStyle({ fillOpacity: visible ? style.fillOpacity * progress : 0, opacity: visible ? .68 * progress : 0, color: visible ? style.color : 'transparent' })
    layer.getElement()?.classList.toggle('is-revealed', visible)
  })
  journeyZoneLabelLayers.get(id)?.getElement()?.classList.toggle('is-visible', visible)
  markJourneyAnnotationCollisionDirty()
}
const clearJourneyZonePulse = () => {
  if (journeyZonePulseMarker) journeyZoneRevealGroup.removeLayer(journeyZonePulseMarker)
  journeyZonePulseMarker = null
}
const resetJourneyZoneState = (frame = -1) => {
  storkZoneEffects.clear()
  journeyZoneAnimationToken += 1
  journeyZoneLastEvaluatedFrame = frame
  document.querySelector('.map-stage')?.classList.remove('journey-zone-revealing')
  document.querySelector('#habitat-check-overlay')?.classList.remove('is-in-transit')
  state.journeyZoneState = { activeZoneId: null, revealedZoneIds: [], queuedZoneIds: [], lockReason: null, pendingFrame: null }
  clearJourneyZonePulse()
  journeyZoneRevealGroup.clearLayers()
  if (!desktopMigrationTimelineEnabled()) {
    journeyZoneRevealLayers = new Map()
    return
  }
  journeyZoneRevealLayers = new Map()
  journeyZoneLayers.forEach((layers, id) => layers.forEach((layer) => layer.setStyle({ fillOpacity: 0, opacity: 0, color: 'transparent' })))
  buildJourneyZoneRevealLayers()
  if (storkBehaviorEnabled()) state.journeyZoneState.revealedZoneIds = storkZoneEffects.reset(frame)
  else journeyZoneEvents.filter((event) => event.triggerFrame <= frame).forEach((event) => {
    state.journeyZoneState.revealedZoneIds.push(event.id)
    setJourneyZoneFill(event.id, true)
  })
}
const waitJourneyMs = (duration) => new Promise((resolve) => window.setTimeout(resolve, duration))
const waitForJourneyMapMove = (fallbackMs = 700) => new Promise((resolve) => {
  let settled = false
  const done = () => { if (settled) return; settled = true; map.off('moveend', done); resolve() }
  map.once('moveend', done)
  window.setTimeout(done, fallbackMs)
})
const journeyAudioConfig = () => {
  const bird = getExperienceBird()
  const audio = bird?.audio
  if (!bird || audio?.status !== 'local' || !audio.localPath) return null
  return { birdId: bird.id, path: audio.localPath, contentType: audio.contentType || 'audio/mpeg' }
}
const clearJourneyAudioTimers = () => {
  if (journeyAudioStopTimerId) window.clearTimeout(journeyAudioStopTimerId)
  if (journeyAudioFadeRafId) cancelAnimationFrame(journeyAudioFadeRafId)
  journeyAudioStopTimerId = 0
  journeyAudioFadeRafId = 0
}
const fadeJourneyAudioTo = (targetVolume, duration, onComplete = null) => {
  const audio = journeyAudio
  if (!audio) return
  if (journeyAudioFadeRafId) cancelAnimationFrame(journeyAudioFadeRafId)
  journeyAudioFadeRafId = 0
  const fromVolume = Number.isFinite(audio.volume) ? audio.volume : 0
  const startedAt = performance.now()
  const tick = (now) => {
    if (audio !== journeyAudio) return
    const ratio = Math.max(0, Math.min(1, (now - startedAt) / Math.max(1, duration)))
    audio.volume = fromVolume + (targetVolume - fromVolume) * smoothJourneyStep(ratio)
    if (ratio < 1) {
      journeyAudioFadeRafId = requestAnimationFrame(tick)
      return
    }
    journeyAudioFadeRafId = 0
    onComplete?.()
  }
  journeyAudioFadeRafId = requestAnimationFrame(tick)
}
const ensureJourneyAudio = () => {
  const config = journeyAudioConfig()
  if (!config) return null
  if (journeyAudio && journeyAudioBirdId === config.birdId) return journeyAudio
  if (journeyAudio) disposeJourneyAudio()
  journeyAudio = document.createElement('audio')
  journeyAudio.src = config.path
  journeyAudio.type = config.contentType
  journeyAudio.preload = 'auto'
  journeyAudio.volume = 0
  journeyAudioBirdId = config.birdId
  journeyAudio.setAttribute('aria-hidden', 'true')
  journeyAudio.style.display = 'none'
  journeyAudio.addEventListener('ended', () => { if (journeyAudio) journeyAudio.volume = 0 })
  document.body.appendChild(journeyAudio)
  return journeyAudio
}
const journeyAudioPause = () => {
  if (!journeyAudio) return
  clearJourneyAudioTimers()
  journeyAudio.pause()
  journeyAudio.currentTime = 0
  journeyAudio.volume = 0
}
const journeyAudioResume = () => {
  ensureJourneyAudio()
}
const primeJourneyAudio = () => {
  const audio = ensureJourneyAudio()
  if (!audio || audio.dataset.unlocked === 'true') return
  audio.volume = 0
  audio.play().then(() => {
    if (audio !== journeyAudio) return
    audio.pause()
    audio.currentTime = 0
    audio.dataset.unlocked = 'true'
  }).catch(() => {})
}
const disposeJourneyAudio = () => {
  if (!journeyAudio) return
  clearJourneyAudioTimers()
  journeyAudio.pause()
  journeyAudio.removeAttribute('src')
  journeyAudio.load()
  journeyAudio.remove()
  journeyAudio = null
  journeyAudioBirdId = null
  journeyAudioCueIndex = -1
  journeyAudioLastPlayedAt = 0
}
const playJourneyAudioCue = (cueIndex) => {
  const audio = ensureJourneyAudio()
  if (!audio || cueIndex < 0 || cueIndex >= JOURNEY_AUDIO_CUE_FRAMES.length) return
  const now = performance.now()
  if ((journeyAudioLastPlayedAt && now - journeyAudioLastPlayedAt < 2500) || !audio.paused) return
  clearJourneyAudioTimers()
  journeyAudioCueIndex = cueIndex
  journeyAudioLastPlayedAt = now
  const offsets = JOURNEY_AUDIO_CUE_OFFSETS[journeyAudioBirdId] || [0]
  const requestedOffset = offsets[cueIndex % offsets.length] || 0
  const latestStart = Number.isFinite(audio.duration) ? Math.max(0, audio.duration - JOURNEY_AUDIO_CLIP_MS / 1000) : requestedOffset
  audio.currentTime = Math.min(requestedOffset, latestStart)
  audio.volume = 0
  audio.play().then(() => {
    if (audio !== journeyAudio) return
    fadeJourneyAudioTo(JOURNEY_AUDIO_VOLUME, 220)
    journeyAudioStopTimerId = window.setTimeout(() => {
      fadeJourneyAudioTo(0, 360, () => {
        if (audio !== journeyAudio) return
        audio.pause()
        audio.currentTime = 0
      })
    }, JOURNEY_AUDIO_CLIP_MS)
  }).catch(() => {
    audio.pause()
    audio.currentTime = 0
    audio.volume = 0
  })
}
const syncJourneyAudioForFrames = (previousFrame, nextFrame) => {
  if (!journeyAudioConfig()) return
  if (!state.playing || state.journeyZoneState.lockReason || timelinePointerDown || nextFrame <= previousFrame) return
  const cueIndex = JOURNEY_AUDIO_CUE_FRAMES.reduce((best, cue, index) => cue > previousFrame && cue <= nextFrame ? index : best, -1)
  if (cueIndex >= 0) playJourneyAudioCue(cueIndex)
}
const journeyZoneAnchorMarker = (event) => L.marker([event.anchor[1], event.anchor[0]], {
  pane: 'journeyZoneRevealPane', interactive: false, keyboard: false,
  icon: L.divIcon({ className: `journey-zone-pulse journey-zone-pulse-${event.id}`, iconSize: [34, 34], iconAnchor: [17, 17], html: '<span></span><i></i>' }),
})
const storkZoneEffects = createStorkZoneEffects({
  getEvents: () => journeyZoneEvents,
  score: storkJourneyScore,
  group: journeyZoneRevealGroup,
  getArcs: (id) => journeyZoneRevealLayers.get(id) || [],
  createPulse: (event) => journeyZoneAnchorMarker(event),
  setFill: (id, visible, progress) => setJourneyZoneFill(id, visible, progress),
})
const revealJourneyZone = async (zoneId) => {
  const event = journeyZoneEvents.find((item) => item.id === zoneId)
  if (!event || state.journeyZoneState.revealedZoneIds.includes(zoneId)) return
  const token = ++journeyZoneAnimationToken
  const wasPlaying = Boolean(state.playing || journeyScrubWasPlaying)
  journeyAudioPause()
  cancelJourneyTimelinePlayback()
  state.playing = false
  syncTermPlaybackButton()
  state.journeyZoneState.activeZoneId = zoneId
  state.journeyZoneState.lockReason = 'zone-reveal'
  state.journeyZoneState.queuedZoneIds = state.journeyZoneState.queuedZoneIds.filter((id) => id !== zoneId)
  document.querySelector('.map-stage')?.classList.add('journey-zone-revealing')
  document.querySelector('#habitat-check-overlay')?.classList.add('is-in-transit')
  // Let the map annotation arrive with the first pulse instead of popping in
  // after the fill animation has already completed.
  journeyZoneLabelLayers.get(zoneId)?.getElement()?.classList.add('is-visible')
  markJourneyAnnotationCollisionDirty()
  const zoneBounds = event.bounds ? L.latLngBounds(event.bounds) : L.latLngBounds([event.anchor[1], event.anchor[0]], [event.anchor[1], event.anchor[0]])
  journeyZonePulseMarker = journeyZoneAnchorMarker(event).addTo(journeyZoneRevealGroup)
  const arcs = journeyZoneRevealLayers.get(zoneId) || []
  arcs.forEach((layer) => {
    layer.addTo(journeyZoneRevealGroup)
    const path = layer.getElement()
    if (!path) return
    path.setAttribute('pathLength', '100')
    path.style.strokeDasharray = '100 100'
    path.style.strokeDashoffset = '100'
  })
  const zoneZoom = Math.max(journeyMinZoom(), Math.min(7.2, map.getBoundsZoom(zoneBounds.pad(.12), false, L.point(164, 164))))
  await animateJourneySurfaceView([zoneBounds.getCenter().lat, zoneBounds.getCenter().lng], zoneZoom, 580, { offsetForOverlay: false })
  if (token !== journeyZoneAnimationToken) return
  journeyZonePulseMarker.getElement()?.classList.add('is-active')
  await waitJourneyMs(210)
  if (token !== journeyZoneAnimationToken) return
  arcs.forEach((layer) => {
    const path = layer.getElement()
    if (!path) return
    path.style.opacity = '1'
    path.classList.add('is-drawing')
  })
  await waitJourneyMs(640)
  if (token !== journeyZoneAnimationToken) return
  setJourneyZoneFill(zoneId, true)
  await waitJourneyMs(350)
  clearJourneyZonePulse()
  const sample = journeySample(journeyRoute(), journeyProgressForFrame(state.migrationFrame), state.migrationFrame)
  if (sample) {
    const view = journeySurfaceViewForSample(sample)
    await animateJourneySurfaceView(view.center, view.zoom, 450)
  }
  if (token !== journeyZoneAnimationToken) return
  arcs.forEach((layer) => journeyZoneRevealGroup.removeLayer(layer))
  state.journeyZoneState.revealedZoneIds = [...new Set([...state.journeyZoneState.revealedZoneIds, zoneId])]
  state.journeyZoneState.activeZoneId = null
  state.journeyZoneState.lockReason = null
  document.querySelector('.map-stage')?.classList.remove('journey-zone-revealing')
  document.querySelector('#habitat-check-overlay')?.classList.remove('is-in-transit')
  const pendingFrame = state.journeyZoneState.pendingFrame
  const hasQueuedZones = state.journeyZoneState.queuedZoneIds.length > 0
  if (!hasQueuedZones) state.journeyZoneState.pendingFrame = null
  if (!hasQueuedZones && pendingFrame !== null && Number.isFinite(pendingFrame)) {
    const settledFrame = journeyScrubNeedsSnap ? frameForTerm(termForFrame(pendingFrame)) : pendingFrame
    journeyScrubNeedsSnap = false
    syncMigrationFrameUI(settledFrame, { snap: true })
  }
  if (wasPlaying && state.experienceJourneyActive && state.experienceFollowMode === 'follow') {
    journeyScrubWasPlaying = false
    state.playing = true
    syncTermPlaybackButton()
    journeyAudioResume()
    startJourneyTimelinePlayback()
  }
}
let journeyZoneRevealPromise = null
const queueJourneyZoneReveals = (zoneIds, pendingFrame) => {
  const unique = [...new Set(zoneIds)].filter((id) => !state.journeyZoneState.revealedZoneIds.includes(id) && !state.journeyZoneState.queuedZoneIds.includes(id))
  state.journeyZoneState.pendingFrame = pendingFrame
  if (!unique.length) return
  state.journeyZoneState.queuedZoneIds.push(...unique)
  if (journeyZoneRevealPromise) return
  journeyZoneRevealPromise = (async () => {
    while (state.journeyZoneState.queuedZoneIds.length) {
      const next = state.journeyZoneState.queuedZoneIds.shift()
      await revealJourneyZone(next)
    }
  })().finally(() => { journeyZoneRevealPromise = null })
}
const journeyTrackingZoomForSample = (sample) => {
  const annual = sample.routeProgress < .24
    ? journeyCameraZoom(sample.routeProgress / .24, 6.25, 5.05, 5.05)
    : sample.routeProgress < .72
      ? 5.05
      : journeyCameraZoom((sample.routeProgress - .72) / .28, 5.05, 5.05, 6.1)
  const phaseZoom = journeyPhaseZoom(sample.phase.id)
  return Math.max(journeyMinZoom(), Math.min(8.2, annual + (phaseZoom - 5.8) * .22))
}
const queueJourneyTrackingCamera = (sample) => {
  if (!sample || state.experienceFollowMode !== 'follow' || !state.experienceJourneyActive || state.journeyZoneState.lockReason) return
  if (sample.behavior) { applyJourneySurfaceCamera(sample); updateJourneyOverlaySide(); return }
  journeyCameraPendingSample = sample
  if (journeyCameraRafId) return
  journeyCameraRafId = requestAnimationFrame((now) => {
    journeyCameraRafId = 0
    const target = journeyCameraPendingSample
    journeyCameraPendingSample = null
    if (!target || now - journeyCameraLastAt < 28 || state.journeyZoneState.lockReason) return
    applyJourneySurfaceCamera(target)
    journeyCameraLastAt = now
    updateJourneyOverlaySide()
  })
}
const reconcileJourneyZonesForFrame = (previousFrame, nextFrame) => {
  if (!desktopMigrationTimelineEnabled() || !journeyZoneEvents.length) return
  if (nextFrame < previousFrame) {
    resetJourneyZoneState(nextFrame)
    return
  }
  const crossed = journeyZoneEvents
    .filter((event) => event.triggerFrame > previousFrame && event.triggerFrame <= nextFrame)
    .filter((event) => !state.journeyZoneState.revealedZoneIds.includes(event.id) && !state.journeyZoneState.queuedZoneIds.includes(event.id))
    .map((event) => event.id)
  if (!crossed.length) return
  queueJourneyZoneReveals(crossed, nextFrame)
}

function syncMigrationFrameUI(frame, { snap = false, updateMap = true, refreshPanel = true, playback = false } = {}) {
  if (!(desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' && state.experienceJourneyActive && storkMigrationRouteData)) return
  const requestedFrame = Math.max(0, Math.min(MIGRATION_DURATION_IN_FRAMES - 1, storkBehaviorEnabled() ? Number(frame) || 0 : Math.round(Number(frame) || 0)))
  if (state.journeyZoneState.lockReason) {
    state.journeyZoneState.pendingFrame = requestedFrame
    return
  }
  const previousFrame = journeyZoneLastEvaluatedFrame
  if (storkBehaviorEnabled()) {
    state.journeyZoneState.revealedZoneIds = storkZoneEffects.sync(requestedFrame, { playback, enabled: state.experienceFollowMode === 'follow' && state.showJourneyZones, reduced: habitatMotionReduced() })
  } else reconcileJourneyZonesForFrame(previousFrame, requestedFrame)
  const activeEvent = state.journeyZoneState.activeZoneId ? journeyZoneEvents.find((event) => event.id === state.journeyZoneState.activeZoneId) : null
  const safeFrame = activeEvent ? activeEvent.triggerFrame : requestedFrame
  if (activeEvent) state.journeyZoneState.pendingFrame = requestedFrame
  journeyZoneLastEvaluatedFrame = safeFrame
  const previousTermIndex = state.termIndex
  syncJourneyAudioForFrames(previousFrame, safeFrame)
  state.migrationFrame = safeFrame
  state.termIndex = termForFrame(safeFrame)
  const sample = journeySample(journeyRoute(), journeyProgressForFrame(safeFrame), safeFrame)
  if (sample) {
    if (updateMap) {
      updateJourneyLayersFrame(sample)
      if (storkBehaviorEnabled() && snap) syncStorkPresentation(sample, true)
      queueJourneyTrackingCamera(sample)
      updateJourneyOverlaySide()
    }
    updateJourneyUI()
  }
  const slider = document.querySelector('#term-slider')
  if (slider) slider.value = String(safeFrame)
  const termName = document.querySelector('#term-name')
  if (termName) termName.textContent = terms[state.termIndex]
  const date = termDate(state.termIndex)
  const termDateEl = document.querySelector('#term-index')
  if (termDateEl) { termDateEl.textContent = date.lunar; termDateEl.title = `${date.gregorian} · ${solarTermsData.cycleYear || '节气年'}` }
  const termStatus = document.querySelector('#term-status')
  if (termStatus) termStatus.textContent = `${journeyProfile()?.name || getExperienceBird()?.name || '当前物种'} · ${terms[state.termIndex]} · ${(storkBehaviorEnabled() ? storkJourneyScore.secondsForFrame(safeFrame) : safeFrame / MIGRATION_FPS).toFixed(1)}s`
  document.querySelectorAll('.term-tick').forEach((tick, index) => tick.classList.toggle('current', index === state.termIndex))
  document.querySelector('#term-track')?.style.setProperty('--term-progress', `${(safeFrame / Math.max(1, MIGRATION_DURATION_IN_FRAMES - 1)) * 100}%`)
  if (refreshPanel && (previousTermIndex !== state.termIndex || snap)) {
    updateJourneyTermPanel()
    renderHabitatExperience()
    renderExperiencePanel()
  }
}

function renderExperiencePanel() {
  const bird = getExperienceBird()
  const profile = journeyProfile()
  const hasJourney = Boolean(profile?.terms?.length)
  const stage = hasJourney ? journeyStage() : getExperienceStage()
  const hasRoute = Boolean(storkMigrationRouteData?.features?.length)
  const displayStage = hasJourney ? stage : { season: '年度迁徙模拟', voice: '该物种暂无独立逐节气迁徙资料。', task: '迁徙路径与生境节点', threat: '暂无独立生境指标', evidence: '当前不生成路线或位置。', threatLevel: '资料概览' }
  const stageNav = document.querySelector('#experience-stage-nav')
  const stageCard = document.querySelector('#experience-stage-card')
  const overviewMap = document.querySelector('#experience-overview-map')
  const select = document.querySelector('#experience-bird-select')
  const profileImage = document.querySelector('#experience-profile-image')
  const profileName = document.querySelector('#experience-profile-name')
  const profileLatin = document.querySelector('#experience-profile-latin')
  const profileCopy = document.querySelector('#experience-profile-copy')
  const imagePath = birdImagePath(bird, bird?.defaultSex || 'default')
  if (profileName) profileName.textContent = bird?.name || '候鸟'
  if (profileLatin) profileLatin.textContent = bird?.latin || '物种资料'
  if (profileCopy) profileCopy.textContent = profile?.profile || `${bird?.name || '该鸟种'}的年度迁徙故事`
  if (profileImage) { profileImage.src = imagePath || ''; profileImage.alt = imagePath ? `${bird?.name || '候鸟'}透明标本图` : ''; profileImage.classList.toggle('hidden', !imagePath) }
  if (select && !select.options.length) select.innerHTML = migratoryBirds.map((item) => `<option value="${escapeHtml(item.birdId)}">${escapeHtml(item.name)}</option>`).join('')
  if (select) select.value = state.experienceBirdId
  state.experienceBirdDataStatus = hasJourney ? 'available' : 'pending'
  if (!hasJourney || !hasRoute) {
    stageNav.innerHTML = '<div class="experience-route-heading"><span>年度旅程</span></div><div class="experience-route-tabs"><button type="button" class="experience-route-tab active"><strong>四分区</strong><small>繁殖 · 停歇 · 迁徙 · 越冬</small></button><button type="button" class="experience-route-tab"><strong>24 节气</strong><small>年度时间轴</small></button></div>'
    stageCard.innerHTML = `<div class="experience-empty-state"><span>单一物种</span><strong>${escapeHtml(bird?.name || '候鸟')} · 年度迁徙故事</strong><p>当前物种暂无独立代表性路线，仅展示物种入口。</p></div>`
    overviewMap.innerHTML = '<div class="experience-map-placeholder"><span>迁徙舞台</span><strong>暂无独立路线</strong><small>当前不生成推测位置。</small></div>'
  } else {
    if (!eastAsiaOverviewData) loadEastAsiaContext()
    const route = journeyRoute()
    const sample = journeySample(route)
    const routeName = route?.properties?.name || state.experienceRouteId
    const record = journeyTermData()
    stageNav.innerHTML = `<div class="experience-route-heading"><span>24 节气年度旅程</span><button id="exit-journey" type="button">退出旅程</button></div><div class="journey-route-summary"><small>代表性年度迁徙</small><strong>${escapeHtml(routeName)}</strong><p>${escapeHtml(profile.routeSummary)}</p></div>`
    stageNav.querySelector('#exit-journey')?.addEventListener('click', () => { cancelEnsemblePlayback(); state.migrationMode = 'group'; state.termIndex = 0; state.migrationFrame = frameForTerm(0); ensembleSceneKey = null; state.migrationModeChooserOpen = false; exitJourneyMode(); renderMigrationPanel(); renderMarkers(); updatePanel(); writeNavigationState() })
    stageCard.innerHTML = `<div class="stage-card-top"><span class="stage-card-kicker" id="journey-phase-inline">${escapeHtml(record?.term || terms[state.termIndex])} · ${escapeHtml(displayStage.season)}</span><span class="stage-card-index">${escapeHtml(termDate(state.termIndex).lunar)}</span></div><h3 id="journey-location-inline">${escapeHtml(record?.location || '位置待加载')}</h3><p class="stage-voice">“${escapeHtml(displayStage.voice)}”</p><div class="stage-facts"><span><small>此刻任务</small><strong>${escapeHtml(displayStage.task)}</strong></span><span><small>位置依据</small><strong>${escapeHtml(record?.basis || '季节窗口转换')}</strong></span></div><div class="stage-risk-line"><span>代表性风险提示</span><strong>${escapeHtml(displayStage.threat)}</strong></div>`
    const overviewRenderKey = `${state.experienceBirdId}:${state.experienceRouteId}:atlas-v4`
    if (overviewMap.dataset.renderKey !== overviewRenderKey || !overviewMap.querySelector('.east-asia-map')) {
      overviewMap.innerHTML = renderExperienceOverviewSvg(stage)
      overviewMap.dataset.renderKey = overviewRenderKey
      resolveOverviewMapLabelCollisions(overviewMap)
      document.fonts?.ready.then(() => {
        if (overviewMap.isConnected && overviewMap.dataset.renderKey === overviewRenderKey) resolveOverviewMapLabelCollisions(overviewMap)
      })
    }
  }
  const sites = getExperienceWetlands()
  const siteList = document.querySelector('#experience-sites')
  if (siteList) {
    siteList.innerHTML = profile?.terms?.length
      ? profile.terms.map((record, index) => `<button type="button" class="experience-site ${index === state.termIndex ? 'active' : ''}" data-journey-term="${index}"><span class="experience-site-index">${escapeHtml(record.term)}</span><span><strong>${escapeHtml(record.location)}</strong><small>${escapeHtml(record.phaseLabel)} · ${escapeHtml(record.direction)}</small></span><i>→</i></button>`).join('')
      : '<div class="experience-empty">该物种暂未配置24节气迁徙位置。</div>'
    siteList.querySelectorAll('[data-journey-term]').forEach((button) => button.addEventListener('click', () => setTermIndex(Number(button.dataset.journeyTerm))))
    const activeSite = siteList.querySelector('.experience-site.active')
    if (activeSite) siteList.scrollTop = Math.max(0, activeSite.offsetTop - (siteList.clientHeight - activeSite.clientHeight) / 2)
  }
  const metrics = document.querySelector('#experience-metrics')
  const config = getExperienceConfig()
  const siteConfig = config?.sites?.[state.experienceWetlandId]
  if (metrics) {
    metrics.innerHTML = hasJourney
      ? `<div class="journey-risk-summary"><span>代表性压力 · ${escapeHtml(terms[state.termIndex])}</span><strong>${escapeHtml(stage.threat)}</strong><p>${escapeHtml(stage.evidence)}</p></div>`
      : '<div class="journey-risk-summary"><span>生境提示</span><strong>暂无独立资料</strong><p>当前不展示推测性路线或生境指标。</p></div>'
  }
  const scenarioButton = document.querySelector('#scenario-toggle')
  if (scenarioButton) {
    scenarioButton.classList.toggle('is-protected', state.experienceScenario === 'protected')
    const title = scenarioButton.querySelector('strong')
    const hint = scenarioButton.querySelector('small')
    if (title) title.textContent = state.experienceScenario === 'protected' ? '保护停歇地' : '当前压力'
    if (hint) hint.textContent = state.experienceScenario === 'protected' ? '已切换示范性保护情景' : '切换保护停歇地情景'
  }
  const evidence = document.querySelector('#evidence-drawer')
  if (evidence) {
    const evidenceItems = (profile?.sourceIds || []).map((id) => migrationJourneySources.get(id)).filter(Boolean)
    evidence.innerHTML = `<details><summary><span>数据来源</span><small>${evidenceItems.length ? `${evidenceItems.length} 条来源` : '暂无独立来源'}</small></summary><div class="evidence-content"><p>${escapeHtml(profile ? journeyCaveatText(profile) : `${bird?.name || '该鸟种'}暂无独立迁徙资料。`)}</p>${evidenceItems.map((item) => `<div class="evidence-item"><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(String(item.year || '年份未注明'))}${item.doi ? ` · DOI ${escapeHtml(item.doi)}` : ''}</span><small>${escapeHtml(omitEditorialReviewNotes(item.note))}</small>${item.url ? `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">打开来源 ↗</a>` : ''}</div>`).join('')}</div></details>`
  }
  renderMigrationRiskPanel()
}
const migrationRiskLevelMeta = {
  'species-direct': { label: '物种直接证据', className: 'direct' },
  'taxon-direct': { label: '类群直接证据', className: 'taxon' },
  'regional-proxy': { label: '区域代理证据', className: 'regional' },
  'flyway-proxy': { label: '迁飞区代理证据', className: 'flyway' },
}
const migrationRiskSpecies = new Map([
  ['YR-C009', { label: '东方白鹳', latin: 'Ciconia boyciana' }],
  ['YR-C008', { label: '大鸨', latin: 'Otis tarda' }],
])
const migrationRiskThreats = new Set(['种群下降', '输电设施暴露', '沿海湿地丧失与围垦', '迁徙网络连通性下降', '农业、能源和基础设施复合压力', '输电线碰撞与栖息地回避'])
const migrationRiskRecords = migrationThreatEvidence.filter((record) => migrationRiskThreats.has(record?.threat))
const migrationRiskRecordsFor = (speciesId) => migrationRiskRecords.filter((record) => record.species?.includes(speciesId))
const migrationRiskValue = (record) => {
  if (record.value === null || record.value === undefined) return '定性证据'
  if (Array.isArray(record.value)) return `${record.value.join('–')} ${record.unit || ''}`.trim()
  return `${record.value} ${record.unit || ''}`.trim()
}
function renderMigrationRiskPanel() {
  const dossier = document.querySelector('#migration-risk-dossier')
  if (!dossier) return
  if (!migrationRiskSpecies.has(state.experienceBirdId)) {
    dossier.classList.add('hidden')
    return
  }
  dossier.classList.remove('hidden')
  const speciesId = state.experienceBirdId
  const species = migrationRiskSpecies.get(speciesId)
  const records = migrationRiskRecordsFor(speciesId)
  const directCount = records.filter((record) => ['species-direct', 'taxon-direct'].includes(record.evidenceLevel)).length
  const proxyCount = records.filter((record) => ['regional-proxy', 'flyway-proxy'].includes(record.evidenceLevel)).length
  const quantifiedCount = records.filter((record) => record.value !== null && record.value !== undefined).length
  const kicker = document.querySelector('#migration-risk-kicker')
  if (kicker) kicker.textContent = `迁徙压力资料 · ${species.label}`
  const description = dossier.querySelector('.migration-risk-heading p')
  if (description) description.textContent = `${species.label} · ${species.latin} 的迁徙风险档案。`
  const signals = document.querySelector('#migration-risk-signals')
  if (signals) signals.innerHTML = `<div><strong>${quantifiedCount}</strong><span>量化信号</span></div><div><strong>${directCount}</strong><span>直接证据</span></div><div><strong>${proxyCount}</strong><span>代理背景</span></div>`
  const list = document.querySelector('#migration-risk-list')
  if (!list) return
  list.innerHTML = records.length
    ? records.map((record, index) => {
        const level = migrationRiskLevelMeta[record.evidenceLevel] || migrationRiskLevelMeta['flyway-proxy']
        const doiUrl = record.doi ? `https://doi.org/${record.doi}` : ''
        return `<article class="migration-risk-card level-${level.className}">
          <div class="migration-risk-card-meta"><span class="migration-risk-index">${String(index + 1).padStart(2, '0')}</span><span class="migration-risk-level">${escapeHtml(level.label)}</span><span class="migration-risk-period">${escapeHtml(record.period || '时间未注明')}</span></div>
          <div class="migration-risk-card-main"><div><span class="migration-risk-threat">${escapeHtml(record.threat || '迁徙压力')}</span><h4>${escapeHtml(record.metric || record.threat || '风险指标')}</h4></div><strong class="migration-risk-value">${escapeHtml(migrationRiskValue(record))}</strong></div>
          <p>${escapeHtml(record.note || '')}</p>
          <div class="migration-risk-source"><span>${escapeHtml(record.source || '来源未注明')}</span>${doiUrl ? `<a href="${doiUrl}" target="_blank" rel="noopener noreferrer">查看论文 ↗</a>` : ''}</div>
        </article>`
      }).join('')
    : '<p class="migration-risk-empty">当前筛选暂无可展示的风险证据。</p>'
}
function renderMigrationPanel({ deferExperience = false } = {}) {
  const panel = document.querySelector('#migration-panel')
  if (!panel) return
  panel.classList.toggle('hidden', state.view !== 'solar')
  if (state.view !== 'solar') return
  document.querySelectorAll('.migration-mode-tab[data-migration-mode]').forEach((button) => {
    button.classList.toggle('active', button.dataset.migrationMode === state.migrationMode)
    button.setAttribute('aria-selected', String(button.dataset.migrationMode === state.migrationMode))
  })
  const modeSelector = document.querySelector('#migration-mode-selector')
  const modeToggle = document.querySelector('#toggle-migration-modes')
  const modeCurrent = document.querySelector('#migration-mode-current')
  modeSelector?.classList.toggle('is-open', state.migrationModeChooserOpen)
  modeToggle?.setAttribute('aria-expanded', String(state.migrationModeChooserOpen))
  if (modeCurrent) modeCurrent.textContent = state.migrationMode === 'individual' ? '迁徙模拟' : '群像'
  const groupContent = document.querySelector('#migration-group-content')
  const individualContent = document.querySelector('#migration-individual-content')
  groupContent?.classList.toggle('hidden', state.migrationMode !== 'group')
  individualContent?.classList.toggle('hidden', state.migrationMode !== 'individual')
  if (state.migrationMode === 'group') {
    renderEnsemblePanel()
    return
  }
  if (!deferExperience) renderExperiencePanel()
}

const updateJourneyTermPanel = () => {
  const record = journeyTermData()
  if (!record) return
  document.querySelectorAll('[data-journey-term]').forEach((button, index) => button.classList.toggle('active', index === state.termIndex))
  const [lon, lat] = record.coordinates
  const [currentX, currentY] = atlasProjectPoint([lon, lat])
  document.querySelectorAll('.east-asia-route-halo, .east-asia-current').forEach((point) => {
    point.setAttribute('cx', currentX.toFixed(1))
    point.setAttribute('cy', currentY.toFixed(1))
  })
  const activeZone = distributionZoneForStage[record.phase]
  document.querySelectorAll('.east-asia-zone[data-zone-id]').forEach((zone) => zone.classList.toggle('is-current', zone.dataset.zoneId === activeZone))
}

function selectExperienceSite(id) {
  state.experienceWetlandId = id
  const wetland = wetlands.find((item) => item.id === id)
  renderMigrationPanel()
  renderHabitatExperience()
  if (wetland) {
    const target = clampFocusCenter(wetlandLatLng(wetland), Math.min(focusMaxZoom, Math.max(studyMinZoom + 1.2, map.getZoom())))
    map.flyTo(target, Math.min(focusMaxZoom, Math.max(studyMinZoom + 1.2, map.getZoom())), { duration: .55, easeLinearity: .22 })
  }
}
function updatePanel({ deferMigrationExperience = false } = {}) {
  const title = document.querySelector('#panel-title')
  const copy = document.querySelector('#panel-copy')
  if (state.view === 'home') { title.textContent = '黄河流域候鸟生境与迁徙'; copy.textContent = '汇集流域地形、湿地节点、候鸟物种与迁徙知识资料。' }
  if (state.view === 'wetland') { title.textContent = '生境视角'; copy.textContent = '沿黄湿地与候鸟关联节点。' }
  if (state.view === 'bird') { const bird = birdsById.get(state.selectedBird); title.textContent = bird ? bird.name : '候鸟图鉴'; copy.textContent = bird ? '物种知识与地图关联。' : '搜索物种，查看其已记录的黄河流域关联湿地。' }
  if (state.view === 'solar') { const profile = journeyProfile(); title.textContent = state.migrationMode === 'individual' ? `${profile?.name || getExperienceBird()?.name || '候鸟'} · 迁徙旅程` : '迁徙群像'; copy.textContent = state.migrationMode === 'individual' ? '路线、节气位置与生境提示。' : '候鸟一般性迁徙路线。' }
  document.querySelector('#application-entry-panel')?.classList.toggle('hidden', state.view !== 'home')
  document.querySelector('#map-source-panel').classList.toggle('hidden', state.view !== 'home')
  const wetlandPanel = document.querySelector('#wetland-panel')
  wetlandPanel?.classList.toggle('hidden', state.view !== 'wetland' || Boolean(state.selectedWetland))
  if (state.view === 'wetland' && !state.selectedWetland) renderWetlandSearch()
  document.querySelector('#bird-panel').classList.toggle('hidden', state.view !== 'bird' || Boolean(state.selectedBird))
  document.querySelector('#bird-detail-panel').classList.toggle('hidden', state.view !== 'bird' || !state.selectedBird)
  document.querySelector('#timeline')?.classList.toggle('hidden', state.view !== 'solar')
  renderMigrationPanel({ deferExperience: deferMigrationExperience })
  renderSidebarChrome()
  updateMapState()
  syncNavigationLabel()
}
function switchView(view, { history = true } = {}) {
  const previousView = state.view
  if (view === 'solar') preloadJourneyResources()
  if (view !== 'solar') cancelEnsemblePlayback()
  if (view !== 'wetland' && state.habitatGuideActive) completeHabitatGuide()
  if (view !== 'solar') {
    exitJourneyMode()
    state.ensembleFocusBirdId = null
    state.ensembleContext = null
    const dashboardWasOpen = state.ensembleDashboardExpanded
    state.ensembleDashboardExpanded = false
    state.ensembleMotionPaused = false
    syncEnsemblePausedAnimations(false)
    document.querySelector('.shell')?.classList.remove('ensemble-dashboard-open', 'ensemble-observation-paused')
    if (dashboardWasOpen) releaseEnsembleDashboardMapView()
  }
  state.view = view
  state.migrationModeChooserOpen = false
  setHomeSidebarCollapsed(false)
  const homeMode = view === 'home'
  state.viewsCollapsed = !homeMode
  setViewsCollapsed(!homeMode)
  if (view === 'solar') { setLegendCollapsed(true); setBaseLegendVisible(false) }
  else { setLegendCollapsed(false); setBaseLegendVisible(true) }
  if (view !== 'bird') {
    state.selectedBird = null
    state.habitatBirdReturnWetlandId = null
  }
  if (view !== 'wetland') {
    state.selectedWetland = null
    renderDetail(null)
  }
  if (view !== 'solar') setEnsembleScoreOpen(false)
  renderBirdDetail(view === 'bird' && state.selectedBird ? birdsById.get(state.selectedBird) : null)
  document.querySelectorAll('.view-button').forEach((button) => button.classList.toggle('active', button.dataset.view === view))
  renderBirdList(); updatePanel(); renderMarkers()
  if (history && !restoringNavigation && previousView !== view) writeNavigationState()
  if (homeMode) setWholeBasinView({ animate: true })
  window.requestAnimationFrame(() => {
    map.invalidateSize({ pan: false })
    if (state.view === 'solar' && state.migrationMode === 'group') { renderMigrationEnsemble(); if (state.playing) scheduleEnsemblePlayback() }
    if (state.view === 'wetland') scheduleHabitatGuide()
  })
}
function setViewsCollapsed(collapsed) {
  state.viewsCollapsed = collapsed
  const switcher = document.querySelector('#view-switcher')
  const sidebar = document.querySelector('.sidebar')
  if (!switcher) return
  switcher.classList.toggle('is-collapsed', collapsed)
  switcher.setAttribute('aria-expanded', String(!collapsed))
  sidebar?.classList.toggle('is-choosing-view', !collapsed)
  sidebar?.classList.toggle('is-home', state.view === 'home')
}

function setHomeSidebarCollapsed(collapsed, { moveFocus = false } = {}) {
  const next = Boolean(collapsed) && state.view === 'home' && window.innerWidth >= 901
  state.homeSidebarCollapsed = next
  const shell = document.querySelector('.shell')
  const sidebar = document.querySelector('#sidebar')
  const collapseButton = document.querySelector('#sidebar-collapse')
  const expandButton = document.querySelector('#sidebar-expand')
  shell?.classList.toggle('home-sidebar-collapsed', next)
  if (sidebar) {
    sidebar.toggleAttribute('inert', next)
    if (next) sidebar.setAttribute('aria-hidden', 'true')
    else sidebar.removeAttribute('aria-hidden')
  }
  collapseButton?.setAttribute('aria-expanded', String(!next))
  expandButton?.setAttribute('aria-expanded', String(!next))
  if (moveFocus) (next ? expandButton : collapseButton)?.focus({ preventScroll: true })
}

wetlands.forEach((wetland) => {
  const marker = L.marker(wetlandLatLng(wetland), { icon: markerIcon(wetland), keyboard: false, title: wetland.name })
  marker.on('click', () => selectWetland(wetland.id))
  marker.addTo(markerGroup)
  markers.set(wetland.id, marker)
})

buildBirdFilters(); renderBirdList(); buildTermTrack(); renderMarkers(); updatePanel(); setViewsCollapsed(false)
writeNavigationState({ replace: true })
initZoneDrawingTool()
if (window.innerWidth >= 901) {
  if ('requestIdleCallback' in window) window.requestIdleCallback(preloadJourneyResources, { timeout: 700 })
  else window.setTimeout(preloadJourneyResources, 320)
}
document.querySelectorAll('.view-button').forEach((button) => button.addEventListener('click', () => switchView(button.dataset.view)))
document.querySelector('#sidebar-collapse')?.addEventListener('click', () => setHomeSidebarCollapsed(true, { moveFocus: true }))
document.querySelector('#sidebar-expand')?.addEventListener('click', () => setHomeSidebarCollapsed(false, { moveFocus: true }))
window.addEventListener('resize', () => {
  if (state.homeSidebarCollapsed && window.innerWidth < 901) setHomeSidebarCollapsed(false)
  if (!state.ensembleDashboardExpanded) return
  window.requestAnimationFrame(() => {
    map.invalidateSize({ pan: false })
    fitEnsembleDashboardBasin({ animate: false })
    renderMigrationEnsemble()
  })
})
document.querySelector('.view-button[data-view="solar"]')?.addEventListener('pointerenter', preloadJourneyResources, { once: true })
document.querySelector('.view-button[data-view="solar"]')?.addEventListener('focus', preloadJourneyResources, { once: true })
document.querySelector('#open-habitat-guide')?.addEventListener('click', (event) => {
  event.stopPropagation()
  startHabitatGuide({ force: true })
})
document.querySelector('#habitat-guide-skip')?.addEventListener('click', (event) => {
  event.stopPropagation()
  completeHabitatGuide({ restoreFocus: true })
})
map.on('move zoom resize', () => {
  if (state.habitatGuideActive) scheduleHabitatGuide()
})
document.querySelectorAll('.migration-mode-tab[data-migration-mode]').forEach((button) => button.addEventListener('click', () => {
  if (button.disabled) return
  const previousMigrationMode = state.migrationMode
  if (button.dataset.migrationMode === 'individual') { cancelAmapGroupMapInit(); cancelEnsemblePlayback() }
  if (button.dataset.migrationMode === 'group' && state.migrationMode !== 'group') {
    cancelEnsemblePlayback()
    state.termIndex = 0
    state.migrationFrame = frameForTerm(0)
    ensembleSceneKey = null
  }
  if (button.dataset.migrationMode === 'individual' && state.migrationMode !== 'individual') {
    state.termIndex = 0
    state.migrationFrame = frameForTerm(0)
    state.experienceFollowMode = 'follow'
  }
  state.ensembleFocusBirdId = null
  state.ensembleContext = null
  const dashboardWasOpen = state.ensembleDashboardExpanded
  state.ensembleDashboardExpanded = false
  state.ensembleMotionPaused = false
  syncEnsemblePausedAnimations(false)
  document.querySelector('.shell')?.classList.remove('ensemble-dashboard-open', 'ensemble-observation-paused')
  if (dashboardWasOpen) releaseEnsembleDashboardMapView()
  state.migrationMode = button.dataset.migrationMode
  state.migrationModeChooserOpen = false
  setLegendCollapsed(true)
  setBaseLegendVisible(false)
  if (state.migrationMode !== 'group') {
    setEnsembleScoreOpen(false)
    enterJourneyMode()
    renderMigrationEnsemble()
    updatePanel({ deferMigrationExperience: true })
    renderTermUI()
  } else {
    exitJourneyMode()
    renderMarkers()
    updatePanel()
  }
  if (!restoringNavigation && previousMigrationMode !== state.migrationMode) writeNavigationState()
}))
document.querySelector('#toggle-migration-modes')?.addEventListener('click', () => {
  cancelAmapGroupMapInit()
  state.migrationModeChooserOpen = !state.migrationModeChooserOpen
  renderMigrationPanel()
})
document.querySelector('#open-ensemble-score').addEventListener('click', () => setEnsembleScoreOpen(true))
document.querySelector('#close-ensemble-score').addEventListener('click', () => setEnsembleScoreOpen(false))
document.querySelector('#experience-bird-select').addEventListener('change', (event) => {
  cancelJourneyTimelinePlayback()
  clearJourneySurfaceCamera()
  state.experienceBirdId = event.target.value
  state.termIndex = 0
  state.migrationFrame = frameForTerm(0)
  disposeJourneyAudio()
  // The first (立春) frame begins inside the wintering range, so that zone is
  // visible immediately while later ranges still reveal as the route reaches
  // them.
  journeyZoneEvents = []
  journeyZoneLabelAnchors = {}
  resetJourneyZoneState(0)
  state.experienceBirdDataStatus = journeyProfile() ? 'available' : 'pending'
  state.experienceRouteId = 'ANNUAL'
  storkDistributionData = null
  storkMigrationRouteData = null
  eastAsiaContextLoadingBirdId = null
  eastAsiaContextRequestId += 1
  journeyStaticReady = false
  journeyRouteGroup.clearLayers()
  journeyRouteGroup.removeFrom(map)
  journeyBirdGroup.clearLayers()
  journeyBirdGroup.removeFrom(map)
  journeyDistributionGroup.clearLayers()
  journeyDistributionGroup.removeFrom(map)
  journeyZoneLabelGroup.clearLayers()
  journeyZoneLabelGroup.removeFrom(map)
  renderExperiencePanel()
  if (!journeyProfile()) {
    renderMigrationPanel(); renderHabitatExperience(); renderTermUI(); updatePanel()
    return
  }
  loadEastAsiaContext()
  const config = getExperienceConfig()
  state.experienceWetlandId = config?.siteIds?.[config.siteIds.length - 1] || null
  state.experienceScenario = 'current'
  buildJourneyDistribution()
  buildJourneyZoneLabels()
  if (state.experienceJourneyActive && state.showJourneyZones) { journeyDistributionGroup.addTo(map); journeyZoneLabelGroup.addTo(map) }
  renderMigrationPanel(); renderHabitatExperience(); renderTermUI(); updateMapState()
})
document.querySelector('#scenario-toggle').addEventListener('click', () => {
  state.experienceScenario = state.experienceScenario === 'protected' ? 'current' : 'protected'
  renderMigrationPanel(); renderHabitatExperience()
})
document.querySelector('#expand-views').addEventListener('click', () => {
  state.migrationModeChooserOpen = false
  if (state.selectedWetland) {
    returnToHabitatOverview()
    return
  }
  navigateSidebarBack({ revealViewChooser: true })
})
function setCatalogFullscreen(active) {
  const shell = document.querySelector('.shell')
  const button = document.querySelector('#toggle-catalog-fullscreen')
  if (!shell || !button) return
  shell.classList.toggle('catalog-fullscreen', Boolean(active))
  button.setAttribute('aria-pressed', String(Boolean(active)))
  const label = button.querySelector('b')
  if (label) label.textContent = active ? '退出全屏' : '全屏查看'
}
document.querySelector('#toggle-catalog-fullscreen')?.addEventListener('click', () => {
  const shell = document.querySelector('.shell')
  setCatalogFullscreen(!shell?.classList.contains('catalog-fullscreen'))
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setCatalogFullscreen(false)
})
document.querySelector('#wetland-search')?.addEventListener('input', renderWetlandSearch)
document.querySelector('#sidebar-breadcrumb-back')?.addEventListener('click', navigateSidebarBack)
document.querySelector('#bird-search').addEventListener('input', (event) => { state.birdSearch = event.target.value; renderBirdList() })
document.querySelector('#bird-group-filter').addEventListener('change', (event) => { state.birdGroup = event.target.value; renderBirdList() })
document.querySelector('#bird-protection-filter').addEventListener('change', (event) => { state.birdProtection = event.target.value; renderBirdList() })
document.querySelector('#bird-residency-filter').addEventListener('change', (event) => { state.birdResidency = event.target.value; renderBirdList() })
document.querySelector('#bird-status-filter')?.addEventListener('change', (event) => { state.birdStatus = event.target.value; renderBirdList() })
const ensembleEventCountForTerm = (termIndex = state.termIndex) => {
  const records = state.ensembleFocusBirdId
    ? migratoryBirds.filter((record) => record.birdId === state.ensembleFocusBirdId)
    : migratoryBirds
  return records.reduce((count, record) => {
    const point = migrationTermRecord(record, termIndex)
    if (!point || point.presence !== 'inside' || !['arrival', 'departure'].includes(point.phase) || !point.direction || !migrationDirectionAnchors[point.direction]) return count
    const currentKey = migrationPointKey(point)
    if (point.phase === 'arrival') {
      const previous = termIndex > 0 ? migrationTermRecord(record, termIndex - 1) : null
      if (previous?.presence === 'inside' && migrationPointKey(previous) === currentKey) return count
    } else {
      const next = termIndex < terms.length - 1 ? migrationTermRecord(record, termIndex + 1) : null
      if (next?.presence === 'inside' && migrationPointKey(next) === currentKey) return count
    }
    return count + 1
  }, 0)
}
const ensembleTermDurationMs = (termIndex = state.termIndex) => {
  const eventCount = ensembleEventCountForTerm(termIndex)
  if (!eventCount) return ENSEMBLE_EMPTY_TERM_MS
  return Math.max(
    ENSEMBLE_EMPTY_TERM_MS,
    ensembleFlightDelayMs(eventCount - 1) + ENSEMBLE_FLIGHT_DURATION_MS + ENSEMBLE_FLIGHT_FEEDBACK_MS,
  )
}
const cancelEnsemblePlayback = ({ preserveRemaining = false } = {}) => {
  if (preserveRemaining && ensemblePlaybackTimer !== null && ensemblePlaybackDeadline !== null) ensemblePlaybackRemainingMs = Math.max(0, ensemblePlaybackDeadline - performance.now())
  else if (!preserveRemaining) ensemblePlaybackRemainingMs = null
  if (ensemblePlaybackTimer !== null) window.clearTimeout(ensemblePlaybackTimer)
  ensemblePlaybackTimer = null
  ensemblePlaybackDeadline = null
  ensemblePlaybackToken += 1
}
const scheduleEnsemblePlayback = (delayMs = null) => {
  const nextDelay = delayMs ?? ensemblePlaybackRemainingMs ?? ensembleTermDurationMs()
  cancelEnsemblePlayback()
  if (!state.playing || state.ensembleMotionPaused || state.view !== 'solar' || state.migrationMode !== 'group') return
  const token = ensemblePlaybackToken
  ensemblePlaybackDeadline = performance.now() + nextDelay
  ensemblePlaybackTimer = window.setTimeout(() => {
    ensemblePlaybackTimer = null
    ensemblePlaybackDeadline = null
    if (token !== ensemblePlaybackToken || !state.playing || state.view !== 'solar' || state.migrationMode !== 'group') return
    setTermIndex(state.termIndex + 1, { fromEnsemblePlayback: true })
  }, nextDelay)
}
const setTermIndex = (index, { animate = true, fromEnsemblePlayback = false } = {}) => {
  if (state.migrationMode === 'group' && !fromEnsemblePlayback) cancelEnsemblePlayback()
  const previousTermIndex = state.termIndex
  state.termIndex = (index + 24) % 24
  if (desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' && state.experienceJourneyActive) {
    state.migrationFrame = frameForTerm(state.termIndex)
    syncMigrationFrameUI(state.migrationFrame, { snap: true })
    if (state.experienceFollowMode === 'follow' && previousTermIndex !== state.termIndex && !state.journeyZoneState.lockReason) applyJourneySurfaceCamera(journeySample())
    return
  }
  if (state.migrationMode === 'individual' && state.experienceJourneyActive) {
    renderTermUI()
    updateJourneyTermPanel()
    renderHabitatExperience()
    if (animate && state.experienceFollowMode === 'follow' && previousTermIndex !== state.termIndex) animateJourneyToTerm(previousTermIndex, state.termIndex)
    else { renderJourneyMap(); if (state.experienceFollowMode === 'follow') focusJourneySample() }
    return
  }
  renderMarkers(); updatePanel()
  const announceTermChange = animate && !timelinePointerDown && !state.ensembleMotionPaused
  if (announceTermChange) showEnsembleTermNotice(previousTermIndex, state.termIndex)
  if (state.migrationMode === 'group' && state.view === 'solar' && state.playing) scheduleEnsemblePlayback()
}
let timelinePointerDown = false
let journeyScrubWasPlaying = false
let journeyScrubNeedsSnap = false
let groupScrubWasPlaying = false
let groupScrubStartTerm = null
document.querySelector('#term-slider').addEventListener('pointerdown', () => {
  timelinePointerDown = true
  journeyScrubNeedsSnap = false
  if (state.migrationMode === 'group') {
    groupScrubStartTerm = state.termIndex
    groupScrubWasPlaying = state.playing
    if (groupScrubWasPlaying) { state.playing = false; setEnsembleMotionPaused(true); syncTermPlaybackButton() }
    else cancelEnsemblePlayback()
  }
  if (desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' && state.experienceJourneyActive) {
    journeyScrubWasPlaying = state.playing
    if (journeyScrubWasPlaying) {
      cancelJourneyTimelinePlayback()
      state.playing = false
      syncTermPlaybackButton()
    }
    journeyAudioPause()
  }
})
document.querySelector('#term-slider').addEventListener('input', (event) => {
  if (desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' && state.experienceJourneyActive) {
    const frame = Number(event.target.value)
    if (state.journeyZoneState.lockReason) {
      state.journeyZoneState.pendingFrame = frame
      journeyScrubNeedsSnap = true
      return
    }
    syncMigrationFrameUI(frame, { updateMap: true, refreshPanel: false })
    return
  }
  setTermIndex(Number(event.target.value), { animate: false })
})
const snapMigrationTimeline = () => {
  if (state.migrationMode === 'group') {
    timelinePointerDown = false
    if (groupScrubWasPlaying) { state.playing = true; setEnsembleMotionPaused(false); syncTermPlaybackButton(); scheduleEnsemblePlayback(); groupScrubWasPlaying = false }
    if (groupScrubStartTerm !== null && groupScrubStartTerm !== state.termIndex) {
      const announceTermChange = !state.ensembleMotionPaused
      if (announceTermChange) showEnsembleTermNotice(groupScrubStartTerm, state.termIndex)
    }
    groupScrubStartTerm = null
    return
  }
  if (!(desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' && state.experienceJourneyActive)) return
  timelinePointerDown = false
  if (state.journeyZoneState.lockReason) {
    journeyScrubNeedsSnap = true
    journeyAudioPause()
    return
  }
  const snappedTerm = termForFrame(state.migrationFrame)
  state.migrationFrame = frameForTerm(snappedTerm)
  syncMigrationFrameUI(state.migrationFrame, { snap: true })
  renderTermUI()
  if (state.experienceFollowMode === 'follow') applyJourneySurfaceCamera(journeySample())
  if (journeyScrubWasPlaying && !state.journeyZoneState.lockReason) {
    state.playing = true
    syncTermPlaybackButton()
    ensureJourneyAudio()
    startJourneyTimelinePlayback()
  }
  if (!state.journeyZoneState.lockReason) journeyScrubWasPlaying = false
  if (!state.journeyZoneState.lockReason) journeyScrubNeedsSnap = false
}
document.querySelector('#term-slider').addEventListener('pointerup', snapMigrationTimeline)
document.querySelector('#term-slider').addEventListener('pointercancel', snapMigrationTimeline)
document.querySelector('#term-slider').addEventListener('change', snapMigrationTimeline)
document.querySelector('#prev-term').addEventListener('click', () => setTermIndex(state.termIndex - 1))
document.querySelector('#next-term').addEventListener('click', () => setTermIndex(state.termIndex + 1))
const syncTermPlaybackButton = () => {
  syncStorkPresentation()
  const button = document.querySelector('#play-term')
  button?.classList.toggle('playing', state.playing)
  button?.classList.toggle('paused', state.migrationMode === 'group' && state.ensembleMotionPaused)
  if (button) {
    const observed = state.ensembleFocusBirdId ? migrationBirdById.get(state.ensembleFocusBirdId) : null
    button.innerHTML = state.playing
      ? '<span>Ⅱ</span> 暂停迁徙'
      : state.migrationMode === 'group' && state.ensembleMotionPaused
        ? `<span>▶</span> 继续迁徙${observed ? ` · ${escapeHtml(observed.name)}` : ''}`
        : '<span>▶</span> 演示迁徙节律'
  }
}
document.addEventListener('visibilitychange', () => {
  if (!storkBehaviorEnabled() || !state.experienceJourneyActive) return
  journeyTimelineLastAt = performance.now()
  syncStorkPresentation()
  if (document.hidden) journeyAudioPause()
})
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
  if (!storkBehaviorEnabled() || !state.experienceJourneyActive) return
  syncStorkPresentation(null, true)
  if (habitatMotionReduced()) state.journeyZoneState.revealedZoneIds = storkZoneEffects.reset(state.migrationFrame)
  if (state.experienceFollowMode === 'follow') applyJourneySurfaceCamera(journeySample())
})
document.querySelector('#play-term').addEventListener('click', () => {
  if (desktopMigrationTimelineEnabled() && state.migrationMode === 'individual' && state.experienceJourneyActive) {
    if (state.journeyZoneState.lockReason) {
      cancelJourneyTimelinePlayback()
      return
    }
    state.playing = !state.playing
    syncTermPlaybackButton()
    state.experienceFollowMode = 'follow'
    syncJourneyToolButtons()
    if (state.playing) {
      if (state.migrationFrame >= MIGRATION_DURATION_IN_FRAMES - 1) {
        syncMigrationFrameUI(0, { snap: true })
      }
      primeJourneyAudio()
      startJourneyTimelinePlayback()
    } else {
      cancelJourneyTimelinePlayback()
      journeyAudioPause()
    }
    return
  }
  if (state.migrationMode === 'group') {
    state.playing = !state.playing
    if (state.playing) {
      const resumeDelay = ensemblePlaybackRemainingMs
      setEnsembleMotionPaused(false)
      scheduleEnsemblePlayback(resumeDelay)
    } else setEnsembleMotionPaused(true)
    syncTermPlaybackButton()
    return
  }
  state.playing = !state.playing
  syncTermPlaybackButton()
  if (!state.playing || state.migrationMode !== 'individual' || !state.experienceJourneyActive) return
  state.experienceFollowMode = 'follow'
  syncJourneyToolButtons()
  if (state.playing) { primeJourneyAudio(); startJourneyTimelinePlayback() }
})
setInterval(() => {
  if (!state.playing || state.view !== 'solar') return
  if (state.migrationMode === 'group') return
  if (state.migrationMode === 'individual' && state.experienceJourneyActive) return
  setTermIndex(state.termIndex + 1)
}, 2400)
// Keep the two journey view-mode buttons visually in sync with the contract:
// follow (camera tracks the bird) vs panorama (free exploration, north-up).
const syncJourneyToolButtons = () => {
  journeyStageEl()?.classList.toggle('stork-journey-camera', Boolean(state.experienceJourneyActive && storkBehaviorEnabled()))
  if (storkBehaviorEnabled() && (!state.experienceJourneyActive || state.experienceFollowMode !== 'follow')) storkZoneEffects.reset(state.migrationFrame)
  const follow = document.querySelector('#journey-follow-toggle')
  const panorama = document.querySelector('#journey-panorama')
  follow?.classList.toggle('active', state.experienceFollowMode === 'follow')
  follow?.setAttribute('aria-pressed', String(state.experienceFollowMode === 'follow'))
  panorama?.classList.toggle('active', state.experienceFollowMode !== 'follow')
  panorama?.setAttribute('aria-pressed', String(state.experienceFollowMode !== 'follow'))
}
document.querySelector('#journey-follow-toggle')?.addEventListener('click', () => {
  clearJourneyIntro()
  state.experienceFollowMode = 'follow'
  setJourneyFollowMapLocked(true)
  syncJourneyToolButtons()
  setJourneyPaneVisibility(false)
  renderJourneyMap()
  captureJourneyCameraBaseView()
  syncMigrationFrameUI(state.migrationFrame, { snap: true })
  primeJourneySurfaceCamera(journeySample())
  if (state.playing) startJourneyTimelinePlayback()
})
document.querySelector('#journey-panorama')?.addEventListener('click', () => {
  clearJourneyIntro()
  setJourneyPaneVisibility(true)
  cancelJourneyTimelinePlayback()
  // Panorama is a static overview, so restore the complete contextual route
  // and all four distribution zones.
  journeyAudioPause()
  state.playing = false
  syncTermPlaybackButton()
  state.experienceFollowMode = 'overview'
  setJourneyFollowMapLocked(false)
  syncJourneyToolButtons()
  clearJourneySurfaceCamera()
  journeyCameraBaseView = null
  renderJourneyMap()
  // Build Leaflet layers first, then apply the complete static zone state.
  if (desktopMigrationTimelineEnabled()) resetJourneyZoneState(MIGRATION_DURATION_IN_FRAMES)
  map.fitBounds(eastAsiaBounds.pad(.035), { animate: true, duration: .7, padding: [52, 52] })
})
document.querySelector('#journey-zones-toggle')?.addEventListener('click', (event) => {
  state.showJourneyZones = !state.showJourneyZones
  if (storkBehaviorEnabled()) state.journeyZoneState.revealedZoneIds = storkZoneEffects.reset(state.migrationFrame)
  if (state.showJourneyZones) { journeyDistributionGroup.addTo(map); journeyZoneLabelGroup.addTo(map); journeyZoneRevealGroup.addTo(map) } else { journeyDistributionGroup.removeFrom(map); journeyZoneLabelGroup.removeFrom(map); journeyZoneRevealGroup.removeFrom(map) }
  document.querySelector('#journey-zone-legend')?.classList.toggle('is-muted', !state.showJourneyZones)
  event.currentTarget.classList.toggle('active', state.showJourneyZones)
  event.currentTarget.setAttribute('aria-pressed', String(state.showJourneyZones))
  event.currentTarget.title = state.showJourneyZones ? '隐藏迁徙分区' : '显示迁徙分区'
})
document.querySelector('#journey-exit')?.addEventListener('click', () => { cancelEnsemblePlayback(); state.migrationMode = 'group'; state.termIndex = 0; state.migrationFrame = frameForTerm(0); ensembleSceneKey = null; state.migrationModeChooserOpen = false; exitJourneyMode(); renderMigrationPanel(); renderMarkers(); updatePanel(); writeNavigationState() })
document.querySelector('#reset-map').addEventListener('click', () => {
  if (state.experienceJourneyActive) { clearJourneyIntro(); cancelJourneyTimelinePlayback(); journeyAudioPause(); state.playing = false; syncTermPlaybackButton(); state.experienceFollowMode = 'overview'; setJourneyFollowMapLocked(false); syncJourneyToolButtons(); clearJourneySurfaceCamera(); journeyCameraBaseView = null; fitJourneyOverview(); return }
  if (state.habitatCloseupActive || state.selectedWetland || state.selectedBird) {
    navigateSidebarBack()
    return
  }
  // Look from the far southeast so the complete basin settles toward the upper-left.
  setWholeBasinView({ animate: true })
})
document.querySelector('#exit-habitat-closeup')?.addEventListener('click', () => {
  navigateSidebarBack()
})
const mapLayersButton = document.querySelector('#toggle-map-layers')
const mapLayerMenu = document.querySelector('#map-layer-menu')
const setMapLayersOpen = (open) => {
  if (!mapLayersButton || !mapLayerMenu) return
  mapLayerMenu.hidden = !open
  mapLayersButton.classList.toggle('active', open)
  mapLayersButton.setAttribute('aria-expanded', String(open))
}
mapLayersButton?.addEventListener('click', (event) => {
  event.stopPropagation()
  setMapLayersOpen(mapLayerMenu?.hidden !== false)
})
mapLayerMenu?.addEventListener('click', (event) => event.stopPropagation())
const setBaseLegendVisible = (visible) => {
  const legend = document.querySelector('#map-legend')
  const button = document.querySelector('#toggle-base-legend')
  if (!legend) return
  legend.classList.toggle('force-visible', visible)
  if (button) {
    button.classList.toggle('active', visible)
    button.setAttribute('aria-pressed', String(visible))
  }
  if (visible) setLegendCollapsed(false)
  refreshWetlandButtonLayout()
}
document.querySelector('#toggle-base-legend')?.addEventListener('click', (event) => {
  setBaseLegendVisible(event.currentTarget.getAttribute('aria-pressed') !== 'true')
})
const setLegendCollapsed = (collapsed) => {
  const legend = document.querySelector('#map-legend')
  const toggle = document.querySelector('#toggle-legend')
  legend.classList.toggle('is-collapsed', collapsed)
  toggle.setAttribute('aria-expanded', String(!collapsed))
  toggle.setAttribute('aria-label', collapsed ? '展开图例' : '收起图例')
  toggle.setAttribute('title', collapsed ? '展开图例' : '收起图例')
  toggle.querySelector('.legend-toggle-mark').textContent = collapsed ? '+' : '−'
  // Legend bounds are an obstacle for wetland buttons, but changing the
  // legend does not require rebuilding every river and lake text label.
  refreshWetlandButtonLayout()
}
document.querySelector('#toggle-legend').addEventListener('click', (event) => {
  setLegendCollapsed(event.currentTarget.getAttribute('aria-expanded') === 'true')
})
if (window.matchMedia('(max-width: 900px)').matches) setLegendCollapsed(true)
const applyTerrainVisibility = () => {
  if (state.showTerrain) {
    terrainGroup.addTo(map)
    if (terrainBasinMask) map.removeLayer(terrainBasinMask)
  } else {
    map.removeLayer(terrainGroup)
    if (terrainBasinMask) terrainBasinMask.addTo(map)
  }
}
document.querySelector('#toggle-terrain').addEventListener('click', (event) => { state.showTerrain = !state.showTerrain; event.currentTarget.classList.toggle('active', state.showTerrain); event.currentTarget.setAttribute('aria-pressed', String(state.showTerrain)); applyTerrainVisibility() })
document.querySelector('#toggle-wetland-raster').addEventListener('click', (event) => {
  state.showWetlandRasterOutside = !state.showWetlandRasterOutside
  event.currentTarget.classList.toggle('active', state.showWetlandRasterOutside)
  event.currentTarget.setAttribute('aria-pressed', String(state.showWetlandRasterOutside))
  if (!wetlandWaterOutsideLayer) return
  if (state.showWetlandRasterOutside && state.showWater) wetlandWaterOutsideLayer.addTo(waterGroup)
  else waterGroup.removeLayer(wetlandWaterOutsideLayer)
})
document.querySelector('#toggle-water').addEventListener('click', (event) => { state.showWater = !state.showWater; event.currentTarget.classList.toggle('active', state.showWater); event.currentTarget.setAttribute('aria-pressed', String(state.showWater)); if (state.showWater) waterGroup.addTo(map); else map.removeLayer(waterGroup) })
document.querySelector('#toggle-geo-units').addEventListener('click', (event) => { state.showGeoUnits = !state.showGeoUnits; event.currentTarget.classList.toggle('active', state.showGeoUnits); event.currentTarget.setAttribute('aria-pressed', String(state.showGeoUnits)); renderGeoUnitBoundaries(); renderGeoUnitLabels(); renderHydroLabels() })
document.addEventListener('click', () => setMapLayersOpen(false))
map.on('click', (event) => {
  const target = event?.originalEvent?.target
  if (target?.closest?.('.wetland-button')) return
  if (state.selectedWetland || state.selectedBird) navigateSidebarBack()
})
// The cached follow surface ignores map gestures; panorama mode explicitly
// restores native Leaflet interaction. Keep the legacy suspension only for
// journey states that are not using the locked compositor camera.
const suspendJourneyFollow = () => {
  if (!state.experienceJourneyActive || state.experienceFollowMode !== 'follow') return
  if (journeyStageEl()?.classList.contains('journey-follow-locked')) return
  cancelJourneyMotion()
  cancelJourneyTimelinePlayback()
  journeyAudioPause()
  state.playing = false
  syncTermPlaybackButton()
  journeyMotion.currentCoordinate = null
  clearJourneySurfaceCamera()
  journeyCameraBaseView = null
  renderJourneyMap()
  state.experienceFollowMode = 'overview'
  syncJourneyToolButtons()
}
map.on('dragstart', suspendJourneyFollow)
map.getContainer().addEventListener('wheel', suspendJourneyFollow, { passive: true })
map.getContainer().addEventListener('dblclick', suspendJourneyFollow)
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  if (state.habitatGuideActive) { completeHabitatGuide({ restoreFocus: true }); return }
  if (mapLayerMenu?.hidden === false) { setMapLayersOpen(false); return }
  if (state.migrationModeChooserOpen) { state.migrationModeChooserOpen = false; renderMigrationPanel(); return }
  if (state.ensembleContext) { closeEnsembleContext(); return }
  if (state.ensembleScoreOpen) { setEnsembleScoreOpen(false); return }
  if (state.selectedWetland || state.selectedBird || (state.view === 'solar' && state.migrationMode === 'individual' && state.experienceJourneyActive)) { navigateSidebarBack(); return }
  if (state.viewsCollapsed) navigateSidebarBack()
})

window.addEventListener('popstate', (event) => {
  const route = event.state?.[navigationStateKey] || routeFromLocation()
  if (!route) return
  const revealViewChooser = revealViewChooserAfterRestore
  revealViewChooserAfterRestore = false
  restoreNavigation(route)
  if (revealViewChooser && state.view !== 'home') setViewsCollapsed(false)
})

Promise.all([welcomeTerrainReady, welcomeBasinReady, welcomeRiverReady, welcomeGeographyReady])
  .then(() => new Promise((resolve) => map.whenReady(() => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)))))
  .then(resolveWelcomeMap, rejectWelcomeMap)

const applicationBriefs = createApplicationBriefController({
  navigateToWetland: (id) => {
    if (state.view === 'wetland' && state.selectedWetland === id) return
    switchView('wetland', { history: false })
    selectWetland(id)
  },
  navigateToBird: (id) => {
    if (state.view === 'bird' && state.selectedBird === id) return
    switchView('bird', { history: false })
    selectBird(id)
  },
  getCurrentTerm: () => ({ name: terms[state.termIndex], ...termDate(state.termIndex), index: state.termIndex }),
})

window.__mapApp = { map, state, wetlands, birds: specimenBirds, catalogBirds, primaryBirds, candidateBirds, explorerBirds, habitatBirdRoles: habitatBirdRoleRecords, migrationBirds, terms, developerMode, closeHabitatCloseup, applicationBriefs, zoneDrawing: zoneDrawingEnabled ? { draft: zoneDrawingDraft, exportGeoJSON: downloadZoneDrawingGeoJSON, getGeoJSON: zoneDrawingGeoJSON, leave: leaveDeveloperMode } : null }





