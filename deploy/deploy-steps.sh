#!/usr/bin/env bash
# Build and (re)start JezoDrive from the code in /opt/jezodrive.
# Run as root by deploy/install.sh and by /usr/local/bin/jezodrive-deploy
# (which updates the code first). Safe to run again.
#
# Its output ends up in GitHub Actions logs, which are public once the repo
# is public: never print secrets or the first-admin install link here.
set -euo pipefail
cd /

APP=/opt/jezodrive
ETC=/etc/jezodrive
APP_USER=cryptpad

if [ "$(id -u)" -ne 0 ]; then
    echo "Run as root." >&2
    exit 1
fi

set -a
# shellcheck source=/dev/null
source "$ETC/jezodrive.env"   # MAIN_DOMAIN, SANDBOX_DOMAIN, EMBED_DOMAIN, OFFICE, ...
set +a

# The server has one slow CPU: people working in JezoDrive go first (saves
# through the connector stalled for most of a minute next to a build).
renice -n 15 -p $$ >/dev/null 2>&1 || true
ionice -c 3 -p $$ 2>/dev/null || true

as_app() { sudo -u "$APP_USER" -H -- env -C "$APP" "$@"; }
step() { printf '\n==> %s\n' "$*"; }

# Copy $1 to $2 with owner root and mode $3; say whether it changed.
sync_file() {
    if ! cmp -s "$1" "$2"; then
        install -o root -g root -m "$3" "$1" "$2"
        echo "updated $2"
        return 0
    fi
    return 1
}

step "Server helpers and services"
# jq: used by jezodrive-backup and jezodrive-status.
command -v jq >/dev/null || apt-get install -y -q jq >/dev/null || echo "could not install jq (apt busy?); next deploy tries again"
for f in jezodrive-deploy jezodrive-duckdns jezodrive-backup jezodrive-restore jezodrive-status jezodrive-connector jezodrive-files-account; do
    sync_file "$APP/deploy/bin/$f" "/usr/local/bin/$f" 755 || true
