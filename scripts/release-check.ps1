param(
  [string]$Version = '',
  [string]$Root = '',
  [switch]$Remote
)

$ErrorActionPreference = 'Stop'

if (-not $Root) {
  $Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
}

$failures = [System.Collections.Generic.List[string]]::new()

function Fail-Check([string]$Message) {
  $failures.Add($Message)
  Write-Host "FAIL  $Message" -ForegroundColor Red
}

function Ok-Check([string]$Message) {
  Write-Host "OK    $Message" -ForegroundColor Green
}

function Read-Utf8([string]$Path) {
  return [IO.File]::ReadAllText($Path, [Text.UTF8Encoding]::new($false))
}

function Expect-Version([string]$Label, [string]$Actual, [string]$Expected) {
  if ($Actual -eq $Expected) {
    Ok-Check "$Label = $Actual"
  } else {
    Fail-Check "$Label is '$Actual', expected '$Expected'"
  }
}

function Read-SignatureText([string]$Path) {
  $raw = (Read-Utf8 $Path).Trim()
  try {
    $decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($raw))
    if ($decoded -match 'trusted comment:') { return $decoded }
  } catch {
  }
  return $raw
}

$packagePath = Join-Path $Root 'package.json'
$packageLockPath = Join-Path $Root 'package-lock.json'
$cargoPath = Join-Path $Root 'src-tauri\Cargo.toml'
$cargoLockPath = Join-Path $Root 'src-tauri\Cargo.lock'
$tauriPath = Join-Path $Root 'src-tauri\tauri.conf.json'
$changelogPath = Join-Path $Root 'docs\CHANGELOG.md'
$artifactsPath = Join-Path $Root 'artifacts'

foreach ($path in @($packagePath, $packageLockPath, $cargoPath, $cargoLockPath, $tauriPath, $changelogPath)) {
  if (-not (Test-Path -LiteralPath $path)) {
    Fail-Check "Missing file: $path"
  }
}
if ($failures.Count -gt 0) {
  Write-Host "Release check failed." -ForegroundColor Red
  exit 1
}

$package = (Read-Utf8 $packagePath) | ConvertFrom-Json
$expected = if ($Version) { $Version.TrimStart('v') } else { [string]$package.version }
if (-not $expected) {
  Fail-Check 'Could not determine the expected version.'
  exit 1
}

Expect-Version 'package.json' ([string]$package.version) $expected

$packageLockText = Read-Utf8 $packageLockPath
$packageLockVersion = [regex]::Match($packageLockText, '(?m)^\s*"version":\s*"([^"]+)"').Groups[1].Value
Expect-Version 'package-lock.json' $packageLockVersion $expected
$rootPackageVersion = [regex]::Match($packageLockText, '(?ms)"packages"\s*:\s*\{\s*"":\s*\{.*?"version"\s*:\s*"([^"]+)"').Groups[1].Value
if (-not $rootPackageVersion) {
  Fail-Check 'package-lock.json has no root package entry.'
} else {
  Expect-Version 'package-lock root package' $rootPackageVersion $expected
}

$cargo = Read-Utf8 $cargoPath
$cargoVersion = [regex]::Match($cargo, '(?ms)^\[package\].*?^version = "([^"]+)"').Groups[1].Value
Expect-Version 'Cargo.toml' $cargoVersion $expected

$cargoLock = Read-Utf8 $cargoLockPath
$cargoLockVersion = [regex]::Match($cargoLock, '(?ms)^\[\[package\]\]\s*\r?\nname = "cue"\s*\r?\nversion = "([^"]+)"').Groups[1].Value
Expect-Version 'Cargo.lock cue package' $cargoLockVersion $expected

