# Phase 2 safety check: run after `git add .`, before committing or pushing.
# Fails if any secret or personal photo is staged.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

$staged = git diff --cached --name-only
$bad = $staged | Where-Object {
    $_ -match '(^|/)\.env' -or
    $_ -match '(^|/)data/(Full Body|Wardrobe Items|thumbs)/' -or
    $_ -match '(^|/)data/(contact_sheet\.jpg|demo_cache\.json)$' -or
    $_ -match '(^|/)Wardrobe/' -or
    ($_ -match '\.(jpe?g|heic|png)$' -and $_ -notmatch '(^|/)static/') -or
    $_ -match '(^|/)\.venv/'
}
if ($bad) {
    Write-Host "STOP: these must not go to GitHub:" -ForegroundColor Red
    $bad | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    Write-Host "Unstage with: git restore --staged <path>"
    exit 1
}
Write-Host "OK: $($staged.Count) files staged, no secrets or photos." -ForegroundColor Green
$staged