done
units_changed=0
for f in "$APP"/deploy/systemd/*; do
    if sync_file "$f" "/etc/systemd/system/$(basename "$f")" 644; then
        units_changed=1
    fi
done
if [ "$units_changed" = 1 ]; then
    systemctl daemon-reload
fi
systemctl enable --quiet cryptpad.service
# The Claude connector runs as its own user (it never reads CryptPad's data).
if ! id -u jdconnector >/dev/null 2>&1; then
    useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin jdconnector
fi
systemctl enable --quiet jezodrive-connector.service
# Disk and backup status for the site check (served as /jd-status.json).
install -d -o root -g root -m 755 /var/lib/jezodrive-status
systemctl enable --now --quiet jezodrive-status.timer
# Deleted documents, files and accounts: removed 14 days after deletion
# (archiveRetentionTime in config.js), daily after the backup.
systemctl enable --now --quiet jezodrive-purge-deleted.timer
# A new readable copy of the owner's drive goes to MEGA within minutes
systemctl enable --now --quiet jezodrive-files.path
systemctl start jezodrive-status.service || true

step "nginx"
# Keep the site config in step with the repo once install.sh has set up HTTPS.
site=/etc/nginx/sites-available/jezodrive.conf
if [ -e /etc/letsencrypt/live/jezodrive/fullchain.pem ] && [ -e "$site" ]; then
    tmp=$(mktemp)
    # shellcheck disable=SC2016
    envsubst '${MAIN_DOMAIN} ${SANDBOX_DOMAIN} ${EMBED_DOMAIN}' < "$APP/deploy/nginx/jezodrive.conf.template" > "$tmp"
    if ! cmp -s "$tmp" "$site"; then
        cp "$site" "$site.previous"
        install -o root -g root -m 644 "$tmp" "$site"
        if nginx -t -q; then
            systemctl reload nginx
            echo "updated $site"
        else
            install -o root -g root -m 644 "$site.previous" "$site"
            echo "new nginx config failed its test; kept the previous one" >&2
        fi
    else
        echo "nginx config up to date"
    fi
    rm -f "$tmp"
else
    echo "no HTTPS yet: install.sh writes the nginx config"
fi

step "Config"
install -o root -g "$APP_USER" -m 640 "$APP/deploy/config/config.js" "$APP/config/config.js"
tmp=$(mktemp)
# Only our variables: leave every other $ in the template alone.
# shellcheck disable=SC2016
envsubst '${MAIN_DOMAIN} ${SANDBOX_DOMAIN}' < "$APP/deploy/config/infra.js.template" > "$tmp"
install -o root -g "$APP_USER" -m 640 "$tmp" "$APP/config/infra.js"
rm -f "$tmp"
node --check "$APP/config/config.js"
node --check "$APP/config/infra.js"
echo "config.js and infra.js written (origin https://$MAIN_DOMAIN, sandbox https://$SANDBOX_DOMAIN)"

step "Dependencies"
# Reinstall only when the lockfile or the Node.js major version changed
# (native modules such as sodium-native are built for one Node.js version).
stamp="$APP/node_modules/.jezodrive-installed"
want="$(sha256sum "$APP/package-lock.json" | cut -d' ' -f1) node$(node -p 'process.versions.node.split(".")[0]')"
if [ "$(cat "$stamp" 2>/dev/null || true)" != "$want" ]; then
    as_app npm ci --omit=dev --no-audit --no-fund
    printf '%s\n' "$want" | as_app tee "$stamp" >/dev/null
else
    echo "node_modules up to date"
fi
as_app npm run --silent install:components
as_app node "$APP/deploy/patch-server.js" "$APP"
# Claude connector: its own small package (MCP SDK), same rule.
stamp="$APP/connector/node_modules/.jezodrive-installed"
want="$(sha256sum "$APP/connector/package-lock.json" | cut -d' ' -f1) node$(node -p 'process.versions.node.split(".")[0]')"
if [ "$(cat "$stamp" 2>/dev/null || true)" != "$want" ]; then
    as_app env -C "$APP/connector" npm ci --omit=dev --no-audit --no-fund
    printf '%s\n' "$want" | as_app tee "$stamp" >/dev/null
else
    echo "connector node_modules up to date"
fi
# Slide and diagram previews for Claude (check_document): a headless Chromium matching the
# connector's playwright-core, once per version. Skipped only when both slide
# previews (JD_RENDER) and diagram pictures (JD_DIAGRAM_PICTURES) are off.
BROWSERS=/opt/jezodrive-browsers
if [ "${JD_RENDER:-on}" != "off" ] || [ "${JD_DIAGRAM_PICTURES:-on}" != "off" ]; then
    pw_cli="$APP/connector/node_modules/playwright-core/cli.js"
    pw_want="$(node -p "require('$APP/connector/node_modules/playwright-core/package.json').version")"
    if [ "$(cat "$BROWSERS/.jezodrive-version" 2>/dev/null || true)" != "$pw_want" ]; then
        mkdir -p "$BROWSERS"
        if PLAYWRIGHT_BROWSERS_PATH="$BROWSERS" node "$pw_cli" install --with-deps --only-shell --no-progress chromium; then
            chmod -R a+rX "$BROWSERS"
            printf '%s\n' "$pw_want" > "$BROWSERS/.jezodrive-version"
        else
            echo "WARNING: Chromium for slide previews did not install; check_document will only do the text checks."
        fi
    else
        echo "slide preview browser up to date"
    fi
fi

if [ "${OFFICE:-no}" = "yes" ]; then
    step "OnlyOffice editors"
    rdfind_flag=--no-rdfind
    if command -v rdfind >/dev/null; then
        rdfind_flag=--rdfind
    fi
    # The owner accepted the Euro-Office and ONLYOFFICE licenses in install.sh.
    as_app ./install-office.sh --accept-license --check </dev/null \
        || as_app ./install-office.sh --accept-license "$rdfind_flag" </dev/null
fi

step "Build"
as_app npm run --silent build
# Page styles compiled ahead of time (www/common/LessLoader.js uses them), only
# when a style file changed. Without them browsers compile, as before.
css_stamp="$APP/www/jd-css/.jezodrive-sources"
css_want="$(as_app git ls-files -s -- '*.less' www/lib/less.min.js deploy/css/build.js | sha256sum | cut -d' ' -f1)"
if [ "$(cat "$css_stamp" 2>/dev/null || true)" != "$css_want" ]; then
    rm -rf "$APP/www/jd-css"
    if as_app nice -n 10 node "$APP/deploy/css/build.js" "$APP/www/jd-css"; then
        printf '%s\n' "$css_want" | as_app tee "$css_stamp" >/dev/null
    else
        rm -rf "$APP/www/jd-css" "$APP/www/jd-css.tmp"
        echo "WARNING: precompiled styles failed; browsers compile them as before."
    fi
else
    echo "precompiled styles up to date"
fi

# The version in the address of every file browsers keep for a year: it changes
# only when one of those files does (see deploy/patch-server.js).
web_hash=$(as_app git ls-files -s -- www customize customize.dist src package-lock.json scripts/copy-components.js install-office.sh | sha256sum | cut -c1-12)
printf 'JD_FRESH_KEY=%s\n' "$((16#$web_hash))" > "$ETC/fresh.env"
chmod 644 "$ETC/fresh.env"
restart_cryptpad=0

step "Registration"
# Invite only: close open sign-up once an admin account exists (before that
# the /install/ link still needs to work). New people join with an
# invitation link from Admin > User directory. The decree file is replayed
# when CryptPad starts, so the restart below applies it. After this first
# time the admin's own choice in the Admin panel wins: we never write it again.
decrees=/var/lib/jezodrive/data/decrees/decree.ndjson  # decreePath in config.js
if grep -qs '"RESTRICT_REGISTRATION"' "$decrees"; then
    echo "left as the admin set it"
elif grep -qs '"ADD_ADMIN_KEY"' "$decrees"; then
    printf '["RESTRICT_REGISTRATION",[true],"jezodrive-deploy",%s]\n' "$(date +%s000)" \
        | as_app tee -a "$decrees" >/dev/null
    restart_cryptpad=1
    echo "closed: invitations only"
else
    echo "still open: no admin account yet (use the /install/ link first)"
fi

step "Storage limits"
# Once: the admin account(s) get 5 GB of the 15 GB; everyone else starts
# with the 1 GB default (config.js). From then on only Admin > Overview
# changes limits: once any limit was ever set, this never writes again.
if grep -qs '"ADD_ADMIN_KEY"' "$decrees" && ! grep -qs '"SET_QUOTA"' "$decrees"; then
    n=0
    while IFS= read -r key; do
        [ -n "$key" ] || continue
        jq -cn --arg k "$key" --argjson t "$(date +%s000)" \
            '["SET_QUOTA",[$k,{"limit":5368709120,"plan":"jezodrive","note":"first admin (deploy)"}],"jezodrive-deploy",$t]' \
            | as_app tee -a "$decrees" >/dev/null
        n=$((n + 1))
        restart_cryptpad=1
    done < <(jq -rs 'reduce .[] as $d ({}; if $d[0] == "ADD_ADMIN_KEY" then .[$d[1][0]] = true
        elif $d[0] == "RM_ADMIN_KEY" then del(.[$d[1][0]]) else . end) | keys[]' "$decrees")
    echo "admin accounts set to 5 GB: $n"
else
    echo "left as the admin set them"
fi

step "Restart"
# CryptPad restarts only when its own code, settings or the web files changed:
# a restart disconnects everyone who is working.
cp_hash=$({ as_app git ls-files -s -- server.js lib config package-lock.json; cat "$ETC/fresh.env" "$APP/config/config.js" \
    "$APP/config/infra.js" "$APP/node_modules/.jezodrive-installed" "$APP/deploy/patch-server.js" /etc/systemd/system/cryptpad.service; } | sha256sum | cut -d' ' -f1)
if [ "$restart_cryptpad" = 1 ] || [ "$(cat /run/jezodrive-cryptpad.code 2>/dev/null || true)" != "$cp_hash" ] \
    || ! systemctl is-active --quiet cryptpad.service \
    || [ "$(curl -s -o /dev/null --max-time 20 -w '%{http_code}' -H "Host: $MAIN_DOMAIN" http://127.0.0.1:3000/ || true)" != 200 ]; then
    systemctl restart cryptpad.service
    printf '%s\n' "$cp_hash" > /run/jezodrive-cryptpad.code
    echo "cryptpad restarted"
else
    echo "cryptpad unchanged, not restarted"
fi
# The Claude connector restarts only when its code, the CryptPad parts it
# loads or its settings changed: a restart drops Claude's calls for a moment.
# Sign-ins under way survive a restart (connector/lib/auth.js).
conn_hash=$(cd "$APP" && { find connector src/common -type f -not -path 'connector/node_modules/*' -print0 \
    | sort -z | xargs -0 sha256sum; cat node_modules/.jezodrive-installed connector/node_modules/.jezodrive-installed \
    /etc/systemd/system/jezodrive-connector.service /etc/jezodrive/jezodrive.env 2>/dev/null || true; } | sha256sum | cut -d' ' -f1)
if [ "$(cat /run/jezodrive-connector.code 2>/dev/null || true)" != "$conn_hash" ] \
    || ! systemctl is-active --quiet jezodrive-connector.service; then
    systemctl restart jezodrive-connector.service
    printf '%s\n' "$conn_hash" > /run/jezodrive-connector.code
    echo "connector restarted"
else
    echo "connector unchanged, not restarted"
fi
# The site check (server-watchdog.yml) runs this deploy to repair a site
# that is down: start nginx too when it has stopped.
systemctl is-active --quiet nginx.service || systemctl restart nginx.service || true

step "File cache"
# nginx keeps the web files compressed (nginx/jezodrive.conf.template). After
# an update the old ones go and the new ones are fetched once, so the first
# visitor does not wait for the small CPU to compress about 500 files.
if [ -d /var/cache/jezodrive-files ] && [ "$(cat /run/jezodrive-files.version 2>/dev/null || true)" != "$web_hash" ]; then
    find /var/cache/jezodrive-files -mindepth 1 -type f -delete || true
    ver=''
    for _ in $(seq 30); do
        ver=$(curl -s --max-time 5 -H "Host: $MAIN_DOMAIN" http://127.0.0.1:3000/api/config | grep -oE 'ver=[0-9.]+-[0-9]+' | head -1 || true)
        [ -z "$ver" ] || break
        sleep 1
    done
    if [ -n "$ver" ]; then
        { jq -r '.o[]' "$APP"/customize/preload/*.json | sort -u | sed "s|^|https://$MAIN_DOMAIN|"
          jq -r '.i[]' "$APP"/customize/preload/*.json | sort -u | sed "s|^|https://$SANDBOX_DOMAIN|"; } \
            | { grep -vF '?' || true; } | sed "s|\$|?$ver|" \
            | { timeout 150 xargs -P 2 -n 25 curl -s --max-time 60 --resolve "$MAIN_DOMAIN:443:127.0.0.1" --resolve "$SANDBOX_DOMAIN:443:127.0.0.1" >/dev/null || true; }
        printf '%s\n' "$web_hash" > /run/jezodrive-files.version
        echo "filled: $(find /var/cache/jezodrive-files -type f | wc -l) files, $(du -sh /var/cache/jezodrive-files | cut -f1)"
    else
        echo "WARNING: CryptPad did not answer; the cache fills with the first visits."
    fi
else
    echo "up to date"
fi

step "Health"
failed=0
row() { printf '  %-22s %s\n' "$1" "$2"; }
http_code() { curl -s -o /dev/null --max-time 10 -w '%{http_code}' "$@" || true; }

code=000
for _ in $(seq 1 45); do
    code=$(http_code -H "Host: $MAIN_DOMAIN" http://127.0.0.1:3000/)
    [ "$code" = "200" ] && break
    sleep 2
done

commit=$(sudo -u "$APP_USER" git -C "$APP" log -1 --format='%h %s')
row "commit" "$commit"
row "cryptpad service" "$(systemctl is-active cryptpad.service || true)"
row "nginx" "$(systemctl is-active nginx.service || true)"
row "API (port 3000)" "$code"
[ "$code" = "200" ] || failed=1
ccode=000
for _ in $(seq 1 10); do
    ccode=$(http_code -H "Host: $MAIN_DOMAIN" http://127.0.0.1:3100/claude/health)
    [ "$ccode" = "200" ] && break
    sleep 1
done
row "connector (port 3100)" "$ccode $(systemctl is-active jezodrive-connector.service || true)"
[ "$ccode" = "200" ] || failed=1
# Not a failure: the connector works without previews.
if { [ "${JD_RENDER:-on}" != "off" ] || [ "${JD_DIAGRAM_PICTURES:-on}" != "off" ]; } && [ -e /etc/letsencrypt/live/jezodrive/fullchain.pem ]; then
    preview=$(curl -s --max-time 90 -H "Host: $MAIN_DOMAIN" http://127.0.0.1:3100/claude/health/render || true)
    case "$preview" in
        *'diagrams only'*) row "slide previews" "off (small server)" ;;
        *'"ok":true'*) row "slide previews" "ok" ;;
        *) row "slide previews" "NOT WORKING: ${preview:-no answer}" ;;
    esac
    case "$preview" in
        *'"diagram":"ok"'*) row "diagram pictures" "ok" ;;
        *) row "diagram pictures" "NOT WORKING: $(printf '%s' "$preview" | sed -n 's/.*"diagram":"\([^"]*\)".*/\1/p')" ;;
    esac
