# One-command deploy for Nexus. Run from the repo root in PowerShell:  .\deploy.ps1
# Optional: .\deploy.ps1 -Migrate apps\api\017_nexus_ai_tools.sql
param([string]$Migrate = "")
$ErrorActionPreference = "Stop"
$srv = "nexus_de1@103.86.176.105"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "FAILED: $what" } }

Write-Host "1/5 Build API"; Push-Location apps\api; npm run build; Check "API build"; Pop-Location
Write-Host "2/5 Build web"; Push-Location apps\web; npm run build; Check "web build"; Pop-Location

Write-Host "3/5 Pack"
tar -czf api-dist.tgz -C apps\api dist; Check "pack api"
tar -czf web-dist.tgz -C apps\web\dist .; Check "pack web"
# the server script must have Unix line endings
$sh = (Get-Content -Raw deploy-remote.sh) -replace "`r`n", "`n"
[System.IO.File]::WriteAllText("$PWD\deploy-remote.tmp.sh", $sh, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "4/5 Upload and unpack (you will be asked for the server password twice)"
$files = @("api-dist.tgz", "web-dist.tgz")
if ($Migrate -ne "") { Copy-Item $Migrate migrate.sql -Force; $files += "migrate.sql" }
scp @files "${srv}:~/"; Check "upload"
scp deploy-remote.tmp.sh "${srv}:~/deploy-remote.sh"; Check "upload script"
ssh $srv "bash ~/deploy-remote.sh $stamp"; Check "server unpack (see messages above; the server may be partly updated)"
Remove-Item api-dist.tgz, web-dist.tgz, migrate.sql, deploy-remote.tmp.sh -ErrorAction SilentlyContinue

Write-Host "5/5 Deployed (DEPLOY-OK above). Now restart Node in the MilesWeb panel (Active Site = nexus), then hard-refresh the site."
