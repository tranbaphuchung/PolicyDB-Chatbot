param([switch]$SkipBuild)

$ErrorActionPreference = 'Stop'
$projectDirectory = $PSScriptRoot

if (-not $SkipBuild) {
    Push-Location (Join-Path $projectDirectory 'frontend')
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    } finally {
        Pop-Location
    }
}

Write-Host 'Starting Policy DB at http://127.0.0.1:8000 (model loading may take a few minutes).'
Push-Location (Join-Path $projectDirectory 'backend')
try {
    & python -u App.py
} finally {
    Pop-Location
}
