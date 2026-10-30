import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'src/data/migration-ensemble.json')
const migration = JSON.parse(fs.readFileSync(file, 'utf8'))

const passagePhases = () => {
  const phases = Array(24).fill('absent')
  ;[[3, 'arrival'], [4, 'stay'], [5, 'departure'], [14, 'arrival'], [15, 'stay'], [16, 'departure']]
    .forEach(([index, phase]) => { phases[index] = phase })
  return phases
}

const stopoverAreas = {
  'YR-C001': '青海湖、若尔盖及黄河上游高原湿地（春秋过境）',
  'YR-C002': '黄河三角洲、东平湖及渤海湾沿岸湿地',
  'YR-C003': '内蒙古莫莫格、向海及黄河下游湿地',
  'YR-C004': '黄河三角洲、三门峡至东平湖一线湿地',
  'YR-C005': '河套、黄河中下游浅滩及黄河三角洲',
  'YR-C006': '内蒙古东部草原湿地、黄河三角洲及华北湖泊',
  'YR-C007': '黄河三角洲及河套沿线湿地',
  'YR-C008': '河套、黄河中游农牧交错带与黄河三角洲',
  'YR-C009': '黄河三角洲国家级自然保护区及黄河中下游浅滩',
  'YR-C010': '黄河上游河谷、晋陕峡谷与中游库区',
  'YR-C011': '黄河三角洲、河南黄河湿地及华北湖泊',
  'YR-C012': '黄河上游湖泊、河套湿地与黄河三角洲',
  'YR-C014': '黄河三角洲、黄河中下游库区及华北湖泊',
  'YR-C015': '青海湖、若尔盖及黄河源区湿地',
  'YR-C016': '黄河三角洲、河南黄河湿地及华北浅水湖泊',
  'YR-C022': '黄河中游库区、三门峡与河南黄河河湖',
  'YR-C025': '红碱淖、黄河三角洲及华北盐碱湿地',
  'YR-C029': '黄河三角洲及渤海湾沿岸盐沼',
  'YR-C031': '黄河三角洲、渤海湾潮间带及黄河下游泥滩',
  'YR-C032': '黄河三角洲及渤海湾沿岸潮间带',
  'YR-C040': '黄河三角洲、黄河中下游河漫滩',
  'YR-C042': '黄河三角洲、河南黄河湿地与渤海湾沿岸',
  'YR-C044': '黄河上游高原、晋陕峡谷与河套边缘',
  'YR-C045': '黄河三角洲、黄河下游及渤海湾湿地',
  'YR-C046': '黄河中下游河谷与黄河三角洲（记录较少）',
  'YR-C056': '陕西秦岭及黄河中游河谷（少量过境记录）',
  'YR-C057': '黄河三角洲、河套与黄河中游库区',
  'YR-C062': '黄河中游清澈河段、三门峡及河南黄河湿地',
}

