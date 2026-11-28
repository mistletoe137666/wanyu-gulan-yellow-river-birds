import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as turf from '@turf/turf'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
const writeJson = (file, value) => fs.writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`, 'utf8')

const migration = readJson('src/data/migration-ensemble.json')
const wetlandsData = readJson('src/data/wetlands.json')
const birdsData = readJson('src/data/birds.json')
const termsData = readJson('src/data/solar-terms.json')
const routeEvidence = readJson('src/data/migration-ensemble-route-evidence.json')
const existingResearch = readJson('src/data/migration-ensemble-research.json')
const existingPoints = readJson('src/data/migration-ensemble-points.json')
const existingResearchById = new Map((existingResearch.birds ?? []).map((bird) => [bird.birdId, bird]))
const existingPointsById = new Map((existingPoints.birds ?? []).map((bird) => [bird.birdId, bird]))
const wetlandsById = new Map(wetlandsData.wetlands.map((wetland) => [wetland.id, wetland]))
const catalogById = new Map((birdsData.catalog ?? []).map((bird) => [bird.id, bird]))
const terms = termsData.terms
const routeByBirdSeason = new Map(routeEvidence.routes.map((route) => [`${route.birdId}:${route.season}`, route]))
const routeById = new Map(routeEvidence.routes.map((route) => [route.id, route]))
const routeSourceById = new Map((routeEvidence.sources ?? []).map((source) => [source.id, source]))

const basinFeatures = (readJson('public/data/basin.geojson').features ?? []).filter(Boolean)
const pointInBasin = (coordinates) => basinFeatures.some((feature) => {
  try { return turf.booleanPointInPolygon(turf.point(coordinates), feature) } catch { return false }
})
// 黄河三角洲（w13）位于 HydroBASINS 流域面外约 7.6 km，是黄河口关联湿地。
// 仅对留鸟朱鹮保留地图显示，并在点位记录中用 basinEdge 明确标注边界关系。
const basinEdgeWetlandIds = new Set(['w13'])
const distanceKm = (a, b) => {
  const toRad = (value) => value * Math.PI / 180
  const [lon1, lat1] = a
  const [lon2, lat2] = b
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)))
}

const sharedSources = [
  { id: 'ramsar-china', title: 'Ramsar Convention · China wetlands', url: 'https://www.ramsar.org/country/china', kind: 'wetland-network', note: '用于核对黄河下游及东亚湿地网络的区域背景。' },
  { id: 'wetlands-international', title: 'East Asian-Australasian Flyway Partnership', url: 'https://www.eaaflyway.net/', kind: 'flyway-context', note: '用于迁徙通道和湿地网络的区域性背景。' },
  { id: 'movebank', title: 'Movebank · Animal tracking data repository', url: 'https://www.movebank.org/', kind: 'tracking-repository', note: '用于确认公开追踪资料的可获得性；本项目不把未下载的轨迹当作节气点。' },
  { id: 'china-flyway-action', title: '全国鸟类迁徙通道保护行动方案', url: 'https://www.forestry.gov.cn/', kind: 'china-policy', note: '用于中国迁徙通道和保护行动的政策背景。' },
  { id: 'birdlife-datazone', title: 'BirdLife International · DataZone', url: 'https://datazone.birdlife.org/', kind: 'species-account', note: '用于交叉查看全球分布范围、种群趋势和保护状态；页面资料按物种和地区持续更新。' },
  { id: 'iucn-red-list', title: 'IUCN Red List of Threatened Species', url: 'https://www.iucnredlist.org/', kind: 'species-account', note: '用于核对物种全球受胁等级和分布概况，不将等级直接等同于黄河流域内的局部数量。' },
  { id: 'cornell-ebird', title: 'Cornell Lab · eBird', url: 'https://ebird.org/', kind: 'species-account', note: '用于参考观鸟记录、季节分布和迁徙时间的公开观察线索；不把单条观察记录当作种群估计。' },
  { id: 'birds-of-the-world', title: 'Birds of the World · Cornell Lab', url: 'https://birdsoftheworld.org/bow/home', kind: 'species-account', note: '用于核对物种识别、分布、栖息地和季节性活动的公开物种账户；与 eBird 同属 Cornell Lab，不重复计为独立路线证据组。' },
  { id: 'china-bird-report', title: '中国观鸟记录中心', url: 'https://www.birdreport.cn/', kind: 'observation-portal', note: '用于公开观鸟记录查询入口。本轮未批量抓取逐条记录，不能据此声称完成全国记录汇总。' },
  { id: 'forestry-protected-list-2021', title: '国家重点保护野生动物名录（2021）', url: 'https://www.gov.cn/zhengce/zhengceku/2021-02/09/content_5586227.htm', kind: 'china-policy', note: '国家林业和草原局、农业农村部公告 2021 年第 3 号；项目保护级别逐页核对，未列入不等于无保护价值。' },
  { id: 'wetlands-international-wpe', title: 'Wetlands International · Waterbird Population Estimates', url: 'https://wpe.wetlands.org/', kind: 'wetland-network', note: '用于水鸟种群与湿地网络的区域背景核对，辅助判断停歇、越冬湿地的重要性。' },
  { id: 'china-coastal-waterbird-census', title: 'China Coastal Waterbird Census · Avian Research', url: 'https://doi.org/10.1186/s40657-015-0021-2', kind: 'wetland-network', note: '中国沿海水鸟同步调查与重要湿地评估，用于核对黄河三角洲及渤海湾沿岸停歇背景。' },
]
const profileStayType = {
  summer: 'breeding',
  'summer-late': 'breeding',
  passage: 'stopover',
  'long-passage': 'stopover',
  winter: 'wintering',
  'winter-late': 'wintering',
  resident: 'resident',
}
const directionLabel = {
  north: '北方', northeast: '东北方', east: '东方', southeast: '东南方',
  south: '南方', southwest: '西南方', west: '西方', northwest: '西北方', local: null,
}
const seasonForTerm = (index) => index <= 2 || index >= 20 ? 'winter' : index <= 5 ? 'spring' : index <= 11 ? 'summer' : index <= 14 ? 'late-summer' : 'autumn'
const insideSegments = (phaseByTerm) => {
  const segments = []
  let start = null
  phaseByTerm.forEach((phase, index) => {
    const inside = phase !== 'absent'
    if (inside && start === null) start = index
    if (!inside && start !== null) { segments.push([start, index - 1]); start = null }
  })
  if (start !== null) segments.push([start, phaseByTerm.length - 1])
  return segments
}
const uniqueWetlandIds = (points) => [...new Set(points.filter((point) => point.inBasin && point.wetlandId && wetlandsById.has(point.wetlandId)).map((point) => point.wetlandId))]
const routeAnchorsFor = (birdId, season) => uniqueWetlandIds(routeByBirdSeason.get(`${birdId}:${season}`)?.points ?? [])
const routePointForStayType = (birdId, season, stayType) => {
  const route = routeByBirdSeason.get(`${birdId}:${season}`)
  return route?.points.find((point) => point.inBasin && point.wetlandId && point.role === stayType)?.wetlandId
    || route?.points.find((point) => point.inBasin && point.wetlandId)?.wetlandId
    || null
}
const routeSourceIdsFor = (birdId) => {
  const route = routeByBirdSeason.get(`${birdId}:spring`)
  return [...new Set([...(route?.sourceIds ?? []), ...(route?.supplementarySourceIds ?? [])])]
}
const sourceIdsFor = (bird) => [...new Set([
  ...(catalogById.get(bird.birdId)?.sourceIds ?? []),
  ...routeSourceIdsFor(bird.birdId),
  'china-flyway-action',
])]
const sourceFor = (bird) => {
  const catalog = catalogById.get(bird.birdId)
  const pages = catalog?.sourcePages ?? {}
  const sources = []
  if (pages.birdlife) sources.push({ id: `birdlife-${bird.birdId}`, title: `BirdLife DataZone · ${bird.name}`, url: pages.birdlife, kind: 'species-account', note: '全球分布、繁殖/非繁殖国家、迁飞状态与 IUCN 等级；作为路线走向的主要文献证据。' })
  if (pages.gbif) sources.push({ id: `gbif-${bird.birdId}`, title: `GBIF · ${bird.name}`, url: pages.gbif, kind: 'occurrence', note: '公开标本与观测记录；用于辅助核对路线节点所在区域是否有该物种记录，不单独证明繁殖或越冬角色。' })
  if (pages.birdsOfTheWorld) sources.push({ id: `bow-${bird.birdId}`, title: `Birds of the World · ${bird.name}`, url: pages.birdsOfTheWorld, kind: 'species-account', note: '物种分布、栖息地和季节性活动的公开物种账户；与 eBird 同属 Cornell Lab，不重复计为独立路线证据组。' })
  if (pages.birdreport) sources.push({ id: `birdreport-${bird.birdId}`, title: `中国观鸟记录中心 · ${bird.name}`, url: pages.birdreport, kind: 'observation-portal', note: '中国观鸟记录中心公开查询入口。本轮未批量抓取逐条记录，因此仅作查询入口。' })
  return sources
}
const anchorSequenceForSegment = (bird, segment, stayType) => {
  const [start, end] = segment
  const season = start <= 13 ? 'spring' : 'autumn'
  const routeAnchors = routeAnchorsFor(bird.birdId, season)
  const anchorIds = routeAnchors.length ? routeAnchors : (existingResearchById.get(bird.birdId)?.mappedWetlandIds ?? []).filter((id) => wetlandsById.has(id))
  if (!anchorIds.length) return []
  const stayAnchor = routePointForStayType(bird.birdId, season, stayType)
  const stayIndex = stayAnchor ? anchorIds.indexOf(stayAnchor) : -1
  return { start, end, anchorIds, stayIndex: stayIndex >= 0 ? stayIndex : Math.floor((anchorIds.length - 1) / 2) }
}
const sanitizeExistingTerms = (records, bird) => records.map((record) => {
  if (record.presence !== 'inside') return record
  if (!Array.isArray(record.coordinates) || pointInBasin(record.coordinates)) return record
  if (bird.stayType === 'resident' && basinEdgeWetlandIds.has(record.wetlandId)) {
    return {
      ...record,
      basinEdge: true,
      basinEdgeKm: 7.6,
      note: '黄河三角洲位于流域面边界外约 7.6 km，作为黄河口关联湿地保留显示；不代表单只个体 GPS 定位。',
    }
  }
  const season = record.termIndex <= 13 ? 'spring' : 'autumn'
  const candidates = routeAnchorsFor(bird.birdId, season)
    .map((id) => wetlandsById.get(id))
    .filter((wetland) => wetland && pointInBasin([wetland.longitude, wetland.latitude]))
  if (candidates.length) {
    const nearest = candidates.reduce((best, wetland) => (
      distanceKm([wetland.longitude, wetland.latitude], record.coordinates) < distanceKm([best.longitude, best.latitude], record.coordinates)
        ? wetland
        : best
    ))
    return {
      ...record,
      wetlandId: nearest.id,
      coordinates: [nearest.longitude, nearest.latitude],
      locationName: nearest.name,
      anchorRemappedFrom: record.wetlandId || record.locationName || null,
      note: '原代表性锚点位于流域面外，已吸附到本物种同季节路线中的流域内锚点；不代表单只个体 GPS 定位。',
    }
  }
  const outsideRegion = record.locationName || record.outsideRegion || bird.winteringArea || bird.breedingArea
  return {
    ...record,
    presence: 'outside',
    phase: null,
    stayType: null,
    wetlandId: null,
    coordinates: null,
    locationName: outsideRegion,
    outsideRegion,
    pointBasis: 'range-label',
    note: '代表性位置位于流域面外，仅保留区域说明，不绘制地图点。',
  }
})

const newPointTerms = (bird, researchBird) => {
  const phaseByTerm = researchBird.phaseByTerm
  const segments = insideSegments(phaseByTerm)
  const segmentPlans = segments.map((segment) => anchorSequenceForSegment(bird, segment, researchBird.stayType))
  return phaseByTerm.map((phase, termIndex) => {
    const segmentIndex = segments.findIndex(([start, end]) => termIndex >= start && termIndex <= end)
    const segmentPlan = segmentIndex >= 0 ? segmentPlans[segmentIndex] : null
    const inside = phase !== 'absent' && segmentPlan?.anchorIds.length
    const start = segmentPlan?.start ?? termIndex
    const end = segmentPlan?.end ?? termIndex
    let wetlandId = null
    if (inside) {
      if (phase === 'arrival') wetlandId = segmentPlan.anchorIds[0]
      else if (phase === 'departure') wetlandId = segmentPlan.anchorIds.at(-1)
      else if (phase === 'stay') wetlandId = segmentPlan.anchorIds[Math.max(0, Math.min(segmentPlan.anchorIds.length - 1, segmentPlan.stayIndex))]
      else {
        const ratio = end > start ? (termIndex - start) / (end - start) : 0
        wetlandId = segmentPlan.anchorIds[Math.round(ratio * (segmentPlan.anchorIds.length - 1))]
      }
    }
    const wetland = wetlandId ? wetlandsById.get(wetlandId) : null
    const season = seasonForTerm(termIndex)
    const outsideRegion = season === 'summer' || season === 'late-summer' ? researchBird.breedingArea : researchBird.winteringArea
    const direction = phase === 'arrival' ? bird.arrivalFrom : phase === 'departure' ? bird.departureTo : null
    return {
      termIndex,
      term: terms[termIndex],
      presence: inside ? 'inside' : 'outside',
      phase: inside ? phase : null,
      stayType: inside && phase === 'stay' ? researchBird.stayType : null,
      wetlandId,
      coordinates: wetland ? [wetland.longitude, wetland.latitude] : null,
      locationName: wetland?.name || outsideRegion,
      outsideRegion: inside ? null : outsideRegion,
      direction: direction && direction !== 'local' ? direction : null,
      pointBasis: inside ? 'wetland-anchor' : 'range-label',
      confidence: bird.confidence || 'low',
      sourceIds: sourceIdsFor(bird),
      note: '代表性节气位置，不代表单只个体 GPS 定位。',
    }
  })
}

const researchBirds = migration.birds.map((bird) => {
  const catalog = catalogById.get(bird.birdId)
  const existing = existingResearchById.get(bird.birdId)
  const stayType = profileStayType[bird.profile] || existing?.stayType || 'stopover'
  const phaseByTerm = bird.phaseByTerm || bird.stateByTerm || existing?.phaseByTerm || terms.map(() => 'absent')
  if (!Array.isArray(phaseByTerm) || phaseByTerm.length !== terms.length) throw new Error(`${bird.birdId} must have ${terms.length} term states.`)
  const routeAnchors = [...new Set([...routeAnchorsFor(bird.birdId, 'spring'), ...routeAnchorsFor(bird.birdId, 'autumn')])]
  const catalogAnchors = (catalog?.mappedWetlandIds || catalog?.wetlands || []).filter((id) => wetlandsById.has(id))
  return {
    birdId: bird.birdId,
    name: bird.name,
    latin: catalog?.latin || null,
    profile: bird.profile,
    breedingArea: bird.breedingArea,
    stopoverArea: bird.stopoverArea || catalog?.wetlandText || bird.basinRole || null,
    winteringArea: bird.winteringArea,
    routeSummary: bird.routeSummary,
    routeNarrative: bird.routeNarrative || null,
    basinRole: bird.basinRole,
    annualWindow: bird.annualWindow,
    migrationDirections: { arrivalFrom: directionLabel[bird.arrivalFrom] || bird.arrivalFrom || null, departureTo: directionLabel[bird.departureTo] || bird.departureTo || null },
    stayType,
    mappedWetlandIds: routeAnchors.length ? routeAnchors : catalogAnchors,
    phaseByTerm,
    confidence: bird.confidence || 'generalized',
    evidenceNote: bird.evidenceNote || '依据公开分布与项目汇编资料作概括性节气转换。',
    sourceText: bird.sourceText || null,
    sourceFile: bird.sourceFile || null,
    sourceIds: sourceIdsFor(bird),
    sources: sourceFor(bird),
    seasonRoutes: ['spring', 'autumn'].map((season) => {
      const route = routeByBirdSeason.get(`${bird.birdId}:${season}`)
      return route ? { id: route.id, season, lineStyle: route.lineStyle, sourceGroups: route.sourceGroups, pointCount: route.points.length, inBasinCount: route.inBasinCount } : null
    }).filter(Boolean),
  }
})

const research = {
  metadata: {
    title: '黄河流域候鸟群像 · 24 节气资料与点位转换底稿',
    version: '3.0.0',
    generatedAt: '2026-11-07',
    speciesCount: researchBirds.length,
    migratoryCount: researchBirds.filter((bird) => bird.stayType !== 'resident').length,
    residentCount: researchBirds.filter((bird) => bird.stayType === 'resident').length,
    method: '公开物种账户、湿地网络资料和项目已有资料的广泛核对；点位是叙事性代表位置，不代表单只个体 GPS 轨迹。',
    statusModel: { phase: ['arrival', 'stay', 'departure'], stayType: ['stopover', 'breeding', 'wintering', 'resident'] },
    routePolicy: '每个迁徙鸟种提供春、秋各一条物种层面代表性季节路线；路线由越冬地、流域停歇/繁殖节点和繁殖地组成，不是单只个体 GPS 航迹。',
    termOrder: terms,
  },
  sharedSources,
  birds: researchBirds,
}
writeJson('src/data/migration-ensemble-research.json', research)

const pointBirds = researchBirds.map((bird) => {
  const migrationBird = migration.birds.find((item) => item.birdId === bird.birdId)
  const existing = existingPointsById.get(bird.birdId)
  const termsRecords = existing?.terms?.length === terms.length && bird.stayType !== 'resident'
    ? sanitizeExistingTerms(existing.terms, bird)
    : bird.stayType === 'resident'
      ? bird.phaseByTerm.map((phase, termIndex) => {
          const mappedIds = (bird.mappedWetlandIds ?? []).filter((id) => wetlandsById.has(id))
          const inlandId = mappedIds.find((id) => {
            const candidate = wetlandsById.get(id)
            return pointInBasin([candidate.longitude, candidate.latitude])
          })
          const wetland = wetlandsById.get(inlandId || mappedIds[0] || 'w09')
          const isBasinEdge = Boolean(wetland && !pointInBasin([wetland.longitude, wetland.latitude]) && basinEdgeWetlandIds.has(wetland.id))
          return {
            termIndex,
            term: terms[termIndex],
            presence: 'inside',
            phase: 'stay',
            stayType: 'resident',
            wetlandId: wetland?.id || null,
            coordinates: wetland ? [wetland.longitude, wetland.latitude] : null,
            locationName: wetland?.name || '黄河流域',
            outsideRegion: null,
            direction: null,
            pointBasis: 'wetland-anchor',
            confidence: bird.confidence,
            sourceIds: bird.sourceIds,
            ...(isBasinEdge ? {
              basinEdge: true,
              basinEdgeKm: 7.6,
              note: '黄河三角洲位于流域面边界外约 7.6 km，作为黄河口关联湿地保留显示；不代表单只个体 GPS 定位。',
            } : {
              note: '代表性留居位置，不代表单只个体 GPS 定位。',
            }),
          }
        })
      : newPointTerms(migrationBird, bird)
  return { birdId: bird.birdId, name: bird.name, stayType: bird.stayType, terms: termsRecords }
})

writeJson('src/data/migration-ensemble-points.json', {
  metadata: {
    title: `黄河流域候鸟群像 · ${researchBirds.length}×24 节气代表点位`,
    version: '3.0.0',
    speciesCount: pointBirds.length,
    migratoryCount: pointBirds.filter((bird) => bird.stayType !== 'resident').length,
    residentCount: pointBirds.filter((bird) => bird.stayType === 'resident').length,
    coordinateOrder: '[longitude, latitude]',
    termOrder: terms,
    caveat: '点位吸附至项目已有湿地节点；流域外节气只保留区域说明，不绘制地图点。点位是代表性节气锚点，不等于单只个体 GPS 定位。',
  },
  birds: pointBirds,
})
const residentCount = researchBirds.filter((bird) => bird.stayType === 'resident').length
const newBirdCount = researchBirds.filter((bird) => !existingResearchById.has(bird.birdId)).length
console.log(`Generated ${researchBirds.length} research and point records (${researchBirds.length - residentCount} migratory + ${residentCount} resident) × ${terms.length} terms; extended ${newBirdCount} new birds.`)

