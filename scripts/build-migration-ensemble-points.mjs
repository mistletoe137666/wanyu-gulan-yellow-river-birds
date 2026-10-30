import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
const writeJson = (file, value) => fs.writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`, 'utf8')

const migration = readJson('src/data/migration-ensemble.json')
const wetlandsData = readJson('src/data/wetlands.json')
const birdsData = readJson('src/data/birds.json')
const termsData = readJson('src/data/solar-terms.json')
const existingResearch = fs.existsSync(path.join(root, 'src/data/migration-ensemble-research.json')) ? readJson('src/data/migration-ensemble-research.json') : null
const existingResearchById = new Map((existingResearch?.birds ?? []).map((bird) => [bird.birdId, bird]))
const wetlandsById = new Map(wetlandsData.wetlands.map((wetland) => [wetland.id, wetland]))
const catalogById = new Map((birdsData.catalog ?? []).map((bird) => [bird.id, bird]))
const terms = termsData.terms

const sharedSources = [
  { id: 'ramsar-china', title: 'Ramsar Convention · China wetlands', url: 'https://www.ramsar.org/country/china', kind: 'wetland-network', note: '用于核对黄河下游及东亚湿地网络的区域背景。' },
  { id: 'wetlands-international', title: 'East Asian-Australasian Flyway Partnership', url: 'https://www.eaaflyway.net/', kind: 'flyway-context', note: '用于迁徙通道和湿地网络的区域性背景。' },
  { id: 'movebank', title: 'Movebank · Animal tracking data repository', url: 'https://www.movebank.org/', kind: 'tracking-repository', note: '用于确认公开追踪资料的可获得性；本项目不把未下载的轨迹当作节气点。' },
  { id: 'china-flyway-action', title: '全国鸟类迁徙通道保护行动方案', url: 'https://www.forestry.gov.cn/', kind: 'china-policy', note: '用于中国迁徙通道和保护行动的政策背景。' },
  { id: 'birdlife-datazone', title: 'BirdLife International · DataZone', url: 'https://datazone.birdlife.org/', kind: 'species-account', note: '用于交叉查看全球分布范围、种群趋势和保护状态；页面资料按物种和地区持续更新。' },
  { id: 'iucn-red-list', title: 'IUCN Red List of Threatened Species', url: 'https://www.iucnredlist.org/', kind: 'species-account', note: '用于核对物种全球受胁等级和分布概况，不将等级直接等同于黄河流域内的局部数量。' },
  { id: 'cornell-ebird', title: 'Cornell Lab · eBird', url: 'https://ebird.org/', kind: 'species-account', note: '用于参考观鸟记录、季节分布和迁徙时间的公开观察线索；不把单条观察记录当作种群估计。' },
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
const sourcePageFor = (birdId) => catalogById.get(birdId)?.audio?.sourcePage || 'https://birdsoftheworld.org/bow/home'
const sourceTextFor = (bird) => bird.sourceText || '项目既有黄河流域鸟类资料汇编'
const sourceIdsFor = (bird) => bird.sourceIds?.length ? bird.sourceIds : [`bow-${bird.birdId}`, 'china-flyway-action', 'ramsar-china', 'wetlands-international']
const preferredAnchors = {
  breeding: ['w15', 'w17', 'w18', 'w01', 'w16', 'w23', 'w19'],
  wintering: ['w13', 'w11', 'w10', 'w09', 'w12', 'w14', 'w25', 'w26', 'w33'],
  stopover: ['w04', 'w05', 'w06', 'w08', 'w09', 'w10', 'w11', 'w13', 'w23', 'w24', 'w25'],
  resident: ['w09', 'w10', 'w11', 'w13', 'w06', 'w03', 'w16'],
}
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
const anchorIdsFor = (bird) => {
  const preferred = preferredAnchors[bird.stayType] || []
  const selected = preferred.filter((id) => bird.mappedWetlandIds.includes(id))
  const fallback = bird.mappedWetlandIds.filter((id) => !selected.includes(id)).slice(0, 6)
  return [...selected, ...fallback].slice(0, 6)
}

const researchBirds = migration.birds.map((bird) => {
  const phaseByTerm = bird.phaseByTerm || bird.stateByTerm || existingResearchById.get(bird.birdId)?.phaseByTerm || terms.map(() => 'absent')
  const stayType = profileStayType[bird.profile] || 'stopover'
  const catalog = catalogById.get(bird.birdId)
  const birdSources = [
    { id: `bow-${bird.birdId}`, title: `Birds of the World · ${bird.name}`, url: sourcePageFor(bird.birdId), kind: 'species-account', note: '物种分布、栖息地和季节性活动的公开物种账户。' },
    { id: 'china-flyway-action', title: '全国鸟类迁徙通道保护行动方案', url: 'https://www.forestry.gov.cn/', kind: 'china-policy', note: sourceTextFor(bird) },
  ]
  return {
    birdId: bird.birdId,
    name: bird.name,
    latin: catalog?.latin || null,
    breedingArea: bird.breedingArea,
    stopoverArea: bird.stopoverArea || catalog?.wetlandText || bird.basinRole || null,
    winteringArea: bird.winteringArea,
    routeSummary: bird.routeSummary,
    routeNarrative: bird.routeNarrative || null,
    basinRole: bird.basinRole,
    annualWindow: bird.annualWindow,
    migrationDirections: { arrivalFrom: directionLabel[bird.arrivalFrom] || bird.arrivalFrom || null, departureTo: directionLabel[bird.departureTo] || bird.departureTo || null },
    stayType,
    mappedWetlandIds: (catalog?.mappedWetlandIds || catalog?.wetlands || bird.mappedWetlandIds || []).filter((id) => wetlandsById.has(id)),
    phaseByTerm,
    confidence: bird.confidence || 'generalized',
    evidenceNote: bird.evidenceNote || '依据公开分布与项目汇编资料作概括性节气转换。',
    sourceText: bird.sourceText || null,
    sourceFile: bird.sourceFile || null,
    sourceIds: sourceIdsFor(bird),
    sources: birdSources,
  }
})

const research = {
  metadata: {
    title: '黄河流域候鸟群像 · 24 节气资料与点位转换底稿',
    version: '2.0.0',
    generatedAt: new Date().toISOString().slice(0, 10),
    method: '公开物种账户、湿地网络资料和项目已有资料的广泛核对；点位是叙事性代表位置，不代表单只个体 GPS 轨迹。',
    statusModel: { phase: ['arrival', 'stay', 'departure'], stayType: ['stopover', 'breeding', 'wintering', 'resident'] },
    termOrder: terms,
  },
  sharedSources,
  birds: researchBirds,
}
writeJson('src/data/migration-ensemble-research.json', research)

const pointBirds = researchBirds.map((bird) => {
  const ids = anchorIdsFor(bird).length ? anchorIdsFor(bird) : ['w09']
  const segments = insideSegments(bird.phaseByTerm)
  const records = bird.phaseByTerm.map((phase, termIndex) => {
    const inside = phase !== 'absent'
    const segment = segments.find(([start, end]) => termIndex >= start && termIndex <= end)
    const ratio = segment && segment[1] > segment[0] ? (termIndex - segment[0]) / (segment[1] - segment[0]) : 0
    const wetlandId = inside ? ids[Math.round(ratio * (ids.length - 1))] : null
    const wetland = wetlandId ? wetlandsById.get(wetlandId) : null
    const season = seasonForTerm(termIndex)
    const outsideRegion = season === 'summer' || season === 'late-summer' ? bird.breedingArea : bird.winteringArea
    const direction = phase === 'arrival' ? migration.birds.find((item) => item.birdId === bird.birdId)?.arrivalFrom : phase === 'departure' ? migration.birds.find((item) => item.birdId === bird.birdId)?.departureTo : null
    return {
      termIndex,
      term: terms[termIndex],
      presence: inside ? 'inside' : 'outside',
      phase: inside ? phase : null,
      stayType: inside && phase === 'stay' ? bird.stayType : null,
      wetlandId,
      coordinates: wetland ? [wetland.longitude, wetland.latitude] : null,
      locationName: wetland?.name || outsideRegion,
      outsideRegion: inside ? null : outsideRegion,
      direction: direction && direction !== 'local' ? direction : null,
      pointBasis: inside ? 'wetland-anchor' : 'range-label',
      confidence: bird.confidence,
      sourceIds: bird.sourceIds,
      note: '代表性节气位置，不代表单只个体 GPS 定位。',
    }
  })
  return { birdId: bird.birdId, name: bird.name, terms: records }
})
writeJson('src/data/migration-ensemble-points.json', {
  metadata: {
    title: '黄河流域候鸟群像 · 24×24 节气代表点位',
    version: '2.0.0',
    coordinateOrder: '[longitude, latitude]',
    termOrder: terms,
    caveat: '点位吸附至项目已有湿地节点；流域外节气只保留区域说明，不绘制地图点。',
  },
  birds: pointBirds,
})
const residentCount = migration.birds.filter((bird) => bird.profile === 'resident').length
console.log(`Generated ${researchBirds.length} bird records (${researchBirds.length - residentCount} migratory + ${residentCount} resident) × ${terms.length} terms.`)
