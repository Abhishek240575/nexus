# One-command deploy for Nexus. Run from the repo root in PowerShell:  .\deploy.ps1
# Optional: .\deploy.ps1 -Migrate apps\api\017_nexus_ai_tools.sql
param([string]$Migrate = "")
$ErrorActionPreference = "Stop"
$srv = "nexus_de1@103.86.176.105"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "FAILED: $what (nothing further was run)" } }

Write-Host "1/5 Build API"; Push-Location apps\api; npm run build; Check "API build"; Pop-Location
Write-Host "2/5 Build web"; Push-Location apps\web; npm run build; Check "web build"; Pop-Location

Write-Host "3/5 Pack"
tar -czf api-dist.tgz -C apps\api dist; Check "pack api"
tar -czf web-dist.tgz -C apps\web\dist .; Check "pack web"

Write-Host "4/5 Upload and unpack (you will be asked for the server password twice)"
$files = @("api-dist.tgz", "web-dist.tgz")
if ($Migrate -ne "") { Copy-Item $Migrate migrate.sql -Force; $files += "migrate.sql" }
scp @files "${srv}:~/"; Check "upload"

$remote = @"
set -e
cp -r ~/api/dist ~/api/dist.bak-$stamp
tar --exclude=node_modules -czf ~/nexus_web.bak-$stamp.tgz -C ~/public_html/nexus .
rm -rf ~/api/dist && tar -xzf ~/api-dist.tgz -C ~/api
tar -xzf ~/web-dist.tgz -C ~/public_html/nexus
chmod 755 ~/public_html/nexus/assets
if [ -f ~/migrate.sql ]; then DB=`$(grep -m1 '^DATABASE_URL=' ~/api/.env | cut -d= -f2- | tr -d "\"'\r"); psql "`$DB" -f ~/migrate.sql; rm ~/migrate.sql; fi
rm -f ~/api-dist.tgz ~/web-dist.tgz
echo DEPLOY-OK
"@
$remote = $remote -replace "`r", ""
ssh $srv $remote; Check "server unpack"
Remove-Item api-dist.tgz, web-dist.tgz, migrate.sql -ErrorAction SilentlyContinue

Write-Host "5/5 Deployed. Now restart Node in the MilesWeb panel (Active Site = nexus), then hard-refresh the site."
