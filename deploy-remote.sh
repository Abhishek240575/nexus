#!/bin/bash
# Runs ON the server. Called by deploy.ps1 as: bash ~/deploy-remote.sh <stamp>
set -e
STAMP=$1
cp -r ~/api/dist ~/api/dist.bak-$STAMP
tar --exclude=node_modules -czf ~/nexus_web.bak-$STAMP.tgz -C ~/public_html/nexus .
rm -rf ~/api/dist
tar -xzf ~/api-dist.tgz -C ~/api
tar -xzf ~/web-dist.tgz -C ~/public_html/nexus
chmod 755 ~/public_html/nexus/assets
if [ -f ~/migrate.sql ]; then
  DB=$(grep -m1 '^DATABASE_URL=' ~/api/.env | cut -d= -f2- | tr -d "\"'\r")
  psql "$DB" -f ~/migrate.sql
  rm ~/migrate.sql
fi
rm -f ~/api-dist.tgz ~/web-dist.tgz
echo DEPLOY-OK