$tauri = (Read-Utf8 $tauriPath) | ConvertFrom-Json
Expect-Version 'tauri.conf.json' ([string]$tauri.version) $expected
$updater = $tauri.plugins.updater
if ($updater.requireSignedVersion -eq $true) { Ok-Check 'updater requires signed updates' } else { Fail-Check 'updater.requireSignedVersion must be true' }
if ($updater.pubkey -eq 'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEU0NERFODU5MzVBRDdBNjYKUldSbWVxMDFXZWhONUJBN210aXNaNGhVQ01KTkN5UlU3RXdua01QanZFMVVzVDlzbEwzNXk3cW8K') { Ok-Check 'updater pubkey is pinned' } else { Fail-Check 'updater pubkey changed' }
$expectedEndpoint = 'https://github.com/gguatit/cue/releases/latest/download/latest.json'
if (@($updater.endpoints).Count -eq 1 -and [string]$updater.endpoints[0] -eq $expectedEndpoint) { Ok-Check 'updater endpoint is pinned' } else { Fail-Check 'updater endpoint changed' }
if ($updater.windows.installMode -eq 'passive') { Ok-Check 'updater install mode = passive' } else { Fail-Check 'updater install mode must be passive' }

$changelog = Read-Utf8 $changelogPath
if ($changelog -match "(?m)^##\s+$([regex]::Escape($expected))(?:\s|$)") {
  Ok-Check "CHANGELOG has a $expected section"
} else {
  Fail-Check "CHANGELOG has no $expected section"
}

