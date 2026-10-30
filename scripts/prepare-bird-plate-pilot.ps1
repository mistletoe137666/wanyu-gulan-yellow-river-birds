$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dataPath = Join-Path $root 'src/data/birds.json'
$referenceRoot = Join-Path $root 'public/assets/birds/reference'
$archiveRoot = Join-Path $root 'project-data/birds/images/reference-photo'
$promptRoot = Join-Path $root 'project-data/birds/prompts'
$auditRoot = Join-Path $root 'project-data/birds/audit'
New-Item -ItemType Directory -Force -Path $referenceRoot,$archiveRoot,$promptRoot,$auditRoot | Out-Null

$pilotIds = @('YR-C003','YR-C011','YR-C014','YR-C029','YR-C045','YR-C062')
$data = Get-Content $dataPath -Raw -Encoding UTF8 | ConvertFrom-Json
$headers = @{ 'User-Agent' = 'YellowRiverBirdMap/0.1 (educational cartography project)' }
$manifest = @()

foreach ($bird in $data.catalog | Where-Object { $pilotIds -contains $_.id }) {
  $safeId = $bird.id -replace '[^A-Za-z0-9_-]', '_'
  $target = Join-Path $referenceRoot ($safeId + '.jpg')
  $source = $bird.imageSource
  if (-not (Test-Path $target)) {
    try {
      $uri = 'https://api.inaturalist.org/v1/observations?taxon_name=' + [Uri]::EscapeDataString($bird.latin) + '&photos=true&per_page=1&order=desc&order_by=created_at'
      $response = Invoke-RestMethod -Uri $uri -Headers $headers -TimeoutSec 20
      $observation = $response.results | Select-Object -First 1
      if ($observation.photos[0].url) {
        $source = $observation.photos[0].url -replace '/square\.', '/medium.'
        Invoke-WebRequest -Uri $source -Headers $headers -OutFile $target -TimeoutSec 25
      }
    } catch { }
  }
  if (Test-Path $target) {
    Copy-Item $target (Join-Path $archiveRoot ($safeId + '.jpg')) -Force
    $bird | Add-Member -Force NoteProperty imageReferencePhoto ('/assets/birds/reference/' + $safeId + '.jpg')
    $bird | Add-Member -Force NoteProperty imageReviewStatus 'pending'
    $bird | Add-Member -Force NoteProperty imagePromptVersion 'plate-v1'
  }
  $prompt = @(
    'Use case: scientific-educational',
    'Asset type: transparent natural-history bird plate for the Yellow River wetland map',
    "Primary request: create a scientifically accurate natural-history illustration of $($bird.name) ($($bird.latin)) based only on the supplied verified reference photograph and species facts.",
    "Subject facts: $($bird.introduction)",
    'Style/medium: restrained vintage ornithological plate, hand-painted feather detail, muted natural pigments, consistent with the existing project specimen plates.',
    'Composition/framing: complete bird, side profile or natural standing profile, centered on a 1536 x 1536 square canvas with generous transparent margins.',
    'Constraints: transparent background, no text, no labels, no watermark, preserve diagnostic bill shape, feet, plumage pattern and sexual dimorphism when relevant.',
    'Avoid: invented markings, wrong species, dramatic scenery, nest or habitat background, photorealistic background, decorative border.',
    "Reference photo: $source"
  ) -join [Environment]::NewLine
  Set-Content (Join-Path $promptRoot ($safeId + '-plate-v1.txt')) $prompt -Encoding UTF8
  $manifest += [pscustomobject]@{ id=$bird.id; name=$bird.name; latin=$bird.latin; group=$bird.group; protection=$bird.protection; referencePhoto=$bird.imageReferencePhoto; prompt='/project-data/birds/prompts/' + $safeId + '-plate-v1.txt'; status=$bird.imageReviewStatus }
}

$data | ConvertTo-Json -Depth 20 | Set-Content $dataPath -Encoding UTF8
$manifest | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $auditRoot 'pilot-manifest.json') -Encoding UTF8
$checklist = @(
    '# Bird plate pilot review checklist',
  '',
  'Pilot species: white crane, Baer s pochard, tundra swan, Saunders gull, white-tailed eagle, scaly-sided merganser.',
  '',
  'Review: species morphology, bill, feet, plumage, wing pattern, alpha edges, plate style, and atlas scale.',
  '',
  'pending means reference materials and prompts exist, but the generated plate is not approved.'
) -join [Environment]::NewLine
$checklist | Set-Content (Join-Path $auditRoot 'pilot-review-checklist.md') -Encoding UTF8
Write-Output ('Pilot manifest complete: ' + $manifest.Count + ' species')