const supplementalBirds = [
  {
    birdId: 'YR-C006', name: '白头鹤', latin: 'Grus monacha',
    breedingArea: '俄罗斯远东、蒙古北部及中国东北湿地',
    winteringArea: '中国东部及日本、韩国部分湿地',
    routeSummary: '春秋沿东亚迁飞通道南北往返，黄河下游为代表性过境区域',
    basinRole: '停歇地（黄河下游湿地）',
    annualWindow: '3—4月北返、9—11月南迁，春秋经过黄河下游',
    sourceText: 'BirdLife DataZone、Cornell eBird、东亚—澳大利西亚迁飞区资料',
    sourceStatus: 'multi-source-summary', evidenceNote: '分布与迁徙方向有公开区域资料，黄河点位为概括性停歇叙事。', confidence: 'generalized', profile: 'passage',
    stateByTerm: passagePhases(), arrivalFrom: 'north', departureTo: 'south', mappedWetlandIds: ['w13', 'w11'], sourceIds: ['bow-YR-C006', 'china-coastal-waterbird-census', 'wetlands-international'], sourceFile: '补充停歇鸟种资料整理（2026-08）',
  },
  {
    birdId: 'YR-C016', name: '鸿雁', latin: 'Anser cygnoides',
    breedingArea: '蒙古高原、俄罗斯南部及中国东北湿地',
    winteringArea: '中国东部、中下游湖泊及沿海湿地',
    routeSummary: '春秋沿东亚内陆湿地通道迁徙，黄河流域为补给与停歇区域',
    basinRole: '停歇地（黄河中下游湿地）',
    annualWindow: '3—4月北返，9—11月南迁，秋季在黄河中下游补给',
    sourceText: 'BirdLife DataZone、Cornell eBird、Wetlands International',
    sourceStatus: 'multi-source-summary', evidenceNote: '迁徙方向和湿地利用有公开观察资料，数量不作精确估计。', confidence: 'generalized', profile: 'passage',
    stateByTerm: passagePhases(), arrivalFrom: 'north', departureTo: 'south', mappedWetlandIds: ['w10', 'w11', 'w13'], sourceIds: ['bow-YR-C016', 'china-coastal-waterbird-census', 'wetlands-international'], sourceFile: '补充停歇鸟种资料整理（2026-08）',
  },
  {
    birdId: 'YR-C031', name: '白腰杓鹬', latin: 'Numenius arquata',
    breedingArea: '欧亚大陆北部草原、湿地与苔原边缘',
    winteringArea: '南亚、东南亚及中国东部沿海湿地',
    routeSummary: '跨区域迁徙，春秋利用黄河三角洲和渤海湾潮间带补给',
    basinRole: '停歇地（黄河三角洲潮间带）',
    annualWindow: '3—5月春季北迁，8—10月秋季南迁，春秋经过黄河三角洲',
    sourceText: 'BirdLife DataZone、Cornell eBird、东亚—澳大利西亚迁飞区资料',
    sourceStatus: 'multi-source-summary', evidenceNote: '潮间带停歇为区域性概括，未使用单只个体 GPS 航迹。', confidence: 'generalized', profile: 'passage',
    stateByTerm: passagePhases(), arrivalFrom: 'north', departureTo: 'south', mappedWetlandIds: ['w13', 'w11'], sourceIds: ['bow-YR-C031', 'china-coastal-waterbird-census', 'wetlands-international'], sourceFile: '补充停歇鸟种资料整理（2026-08）',
  },
  {
    birdId: 'YR-C032', name: '大杓鹬', latin: 'Numenius madagascariensis',
    breedingArea: '俄罗斯远东、蒙古北部及东北亚湿地',
    winteringArea: '东南亚、澳大利亚北部及中国南方沿海',
    routeSummary: '东亚—澳大利西亚迁飞区长距离迁徙，黄河三角洲为沿海停歇节点',
    basinRole: '停歇地（黄河三角洲潮间带）',
    annualWindow: '4—5月北迁，8—10月南迁，春秋经过黄河三角洲',
    sourceText: 'BirdLife DataZone、Cornell eBird、East Asian–Australasian Flyway Partnership',
    sourceStatus: 'multi-source-summary', evidenceNote: '迁徙范围依据迁飞区公开资料概括，停歇地不代表完整种群分布。', confidence: 'generalized', profile: 'passage',
    stateByTerm: passagePhases(), arrivalFrom: 'north', departureTo: 'south', mappedWetlandIds: ['w13', 'w11'], sourceIds: ['bow-YR-C032', 'china-coastal-waterbird-census', 'wetlands-international'], sourceFile: '补充停歇鸟种资料整理（2026-08）',
  },
]

const byId = new Map((migration.birds ?? []).map((bird) => [bird.birdId, bird]))
byId.set('YR-C009', {
  ...byId.get('YR-C009'),
  basinRole: '停歇地（黄河三角洲）',
  profile: 'passage',
  stateByTerm: passagePhases(),
  arrivalFrom: 'northeast',
  departureTo: 'southwest',
  sourceIds: ['bow-YR-C009', 'china-coastal-waterbird-census', 'wetlands-international'],
  routeSummary: '春秋沿东亚迁飞通道往返，黄河三角洲是典型停歇与补给湿地',
})
byId.set('YR-C025', {
  ...byId.get('YR-C025'),
  routeNarrative: '黄河流域作为繁殖地与过境停歇地：繁殖季到达后完成繁殖，迁徙季经黄河湿地补给并前往越冬区域。',
})
supplementalBirds.forEach((bird) => byId.set(bird.birdId, bird))
migration.birds = [...byId.values()].map((bird) => ({
  ...bird,
  stopoverArea: bird.stopoverArea || stopoverAreas[bird.birdId] || bird.basinRole || '黄河流域相关湿地（概括性记录）',
  routeNarrative: bird.routeNarrative || (bird.profile === 'resident'
    ? '以黄河流域及周边河谷为全年活动范围，季节性移动不作为跨区迁徙路径。'
    : ['passage', 'long-passage'].includes(bird.profile) || String(bird.basinRole || '').includes('停歇') || String(bird.basinRole || '').includes('过境')
      ? '黄河流域作为停歇地：由繁殖地或越冬地到达，停留补给后继续前往另一季节区域。'
      : '黄河流域作为繁殖地或越冬地：从另一季节区域到达，完成季节活动后返回。'),
}))
migration.metadata = {
  ...migration.metadata,
  title: '迁徙群像·28种资料名录（24种迁徙鸟类）',
  selectionMethod: '综合保护等级、黄河流域湿地关联、迁徙角色、物种代表性与公开资料可得性选取；常驻鸟保留资料但不进入迁徙统计。',
  sourceStatus: '物种分布、停歇区域和季节方向为公开资料综合整理；位置用于群像叙事，不等同于个体 GPS 航迹。',
}
fs.writeFileSync(file, `${JSON.stringify(migration, null, 2)}\n`, 'utf8')
console.log(`Updated migration ensemble: ${migration.birds.length} bird records, including 4 supplemental stopover species.`)