if (-not (Test-Path -LiteralPath $artifactsPath)) {
  Fail-Check 'Missing artifacts directory.'
} else {
  $setupName = "Cue_$($expected)_x64-setup.exe"
  $setupPath = Join-Path $artifactsPath $setupName
  $exePath = Join-Path $artifactsPath 'cue.exe'
  $latestPath = Join-Path $artifactsPath 'latest.json'
  $shaPath = Join-Path $artifactsPath 'SHA256.txt'

  foreach ($path in @($setupPath, $exePath, $latestPath, $shaPath)) {
    if (Test-Path -LiteralPath $path) {
      Ok-Check "Found $(Split-Path -Leaf $path)"
    } else {
      Fail-Check "Missing artifact: $path"
    }
  }

  $otherSetups = @(Get-ChildItem -LiteralPath $artifactsPath -File -Filter 'Cue_*_x64-setup.exe' | Where-Object { $_.Name -ne $setupName })
  if ($otherSetups.Count -gt 0) {
    Fail-Check "Old setup files remain: $($otherSetups.Name -join ', ')"
  } else {
    Ok-Check 'No old setup files remain in artifacts'
  }

  $bundleSetupPath = Join-Path $Root "src-tauri\target\release\bundle\nsis\$setupName"
  if (-not (Test-Path -LiteralPath $bundleSetupPath)) {
    Fail-Check "Missing target bundle setup: $bundleSetupPath"
  } elseif (Test-Path -LiteralPath $setupPath) {
    $artifactSetupHash = (Get-FileHash -LiteralPath $setupPath -Algorithm SHA256).Hash
    $bundleSetupHash = (Get-FileHash -LiteralPath $bundleSetupPath -Algorithm SHA256).Hash
    if ($artifactSetupHash -eq $bundleSetupHash) {
      Ok-Check 'artifacts setup matches the built bundle'
    } else {
      Fail-Check 'artifacts setup does not match the built bundle'
    }
  }

  if (Test-Path -LiteralPath $latestPath) {
    $latestBytes = [IO.File]::ReadAllBytes($latestPath)
    $hasBom = $latestBytes.Length -ge 3 -and $latestBytes[0] -eq 0xEF -and $latestBytes[1] -eq 0xBB -and $latestBytes[2] -eq 0xBF
    if ($hasBom) {
      Fail-Check 'latest.json contains a UTF-8 BOM'
    } else {
      Ok-Check 'latest.json has no UTF-8 BOM'
    }

    $latest = ([Text.Encoding]::UTF8.GetString($latestBytes)) | ConvertFrom-Json
    Expect-Version 'latest.json' ([string]$latest.version) $expected

    $platform = $latest.platforms.'windows-x86_64'
    if ($null -eq $platform) {
      Fail-Check 'latest.json has no windows-x86_64 platform'
    } else {
      $expectedUrl = "https://github.com/gguatit/cue/releases/download/v$($expected)/$($setupName)"
      if ([string]$platform.url -eq $expectedUrl) {
        Ok-Check 'latest.json setup URL is current'
      } else {
        Fail-Check "latest.json setup URL is '$($platform.url)'"
      }

      $sigPath = Join-Path $Root "src-tauri\target\release\bundle\nsis\$($setupName).sig"
      if (-not (Test-Path -LiteralPath $sigPath)) {
        Fail-Check "Missing updater signature: $sigPath"
      } else {
        $expectedSignature = (Read-Utf8 $sigPath).Trim()
        if ([string]$platform.signature -eq $expectedSignature) {
          Ok-Check 'latest.json signature matches the .sig file'
        } else {
          Fail-Check 'latest.json signature does not match the .sig file'
        }
        $trustedLine = (Read-SignatureText $sigPath) -split "`r?`n" | Where-Object { $_ -match '^trusted comment:' } | Select-Object -First 1
        if (-not $trustedLine) {
          Fail-Check 'updater signature has no trusted comment'
        } elseif ($trustedLine -notmatch "(?:^|\s)version:$([regex]::Escape($expected))(?:\s|$)" -or $trustedLine -notmatch "(?:^|\s)file:$([regex]::Escape($setupName))(?:\s|$)") {
          Fail-Check 'updater signature trusted comment does not match this version and setup'
        } else {
          Ok-Check 'updater signature is bound to this version and setup'
        }
      }
    }
  }

  if (Test-Path -LiteralPath $shaPath) {
    $shaLines = (Read-Utf8 $shaPath) -split "\r?\n" | Where-Object { $_.Trim() }
    foreach ($file in @($setupName, 'cue.exe')) {
      $line = $shaLines | Where-Object { $_ -match "\s+[*]?$([regex]::Escape($file))$" } | Select-Object -First 1
      $artifactPath = Join-Path $artifactsPath $file
      if (-not $line) {
        Fail-Check "SHA256.txt has no entry for $file"
      } elseif (Test-Path -LiteralPath $artifactPath) {
        $actualHash = (Get-FileHash -LiteralPath $artifactPath -Algorithm SHA256).Hash
        $recordedHash = ($line -split '\s+')[0]
        if ($actualHash -eq $recordedHash) {
          Ok-Check "SHA256 matches $file"
        } else {
          Fail-Check "SHA256 mismatch for $file"
        }
      }
    }
  }

  if (Test-Path -LiteralPath $exePath) {
    $fileVersion = (Get-Item -LiteralPath $exePath).VersionInfo.FileVersion
    if ($fileVersion -and -not $fileVersion.StartsWith($expected)) {
      Fail-Check "cue.exe version is '$fileVersion', expected '$expected'"
    } elseif ($fileVersion) {
      Ok-Check "cue.exe version = $fileVersion"
    }
  }
}

$markdownLinkFailures = 0
$markdownFiles = @(
  Get-ChildItem -LiteralPath $Root -File -Filter 'README*.md' | Select-Object -ExpandProperty FullName
) + @(Get-ChildItem -LiteralPath (Join-Path $Root 'docs') -File -Filter '*.md' | Select-Object -ExpandProperty FullName)
foreach ($file in $markdownFiles) {
  if (-not (Test-Path -LiteralPath $file)) { continue }
  $text = Read-Utf8 $file
  foreach ($match in [regex]::Matches($text, '\[[^\]]+\]\(([^)]+)\)')) {
    $target = $match.Groups[1].Value.Trim()
    if ($target -match '^(https?://|mailto:|#)') { continue }
    $relative = ($target -split '#')[0].Trim()
    if (-not $relative) { continue }
    $resolved = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $file) $relative))
    if (-not (Test-Path -LiteralPath $resolved)) {
      Fail-Check "Broken local link in $(Split-Path -Leaf $file): $target"
      $markdownLinkFailures++
    }
  }
}
if ($markdownLinkFailures -eq 0) {
  Ok-Check 'Local Markdown links resolve'
}