fi

if [ -e /etc/letsencrypt/live/jezodrive/fullchain.pem ]; then
    for host in "$MAIN_DOMAIN" "$SANDBOX_DOMAIN" "$EMBED_DOMAIN"; do
        c=$(http_code --resolve "$host:443:127.0.0.1" "https://$host/")
        expect='2xx or 3xx'
        good=0
        case "$c" in 2??|3??) good=1 ;; esac
        if [ "$host" = "$EMBED_DOMAIN" ]; then
            # Reserved for the planned embed service: nginx answers 404 for now.
            expect=404
            good=0
            [ "$c" = 404 ] && good=1
        fi
        if [ "$good" = 1 ]; then
            row "https $host" "$c ok"
        else
            row "https $host" "$c (expected $expect)"
            failed=1
        fi
    done
    row "certificate until" "$(openssl x509 -enddate -noout -in /etc/letsencrypt/live/jezodrive/fullchain.pem | cut -d= -f2)"
else
    row "https" "no certificate yet"
fi

row "DuckDNS timer" "$(systemctl is-active jezodrive-duckdns.timer || true)"
row "backup timer" "$(systemctl is-active jezodrive-backup.timer || true)"
last_backup=$(systemctl show jezodrive-backup.service -p ExecMainExitTimestamp --value)
backup_result=$(systemctl show jezodrive-backup.service -p Result --value)
row "last backup" "${last_backup:-never} (${backup_result:-?})"
# The nightly backup ends with a test restore; the first deploy with it runs
# one right away so the result is known before the next night.
bjson=/var/lib/jezodrive-status/backup.json
if systemctl is-enabled --quiet jezodrive-backup.timer 2>/dev/null \
        && ! jq -e '.restore_test' "$bjson" >/dev/null 2>&1; then
    timeout 600 /usr/local/bin/jezodrive-restore --test >/dev/null 2>&1 || true
