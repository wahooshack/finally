# Stop and remove the FinAlly container. The finally-data volume is kept. Safe to run again.

docker container inspect finally *> $null
if ($LASTEXITCODE -eq 0) { docker rm -f finally | Out-Null }
Write-Host "Stopped. Data is kept in the finally-data volume."
