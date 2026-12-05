# Phase 2: deploy to Cloud Run.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File ".\scripts\deploy.ps1"
# The GEMINI_API_KEY is read from .env, passed via a temp file that is deleted afterwards, and never printed.
param(
    [string]$Project = "gdp-event-ucmylv",
    [string]$Region  = "asia-southeast1",
    [string]$Service = "wardrobe-planner"
)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

# 1. Phase 1 outputs must exist, or the live page will be empty.
foreach ($f in "app/main.py", "data/tags.json", "data/thumbs", "static/index.html") {
    if (-not (Test-Path $f)) { throw "Missing $f. Finish Phase 1 first." }
}

# 2. Read the key from .env without echoing it.
$line = Get-Content .env | Where-Object { $_ -match '^\s*GEMINI_API_KEY\s*=' } | Select-Object -First 1
if (-not $line) { throw "GEMINI_API_KEY not found in .env" }
$key = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")

# 3. Write env vars to a temp YAML file (UTF-8, no BOM) so the key never appears on a command line.
$envFile = Join-Path $env:TEMP ("wardrobe-env-" + [guid]::NewGuid() + ".yaml")
[IO.File]::WriteAllText($envFile, "GEMINI_API_KEY: '$key'`n", (New-Object Text.UTF8Encoding $false))

try {
    Write-Host "Deploying $Service to $Region in $Project (takes 3-6 min)..." -ForegroundColor Cyan
    gcloud run deploy $Service --source . `
        --project $Project --region $Region `
        --allow-unauthenticated --memory 1Gi --timeout 300 `
        --min-instances 1 --cpu-boost `
        --env-vars-file $envFile --quiet
    if ($LASTEXITCODE -ne 0) {
        throw "Deploy failed. Read the build log link above, or run: gcloud builds list --project $Project --limit 1"
    }
}
finally {
    Remove-Item $envFile -ErrorAction SilentlyContinue
}

# 4. Smoke test the live URL.
$url = gcloud run services describe $Service --project $Project --region $Region --format "value(status.url)"
Write-Host "Live URL: $url" -ForegroundColor Green
try {
    $health = Invoke-RestMethod "$url/api/health" -TimeoutSec 30
    Write-Host "/api/health -> $($health | ConvertTo-Json -Compress)" -ForegroundColor Green
    $wardrobe = Invoke-RestMethod "$url/api/wardrobe" -TimeoutSec 30
    Write-Host "/api/wardrobe -> OK" -ForegroundColor Green
} catch {
    Write-Host "Smoke test failed: $_" -ForegroundColor Red
    Write-Host "Logs: gcloud run services logs read $Service --project $Project --region $Region --limit 50"
}
Start-Process $url