if ($Remote) {
  $remoteUrl = 'https://github.com/gguatit/cue/releases/latest/download/latest.json'
  $remoteSetupName = "Cue_$($expected)_x64-setup.exe"
  $tempJson = Join-Path ([IO.Path]::GetTempPath()) ("cue-latest-" + [guid]::NewGuid().ToString('N') + '.json')
  try {
    & curl.exe -L --silent --show-error --max-time 60 --header 'Cache-Control: no-cache' --header 'Pragma: no-cache' -o $tempJson $remoteUrl
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $tempJson)) {
      Fail-Check "Could not download remote latest.json (curl exit $LASTEXITCODE)"
    } else {
      $remoteBytes = [IO.File]::ReadAllBytes($tempJson)
      $remoteBom = $remoteBytes.Length -ge 3 -and $remoteBytes[0] -eq 0xEF -and $remoteBytes[1] -eq 0xBB -and $remoteBytes[2] -eq 0xBF
      if ($remoteBom) {
        Fail-Check 'Remote latest.json contains a UTF-8 BOM'
      } else {
        Ok-Check 'Remote latest.json has no UTF-8 BOM'
      }

      $remoteLatest = ([Text.Encoding]::UTF8.GetString($remoteBytes)) | ConvertFrom-Json
      Expect-Version 'remote latest.json' ([string]$remoteLatest.version) $expected

      $remotePlatform = $remoteLatest.platforms.'windows-x86_64'
      if ($null -eq $remotePlatform) {
        Fail-Check 'Remote latest.json has no windows-x86_64 platform'
      } else {
        $expectedUrl = "https://github.com/gguatit/cue/releases/download/v$($expected)/$($remoteSetupName)"
        if ([string]$remotePlatform.url -eq $expectedUrl) {
          Ok-Check 'Remote setup URL is current'
        } else {
          Fail-Check "Remote setup URL is '$($remotePlatform.url)'"
        }

        $sigPath = Join-Path $Root "src-tauri\target\release\bundle\nsis\$($remoteSetupName).sig"
        if (-not (Test-Path -LiteralPath $sigPath)) {
          Fail-Check "Missing local updater signature: $sigPath"
        } else {
          $expectedSignature = (Read-Utf8 $sigPath).Trim()
          if ([string]$remotePlatform.signature -eq $expectedSignature) {
            Ok-Check 'Remote signature matches the local .sig file'
          } else {
            Fail-Check 'Remote signature does not match the local .sig file'
          }
        }

        $head = & curl.exe -I -L --silent --show-error --max-time 60 $expectedUrl 2>&1
        $headText = $head -join "`n"
        if ($LASTEXITCODE -ne 0 -or $headText -notmatch '(?m)^HTTP/[0-9.]+ 200') {
          Fail-Check 'Remote setup URL did not return 200'
        } else {
          Ok-Check 'Remote setup URL returns 200'
        }
      }
    }
  } catch {
    Fail-Check "Remote release check failed: $($_.Exception.Message)"
  } finally {
    if (Test-Path -LiteralPath $tempJson) {
      Remove-Item -LiteralPath $tempJson -Force -ErrorAction SilentlyContinue
    }
  }
}

if ($failures.Count -gt 0) {
  Write-Host ""
  Write-Host "Release check failed: $($failures.Count) issue(s)." -ForegroundColor Red
  exit 1
}

Write-Host ""
Write-Host "Release check passed for $expected." -ForegroundColor Green
