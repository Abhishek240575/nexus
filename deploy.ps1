# One-command deploy for Nexus. Run from the repo root in PowerShell:  .\deploy.ps1
# Optional: .\deploy.ps1 -Migrate apps\api\017_nexus_ai_tools.sql
param([string]$Migrate = "")
$ErrorActionPreference = "Stop"
$srv = "nexus_de1@103.86.176.105"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"

Write-Host "1/5 Build API"; Push-Location apps\api; npm run build; Pop-Location
Write-Host "2/5 Build web"; Push-Location apps\web; npm run build; Pop-Location

Write-Host "3/5 Pack"
tar -czf api-dist.tgz -C apps\api dist
tar -czf web-dist.tgz -C apps\web\dist .

Write-Host "4/5 Upload and unpack (backups: dist.bak-$stamp, nexus_web.bak-$stamp)"
scp api-dist.tgz web-dist.tgz "${srv}:~/"
if ($Migrate -ne "") { scp $Migrate "${srv}:~/migrate.sql" }
$remote = @"
set -e
cp -r ~/api/dist ~/api/dist.bak-$stamp
cp -r ~/public_html/nexus ~/nexus_web.bak-$stamp
rm -rf ~/api/dist && tar -xzf ~/api-dist.tgz -C ~/api
tar -xzf ~/web-dist.tgz -C ~/public_html/nexus
chmod 755 ~/public_html/nexus/assets
if [ -f ~/migrate.sql ]; then set -a; . ~/api/.env; set +a; psql "`$DATABASE_URL" -f ~/migrate.sql && rm ~/migrate.sql; fi
echo done
"@
ssh $srv $remote
Remove-Item api-dist.tgz, web-dist.tgz

Write-Host "5/5 Now restart Node in the MilesWeb panel (Active Site = nexus), then hard-refresh the site."
