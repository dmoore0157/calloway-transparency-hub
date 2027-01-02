#!/usr/bin/env bash
set -Eeuo pipefail
# Never accept a DB URL or project ref from the caller. Use an unlinked fresh directory,
# without project .env files or migration auto-execution. Do not start any Edge runtime.
: "${RUNNER_TEMP:?Run on disposable GitHub-hosted runner}"
: "${GITHUB_WORKSPACE:?}"
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
work="$RUNNER_TEMP/calloway-release-qa"
if [[ -e "$work" ]]; then echo "Unexpected prior QA directory"; exit 1; fi
mkdir -p "$work/supabase"
cp "$GITHUB_WORKSPACE/scripts/qa/config.toml" "$work/supabase/config.toml"
# Read current commands from pinned CLI; no credentials or remote linking.
cd "$work"
supabase --version
supabase start --help > /dev/null
supabase start -x edge-runtime,realtime,studio,imgproxy,logflare,vector,supavisor
# Fixed local container name. No cloud SQL command or credentials.
db=supabase_db_calloway-release-qa
docker inspect "$db" >/dev/null
psql_local() { docker exec -i "$db" psql -X -U postgres -d postgres --set ON_ERROR_STOP=1 "$@"; }
# Block new outbound connections from the Docker network on this ephemeral runner,
# while preserving local container-to-container and established/host connections.
# Docker pulls and Deno package caching were completed before this point.
# The db and other services share a bridge; inspect the actual subnet and set a
# DOCKER-USER firewall chain before any app migration can run.
net=$(docker inspect "$db" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
test -n "$net"
[[ "$(docker network inspect "$net" --format '{{.EnableIPv6}}')" = false ]]
subnet=$(docker network inspect "$net" --format '{{(index .IPAM.Config 0).Subnet}}')
[[ "$subnet" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9]+$ ]]
sudo iptables -I DOCKER-USER 1 -s "$subnet" ! -d "$subnet" -m conntrack --ctstate NEW -j REJECT
# Prevent cron dispatch even if a migration includes an immediate recurring schedule.
# All recorded migrations are individually transactional, including deactivation
# of any newly scheduled jobs before each commit. The database firewall is a second layer.
cd "$GITHUB_WORKSPACE"
for f in supabase/migrations/*.sql; do
  echo "Applying $(basename "$f") to disposable database"
  # Never execute migration files that opt out of the wrapper transaction or psql shell.
  if grep -Eiq '^[[:space:]]*(begin;|commit;|rollback;|\\!)' "$f"; then
    echo "Unexpected transaction or shell directive; review migration safety"; exit 1
  fi
  {
    printf 'BEGIN;\n'
    cat "$f"
    printf '\n'
    if [[ "$(basename "$f")" = 0001_init.sql ]]; then cat scripts/qa/legacy-ticket-status.sql; fi
    printf "\nDO \$qa\$ BEGIN IF to_regclass('cron.job') IS NOT NULL THEN UPDATE cron.job SET active = false; END IF; END \$qa\$;\nCOMMIT;\n"
  } | psql_local -q >/dev/null
done
psql_local -Atqc "SELECT CASE WHEN EXISTS(SELECT 1 FROM cron.job WHERE active) THEN 1 ELSE 0 END" | grep -qx 0
# PostgREST schema cache reload after direct SQL; wait for actual authenticated REST.
psql_local -q -c "NOTIFY pgrst, 'reload schema';"
cd "$work"
umask 077
supabase status -o json > "$work/status.json"
# Export ONLY ephemeral local keys. Never print status output to the public log.
python3 - "$work/status.json" "$GITHUB_ENV" <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))
url=d.get('API_URL','')
assert url in ('http://127.0.0.1:54321','http://localhost:54321'), 'Not local Supabase'
values={'SUPABASE_URL':'http://127.0.0.1:54321','SUPABASE_SERVICE_ROLE_KEY':d['SERVICE_ROLE_KEY'],'SUPABASE_ANON_KEY':d['ANON_KEY']}
with open(sys.argv[2],'a') as f:
    for k,v in values.items():
        assert isinstance(v,str) and v and '\n' not in v
        print('::add-mask::'+v)
        f.write(f'{k}={v}\n')
PY
