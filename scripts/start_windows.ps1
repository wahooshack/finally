# Start FinAlly in Docker on http://localhost:8000. Safe to run again. -Build rebuilds the image.
param([switch]$Build)

Set-Location (Join-Path $PSScriptRoot "..")

if (-not (Test-Path ".env")) {
    (Get-Content ".env.example") -replace "^LLM_MOCK=.*", "LLM_MOCK=true" | Set-Content -Encoding ascii ".env"
    Write-Host "Chat runs in mock mode. Add OPENROUTER_API_KEY to .env and set LLM_MOCK=false for the real AI."
}

docker image inspect finally *> $null
if ($Build -or $LASTEXITCODE -ne 0) {
    docker build -t finally .
    if ($LASTEXITCODE -ne 0) { Write-Host "Image build failed."; exit 1 }
}

docker container inspect finally *> $null
if ($LASTEXITCODE -eq 0) { docker rm -f finally | Out-Null }

docker run -d --name finally -v finally-data:/app/db -p 127.0.0.1:8000:8000 --env-file .env finally | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host "Container did not start."; exit 1 }

$deadline = (Get-Date).AddSeconds(30)
$up = $false
while (-not $up -and (Get-Date) -lt $deadline) {
    try {
        Invoke-WebRequest "http://127.0.0.1:8000/api/health" -UseBasicParsing -TimeoutSec 2 | Out-Null
        $up = $true
    } catch {
        Start-Sleep -Milliseconds 500
    }
}
if (-not $up) { Write-Host "FinAlly did not answer within 30 s. See: docker logs finally"; exit 1 }

Write-Host "FinAlly is running at http://localhost:8000"
Start-Process "http://localhost:8000"
