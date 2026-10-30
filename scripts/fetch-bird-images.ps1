$ErrorActionPreference = 'Stop'

# Download a traceable reference image for every catalog bird. Existing transparent
# specimen plates stay local and are preferred over downloaded photographs.
$root = Split-Path -Parent $PSScriptRoot
$dataPath = Join-Path $root 'src/data/birds.json'
$assetRoot = Join-Path $root 'public/assets/birds/catalog'
$archiveRoot = Join-Path $root 'project-data/birds/images/reference-photo'
$generatedRoot = Join-Path $root 'project-data/birds/images/generated-plate'
New-Item -ItemType Directory -Path $assetRoot -Force | Out-Null
New-Item -ItemType Directory -Path $archiveRoot -Force | Out-Null
New-Item -ItemType Directory -Path $generatedRoot -Force | Out-Null

$data = Get-Content $dataPath -Raw -Encoding UTF8 | ConvertFrom-Json
$transparentByLatin = @{
  'Ciconia boyciana' = '/assets/birds/oriental-stork.png'
  'Cygnus cygnus' = '/assets/birds/swan.png'
  'Grus grus' = '/assets/birds/crane.png'
  'Ciconia nigra' = '/assets/birds/black-stork.png'
  'Platalea leucorodia' = '/assets/birds/spoonbill.png'
  'Recurvirostra avosetta' = '/assets/birds/avocet.png'
}
$headers = @{ 'User-Agent' = 'YellowRiverBirdMap/0.1 (educational cartography project)' }