fi
systemctl start jezodrive-status.service || true   # Admin > Overview reads it
row "restore test" "$(jq -r '.restore_test | "\(.time) \(.detail)"' "$bjson" 2>/dev/null || echo never)"
row "MEGA used" "$(jq -r 'if .mega_used_bytes then "\(.mega_used_bytes / 1073741824 * 10 | floor / 10) GB of \((.mega_total_bytes // 21474836480) / 1073741824 | floor) GB" else "unknown until the next backup" end' "$bjson" 2>/dev/null || echo unknown)"
# A failed nightly removal of deleted documents runs again now, so a fix
# shows its result without waiting a day (the error, ids cut out, is in
# /jd-status.json and in the row below).
purge_res=$(systemctl show jezodrive-purge-deleted.service -p Result --value 2>/dev/null || true)
if [ -n "$purge_res" ] && [ "$purge_res" != success ] \
        && systemctl is-enabled --quiet jezodrive-purge-deleted.timer 2>/dev/null; then
    timeout 900 systemctl start jezodrive-purge-deleted.service || true
    systemctl start jezodrive-status.service || true
fi
row "purge deleted last run" "$(jq -r '.purge_deleted // {} | "\(.last_run // "never") \(.result // "unknown")\(if .error then " " + .error else "" end)"' /var/lib/jezodrive-status/status.json 2>/dev/null || echo unknown)"
row "purge deleted timer" "$(systemctl is-active jezodrive-purge-deleted.timer || true), next $(systemctl show jezodrive-purge-deleted.timer -p NextElapseUSecRealtime --value 2>/dev/null || true)"
row "deleted, kept 14 days" "$(find /var/lib/jezodrive/data/archive -type f -name '*.ndjson' ! -name '*.metadata.ndjson' 2>/dev/null | wc -l) documents, $(du -sh /var/lib/jezodrive/data/archive 2>/dev/null | cut -f1)"
# Storage limits set in the admin panel (numbers only, never account keys):
# explains a storage bar the owner did not expect.
if [ -s "$decrees" ]; then
    row "storage decrees" "$(jq -rs 'def gb: (. / 1073741824 * 100 | floor) / 100 | tostring + " GB";
        [.[] | select(.[0] == "UPDATE_DEFAULT_STORAGE") | .[1][0] | gb] as $d
        | [.[] | select(.[0] == "SET_QUOTA") | .[1][1].limit | gb] as $q
        | [.[] | select(.[0] == "RM_QUOTA")] as $r
        | [.[] | select(.[0] | test("RETENTION|INACTIVE")) | "\(.[0])=\(.[1][0])"] as $t
        | "default changed: \($d | if length > 0 then join(", ") else "never" end); per-account limits set: \($q | if length > 0 then join(", ") else "none" end); removed: \($r | length); \($t | join(" "))"' "$decrees" 2>/dev/null || echo unreadable)"
fi
row "data size" "$(du -sh /var/lib/jezodrive 2>/dev/null | cut -f1)"
row "disk (/)" "$(df -h --output=avail,size,pcent / | tail -n1 | awk '{print $1 " free of " $2 " (" $3 " used)"}')"
row "memory free" "$(free -m | awk '/^Mem:/ {print $7 " MB of " $2 " MB"}')"

if [ "$failed" = 1 ]; then
    echo
    echo "Health check FAILED. Last log lines of the server:"
    # Never show the first-admin install link (it grants admin rights).
    journalctl -u cryptpad.service -n 40 --no-pager -o cat | grep -v '/install/#' || true
    exit 1
fi
echo
echo "Deploy OK."