foreach ($bird in @($data.catalog) + @($data.birds | Where-Object { $_.tier -eq 'candidate' })) {
  $existing = $transparentByLatin[$bird.latin]
  if ($existing) {
    $bird | Add-Member -Force NoteProperty imagePath $existing
    $bird | Add-Member -Force NoteProperty imageStatus 'transparent-specimen'
    $bird | Add-Member -Force NoteProperty imageSource '项目现有透明标本素材'
    $bird | Add-Member -Force NoteProperty imageAttribution $null
    $bird | Add-Member -Force NoteProperty imageReviewStatus 'approved'
    $bird | Add-Member -Force NoteProperty imageReferencePhoto $null
    $bird | Add-Member -Force NoteProperty imagePromptVersion $null
    continue
  }

  $safeId = ($bird.id -replace '[^A-Za-z0-9_-]', '_')
  $target = Join-Path $assetRoot ($safeId + '.jpg')
  $generatedTarget = Join-Path $generatedRoot ($safeId + '-plate.png')
  $relative = '/assets/birds/catalog/' + $safeId + '.jpg'
  $generatedRelative = '/assets/birds/catalog/' + $safeId + '-plate.png'
  if (Test-Path $generatedTarget) {
    $bird | Add-Member -Force NoteProperty imagePath $generatedRelative
    $bird | Add-Member -Force NoteProperty imageStatus 'generated-plate'
    $bird | Add-Member -Force NoteProperty imageReviewStatus 'pending'
    $bird | Add-Member -Force NoteProperty imagePromptVersion 'plate-v1'
    $bird | Add-Member -Force NoteProperty imageAttribution $bird.imageAttribution
    if (-not $bird.imageReferencePhoto) { $bird | Add-Member -Force NoteProperty imageReferencePhoto $null }
    continue
  }
  if (Test-Path $target) {
    $bird | Add-Member -Force NoteProperty imagePath $null
    $bird | Add-Member -Force NoteProperty imageStatus 'reference-photo'
    $bird | Add-Member -Force NoteProperty imageReviewStatus 'pending'
    if (-not $bird.imageReferencePhoto) { $bird | Add-Member -Force NoteProperty imageReferencePhoto $relative }
    $bird | Add-Member -Force NoteProperty imagePromptVersion 'plate-v1'
    $bird | Add-Member -Force NoteProperty imageAttribution $bird.imageAttribution
    continue
  }
  $source = $null
  $title = $null
  $artist = $null
  try {
    $page = Invoke-RestMethod -Uri ('https://en.wikipedia.org/api/rest_v1/page/summary/' + [Uri]::EscapeDataString(($bird.latin -replace ' ', '_'))) -Headers $headers -TimeoutSec 12
    if ($page.thumbnail.source) { $source = $page.thumbnail.source; $title = $page.title }
  } catch { }

  if (-not $source) {
    try {
      $obsUri = 'https://api.inaturalist.org/v1/observations?taxon_name=' + [Uri]::EscapeDataString($bird.latin) + '&photos=true&per_page=1&order=desc&order_by=created_at'
      $observations = Invoke-RestMethod -Uri $obsUri -Headers $headers -TimeoutSec 12
      $observation = $observations.results | Select-Object -First 1
      if ($observation.photos[0].url) {
        $source = $observation.photos[0].url -replace '/square\.', '/medium.'
        $title = $observation.taxon.name
        $artist = $observation.photos[0].attribution
      }
    } catch { }
  }

  if (-not $source) {
    try {
      $inatUri = 'https://api.inaturalist.org/v1/taxa?q=' + [Uri]::EscapeDataString($bird.latin) + '&rank=species&per_page=1'
      $inat = Invoke-RestMethod -Uri $inatUri -Headers $headers -TimeoutSec 12
      $taxon = $inat.results | Select-Object -First 1
      if ($taxon.default_photo.medium_url) {
        $source = $taxon.default_photo.medium_url
        $title = $taxon.name
        $artist = $taxon.default_photo.attribution
      }
    } catch { }
  }

  if (-not $source) {
    try {
      $query = [Uri]::EscapeDataString(('intitle:"' + $bird.latin + '"'))
      $commonsUri = "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=$query&gsrnamespace=6&gsrlimit=1&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=640"
      $commons = Invoke-RestMethod -Uri $commonsUri -Headers $headers -TimeoutSec 12
      $page = $commons.query.pages.PSObject.Properties.Value | Select-Object -First 1
      if ($page.imageinfo[0].thumburl) {
        $source = $page.imageinfo[0].thumburl
        $title = $page.title
        $artist = $page.imageinfo[0].extmetadata.Artist.value
      }
    } catch { }
  }

  if ($source) {
    if (-not (Test-Path $target)) {
      try { Invoke-WebRequest -Uri $source -Headers $headers -OutFile $target -TimeoutSec 25 } catch { }
    }
    if (Test-Path $target) {
      Copy-Item $target (Join-Path $archiveRoot ($safeId + '.jpg')) -Force
      $bird | Add-Member -Force NoteProperty imagePath $null
      $bird | Add-Member -Force NoteProperty imageStatus 'reference-photo'
      $bird | Add-Member -Force NoteProperty imageSource $source
      $bird | Add-Member -Force NoteProperty imageAttribution ('Wikipedia/Wikimedia Commons · ' + $title + $(if ($artist) { ' · ' + $artist } else { '' }))
      $bird | Add-Member -Force NoteProperty imageReviewStatus 'pending'
      $bird | Add-Member -Force NoteProperty imageReferencePhoto $relative
      $bird | Add-Member -Force NoteProperty imagePromptVersion 'plate-v1'
      continue
    }
  }

  $bird | Add-Member -Force NoteProperty imagePath $null
  $bird | Add-Member -Force NoteProperty imageStatus 'unavailable'
  $bird | Add-Member -Force NoteProperty imageSource $null
  $bird | Add-Member -Force NoteProperty imageReviewStatus 'pending'
  $bird | Add-Member -Force NoteProperty imageReferencePhoto $bird.imageReferencePhoto
  $bird | Add-Member -Force NoteProperty imagePromptVersion 'plate-v1'
  $bird | Add-Member -Force NoteProperty imageAttribution $bird.imageAttribution
}

$data.metadata | Add-Member -Force NoteProperty imageWorkflow 'Wikipedia/Wikimedia and iNaturalist reference images with source URLs; replace reference-photo files with reviewed transparent plates when available.'
$data | ConvertTo-Json -Depth 20 | Set-Content $dataPath -Encoding utf8
Write-Output ('Bird image workflow complete: ' + (@($data.catalog).Count) + ' catalog records')
