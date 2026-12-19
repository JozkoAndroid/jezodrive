#!/usr/bin/env bash
# JezoDrive server installer for Ubuntu 24.04 (Oracle Cloud Always Free:
# VM.Standard.A1.Flex on arm64, or the small VM.Standard.E2.1.Micro on x86_64).
# Normally started by deploy/bootstrap.sh. Runs as root and is safe to run
# again: every step checks what is already done.
#
#   sudo bash /opt/jezodrive/deploy/install.sh [options]
#     --reconfigure-duckdns   ask for the DuckDNS token again
#     --reconfigure-backup    ask for the MEGA login again
#     --reconfigure-office    ask again whether to install the office editors
#
# Secrets (DuckDNS token, MEGA login) are typed here, on the server, and stay
# on the server. Never paste them into a chat or commit them.
set -euo pipefail

# ------------------------------------------------------------------ settings
DUCKDNS_NAME="jezodrive"          # -> jezodrive.duckdns.org
# DuckDNS answers for sub-subdomains (sandbox.jezodrive.duckdns.org), so those
# are used by default. If they ever stop resolving, the installer offers these
# separate DuckDNS names instead (add them in the DuckDNS account first).
FALLBACK_SANDBOX_NAME="jezodrive-sandbox"
FALLBACK_EMBED_NAME="jezodrive-embed"
NODE_MAJOR=26                     # current Node.js LTS, what upstream's node:lts image runs
APP=/opt/jezodrive
DATA=/var/lib/jezodrive
ETC=/etc/jezodrive
APP_USER=cryptpad
DEPLOY_USER=jezodeploy
CERT_NAME=jezodrive
RCLONE_CONF=/root/.config/rclone/rclone.conf
RCLONE_REMOTE=jezodrive-mega
RCLONE_MIN_VERSION=1.69.0
# ----------------------------------------------------------------------------

export DEBIAN_FRONTEND=noninteractive
cd /

bold=$'\033[1m' yellow=$'\033[33m' red=$'\033[31m' green=$'\033[32m' reset=$'\033[0m'
say()  { printf '\n%s==> %s%s\n' "$bold" "$*" "$reset"; }
note() { printf '    %s\n' "$*"; }
warn() { printf '%s!!  %s%s\n' "$yellow" "$*" "$reset" >&2; }
die()  { printf '%sERROR: %s%s\n' "$red" "$*" "$reset" >&2; exit 1; }

# Prompts always read the terminal, so this also works under curl | bash.
# Before each prompt, keys pressed earlier are thrown away. Terminal escape
# codes (a terminal can send some when its window gains focus, invisible on
# screen) and carriage returns are removed from the answer.
flush_tty() { while read -r -s -t 0.1 -n 1000 _ </dev/tty; do :; done; }
clean_tty() { printf '%s' "$1" | sed -E $'s/\x1b\\[[0-9;?]*[@-~]//g; s/\x1b[@-_].//g; s/[\x01-\x1f\x7f]//g'; }
ask() {        # ask VAR "Question" [default]
    local reply=""
    flush_tty
    read -r -p "    $2 " reply </dev/tty || true
    reply=$(clean_tty "$reply")
    printf -v "$1" '%s' "${reply:-${3:-}}"
}
ask_secret() { # ask_secret VAR "Question"   (input is not shown)
    local reply=""
    flush_tty
    read -r -s -p "    $2 " reply </dev/tty || true
    printf '\n' >/dev/tty
    reply=$(clean_tty "$reply")
    printf -v "$1" '%s' "$reply"
}
yes_no() {     # yes_no "Question" Y|N   -> success means yes; asks until y, n or Enter
    local reply="" hint="[y/N]"
    [ "$2" = "Y" ] && hint="[Y/n]"
    while :; do
        flush_tty
        read -r -p "    $1 $hint " reply </dev/tty || true
        reply=$(clean_tty "$reply" | LC_ALL=C tr -cd 'A-Za-z')
        reply=${reply:-$2}
        case "$reply" in
            [yY]|[yY][eE][sS]) return 0 ;;
            [nN]|[nN][oO]) return 1 ;;
        esac
        warn "Type y (yes) or n (no), then press Enter."
    done
}
as_app() { sudo -u "$APP_USER" -H -- env -C "$APP" "$@"; }

RECONF_DUCKDNS=0
RECONF_BACKUP=0
RECONF_OFFICE=0
for arg in "$@"; do
    case "$arg" in
        --reconfigure-duckdns) RECONF_DUCKDNS=1 ;;
        --reconfigure-backup) RECONF_BACKUP=1 ;;
        --reconfigure-office) RECONF_OFFICE=1 ;;
        -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
        *) die "Unknown option: $arg (see --help)" ;;
    esac
done

# ------------------------------------------------------------------- checks
[ "$(id -u)" -eq 0 ] || die "Run as root: sudo bash $0"
{ : </dev/tty; } 2>/dev/null || die "This installer asks questions: run it in an interactive SSH session (ssh -t)."
[ -d "$APP/.git" ] || die "$APP is not a git checkout. Start with deploy/bootstrap.sh."
# shellcheck source=/dev/null
. /etc/os-release
if [ "${ID:-}" != "ubuntu" ] || [ "${VERSION_ID:-}" != "24.04" ]; then
    warn "Made for Ubuntu 24.04; this is ${PRETTY_NAME:-unknown}. Continuing anyway."
fi
ARCH=$(dpkg --print-architecture)

# ------------------------------------------------------------- env file I/O
get_env() { # get_env KEY default   (reads the existing env file, if any)
    local v=""
    [ -f "$ETC/jezodrive.env" ] && v=$(sed -n "s/^$1=//p" "$ETC/jezodrive.env" | tail -n1)
    printf '%s' "${v:-$2}"
}
compute_domains() {
    MAIN_DOMAIN="$DUCKDNS_NAME.duckdns.org"
    if [ "$USE_FALLBACK_NAMES" = "yes" ]; then
        SANDBOX_DOMAIN="$FALLBACK_SANDBOX_NAME.duckdns.org"
        EMBED_DOMAIN="$FALLBACK_EMBED_NAME.duckdns.org"
        DUCKDNS_SUBNAMES="$DUCKDNS_NAME,$FALLBACK_SANDBOX_NAME,$FALLBACK_EMBED_NAME"
    else
        SANDBOX_DOMAIN="sandbox.$MAIN_DOMAIN"
        EMBED_DOMAIN="embed.$MAIN_DOMAIN"
        DUCKDNS_SUBNAMES="$DUCKDNS_NAME"
    fi
    export MAIN_DOMAIN SANDBOX_DOMAIN EMBED_DOMAIN
}
write_env() {
    install -d -o root -g root -m 755 "$ETC"
    cat > "$ETC/jezodrive.env.new" <<EOF
# Written by deploy/install.sh; read by deploy/deploy-steps.sh and the
# jezodrive-* helpers. No secrets in here.
MAIN_DOMAIN=$MAIN_DOMAIN
SANDBOX_DOMAIN=$SANDBOX_DOMAIN
EMBED_DOMAIN=$EMBED_DOMAIN
DUCKDNS_SUBNAMES=$DUCKDNS_SUBNAMES
USE_FALLBACK_NAMES=$USE_FALLBACK_NAMES
OFFICE=$OFFICE
# Claude connector slide previews (headless Chromium). off below 2 GB RAM.
JD_RENDER=$JD_RENDER
EOF
    chmod 644 "$ETC/jezodrive.env.new"
    mv "$ETC/jezodrive.env.new" "$ETC/jezodrive.env"
}

USE_FALLBACK_NAMES=$(get_env USE_FALLBACK_NAMES no)
OFFICE=$(get_env OFFICE "")
[ "$RECONF_OFFICE" = 1 ] && OFFICE=""
MEM_MB=$(awk '/^MemTotal:/ {print int($2/1024)}' /proc/meminfo)
# The micro server has 1 GB: no room for Chromium next to CryptPad.
if [ "$MEM_MB" -lt 2000 ]; then JD_RENDER=$(get_env JD_RENDER off); else JD_RENDER=$(get_env JD_RENDER on); fi
compute_domains
write_env

say "JezoDrive installer: https://$MAIN_DOMAIN"

# --------------------------------------------------------------------- swap
# 4 GB RAM is enough to run, but npm and the build can spike. A swap file
# avoids the out-of-memory killer during deploys; the 1 GB micro gets 3 GB.
SWAP_GB=2
[ "$MEM_MB" -lt 2000 ] && SWAP_GB=3
if [ -z "$(swapon --show --noheadings)" ]; then
    say "Adding a $SWAP_GB GB swap file"
    if [ ! -f /swapfile ]; then
        fallocate -l "${SWAP_GB}G" /swapfile
        chmod 600 /swapfile
        mkswap /swapfile >/dev/null
    fi
    swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# ----------------------------------------------------------------- packages
say "Installing system packages"
echo "iptables-persistent iptables-persistent/autosave_v4 boolean true" | debconf-set-selections
echo "iptables-persistent iptables-persistent/autosave_v6 boolean true" | debconf-set-selections
apt-get update -q
apt-get install -y -q ca-certificates curl git unzip gnupg openssl sudo jq \
    nginx certbot gettext-base dnsutils \
    iptables-persistent netfilter-persistent \
    build-essential python3
# Optional: deduplicates the OnlyOffice files (saves disk space).
apt-get install -y -q rdfind || warn "rdfind is not available; OnlyOffice files will not be deduplicated."

# ------------------------------------------------------------------ node.js
node_major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo none)
if [ "$node_major" != "$NODE_MAJOR" ]; then
    say "Installing Node.js $NODE_MAJOR (NodeSource repository)"
    install -d -m 755 /etc/apt/keyrings
    curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
        | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
    echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" \
        > /etc/apt/sources.list.d/nodesource.list
    printf 'Package: nodejs\nPin: origin deb.nodesource.com\nPin-Priority: 600\n' \
        > /etc/apt/preferences.d/nodejs
    apt-get update -q
    apt-get install -y -q nodejs
fi
note "Node.js $(node -v), npm $(npm -v)"

# ----------------------------------------------------------------- firewall
# Oracle's Ubuntu images end the INPUT chain with a REJECT rule; the ACCEPT
# rules for 80 and 443 must come before it. (The VCN security list in the
# Oracle console must allow TCP 80 and 443 too.)
say "Opening ports 80 and 443 in iptables"
for port in 80 443; do
    rule=(-p tcp -m conntrack --ctstate NEW -m tcp --dport "$port" -j ACCEPT)
    if iptables -C INPUT "${rule[@]}" 2>/dev/null; then
        note "port $port already open"
        continue
    fi
    pos=$(iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" { print $1; exit }')
    if [ -n "$pos" ]; then
        iptables -I INPUT "$pos" "${rule[@]}"
    else
        iptables -A INPUT "${rule[@]}"
    fi
    note "port $port opened"
done
netfilter-persistent save >/dev/null
if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then
    ufw allow 80/tcp >/dev/null
    ufw allow 443/tcp >/dev/null
fi

# ------------------------------------------------------------ users, dirs
say "Users and folders"
if ! id -u "$APP_USER" >/dev/null 2>&1; then
    useradd --system --create-home --home-dir "/home/$APP_USER" --shell /usr/sbin/nologin "$APP_USER"
fi
if [ "$(stat -c %U "$APP")" != "$APP_USER" ]; then
    chown -R "$APP_USER:$APP_USER" "$APP"
fi
install -d -o "$APP_USER" -g "$APP_USER" -m 750 "$DATA"
install -d -o root -g root -m 755 "$ETC"
note "code: $APP   data: $DATA   settings: $ETC"

install_helpers() {
    local f changed=0
    for f in jezodrive-deploy jezodrive-duckdns jezodrive-backup jezodrive-restore jezodrive-status jezodrive-connector jezodrive-files-account; do
        install -o root -g root -m 755 "$APP/deploy/bin/$f" "/usr/local/bin/$f"
    done
    for f in "$APP"/deploy/systemd/*; do
        if ! cmp -s "$f" "/etc/systemd/system/$(basename "$f")"; then
            install -o root -g root -m 644 "$f" /etc/systemd/system/
            changed=1
        fi
    done
    if [ "$changed" = 1 ]; then
        systemctl daemon-reload
    fi
}
install_helpers

# ------------------------------------------------------------------ duckdns
say "DuckDNS"
if [ "$RECONF_DUCKDNS" = 1 ] || [ ! -s "$ETC/duckdns.token" ]; then
    note "Your DuckDNS token is on https://www.duckdns.org after signing in."
    note "It is saved only on this server, in $ETC/duckdns.token (readable by root only)."
    token=""
    while :; do
        ask_secret token "DuckDNS token (not shown):"
        token=$(printf '%s' "$token" | tr -d '[:space:]')
        if [[ $token =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]]; then
            break
        fi
        if [ -z "$token" ]; then
            warn "Nothing arrived. Paste with Ctrl+V or a right-click (it stays invisible), then press Enter."
        else
            warn "That does not look like a DuckDNS token: got ${#token} characters, it has 36 (like 1a2b3c4d-....). Try again."
        fi
    done
    (umask 077; printf '%s\n' "$token" > "$ETC/duckdns.token")
    unset token
fi
chown root:root "$ETC/duckdns.token"
chmod 600 "$ETC/duckdns.token"
write_env

update_duckdns() {
    local tries=0 token=""
    until /usr/local/bin/jezodrive-duckdns; do
        tries=$((tries + 1))
        [ "$tries" -lt 3 ] || die "DuckDNS keeps refusing the update. Check the token and the names ($DUCKDNS_SUBNAMES), then run: sudo bash $0 --reconfigure-duckdns"
        if [ "$USE_FALLBACK_NAMES" = "yes" ]; then
            warn "Are $FALLBACK_SANDBOX_NAME and $FALLBACK_EMBED_NAME added to your DuckDNS account?"
        fi
        if yes_no "Enter the DuckDNS token again?" Y; then
            ask_secret token "DuckDNS token (not shown):"
            token=$(printf '%s' "$token" | tr -d '[:space:]')
            (umask 077; printf '%s\n' "$token" > "$ETC/duckdns.token")
            unset token
        fi
    done
}
update_duckdns
PUBLIC_IP=$(cat "$ETC/public-ip")
systemctl enable --now --quiet jezodrive-duckdns.timer

resolves_to() { # resolves_to name ip   (asks a public resolver, like Let's Encrypt would)
    local got
    got=$(dig +short +time=3 +tries=1 A "$1" @1.1.1.1 2>/dev/null | tail -n1)
    [ "$got" = "$2" ]
}
wait_dns() { # wait_dns name ip seconds
    local end=$((SECONDS + $3))
    until resolves_to "$1" "$2"; do
        [ "$SECONDS" -lt "$end" ] || return 1
        sleep 10
    done
}
names_resolve() { # main name: up to 10 minutes; the others follow it at once
    local name seconds=600
    for name in "$MAIN_DOMAIN" "$SANDBOX_DOMAIN" "$EMBED_DOMAIN"; do
        note "waiting for $name -> $PUBLIC_IP"
        wait_dns "$name" "$PUBLIC_IP" "$seconds" || { warn "$name does not point to $PUBLIC_IP yet."; return 1; }
        seconds=180
    done
}
if ! names_resolve; then
    if [ "$USE_FALLBACK_NAMES" = "no" ] && resolves_to "$MAIN_DOMAIN" "$PUBLIC_IP"; then
        warn "The sandbox./embed. names under $MAIN_DOMAIN do not resolve."
        note "Alternative: separate DuckDNS names $FALLBACK_SANDBOX_NAME.duckdns.org and $FALLBACK_EMBED_NAME.duckdns.org."
        note "Add both in your DuckDNS account (same account, same token) before saying yes."
        if yes_no "Use the separate names?" N; then
            USE_FALLBACK_NAMES=yes
            compute_domains
            write_env
            update_duckdns
            names_resolve || die "DNS still does not resolve. Check the DuckDNS dashboard, then run this installer again."
        else
            die "DNS does not resolve. Check the DuckDNS dashboard, then run this installer again."
        fi
    else
        die "DNS does not resolve. Check the DuckDNS dashboard, then run this installer again."
    fi
fi
note "$MAIN_DOMAIN, $SANDBOX_DOMAIN and $EMBED_DOMAIN point to $PUBLIC_IP"

# -------------------------------------------------------------- onlyoffice
if [ -z "$OFFICE" ]; then
    say "Office editors"
    note "The Document, Spreadsheet and Presentation editors come from Euro-Office and"
    note "ONLYOFFICE (a large download). Installing them means accepting their licenses:"
    note "  https://github.com/Euro-Office/web-apps/blob/main/LICENSE.txt"
    note "  https://github.com/ONLYOFFICE/web-apps/blob/master/LICENSE"
    if yes_no "Install the office editors and accept both licenses?" Y; then
        OFFICE=yes
    else
        OFFICE=no
        note "Skipped. To add them later: edit OFFICE=yes in $ETC/jezodrive.env and run sudo jezodrive-deploy"
    fi
    write_env
fi

# -------------------------------------------------------- nginx + https
say "nginx and HTTPS certificate"
render() { # only our variables; nginx's own $host etc. stay untouched
    # shellcheck disable=SC2016
    envsubst '${MAIN_DOMAIN} ${SANDBOX_DOMAIN} ${EMBED_DOMAIN}' < "$1" > "$2"
}
cert_covers_names() {
    local f="/etc/letsencrypt/live/$CERT_NAME/fullchain.pem" sans name
    [ -s "$f" ] || return 1
    sans=$(openssl x509 -in "$f" -noout -ext subjectAltName 2>/dev/null | tr -s ', ' '\n')
    for name in "$MAIN_DOMAIN" "$SANDBOX_DOMAIN" "$EMBED_DOMAIN"; do
        grep -qxF "DNS:$name" <<< "$sans" || return 1
    done
}
install -d -m 755 /var/www/letsencrypt
install -m 644 "$APP/deploy/nginx/letsencrypt-webroot.conf" /etc/nginx/snippets/letsencrypt-webroot.conf
rm -f /etc/nginx/sites-enabled/default
systemctl enable --now --quiet nginx
if ! cert_covers_names; then
    # Port 80 only, so Let's Encrypt can check we own the names.
    render "$APP/deploy/nginx/acme.conf.template" /etc/nginx/sites-available/jezodrive.conf
    ln -sf /etc/nginx/sites-available/jezodrive.conf /etc/nginx/sites-enabled/jezodrive.conf
    nginx -t -q
    systemctl reload nginx
    certbot certonly --webroot -w /var/www/letsencrypt --cert-name "$CERT_NAME" \
        -d "$MAIN_DOMAIN" -d "$SANDBOX_DOMAIN" -d "$EMBED_DOMAIN" \
        --non-interactive --agree-tos --register-unsafely-without-email \
        --keep-until-expiring --expand
fi
install -d -m 755 /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\n# Load renewed JezoDrive certificates.\nsystemctl reload nginx\n' \
    > /etc/letsencrypt/renewal-hooks/deploy/jezodrive-reload-nginx
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/jezodrive-reload-nginx
systemctl enable --now --quiet certbot.timer || warn "certbot.timer not found: certificates will not renew by themselves."
render "$APP/deploy/nginx/jezodrive.conf.template" /etc/nginx/sites-available/jezodrive.conf
ln -sf /etc/nginx/sites-available/jezodrive.conf /etc/nginx/sites-enabled/jezodrive.conf
nginx -t -q
systemctl reload nginx
note "certificate valid until $(openssl x509 -enddate -noout -in "/etc/letsencrypt/live/$CERT_NAME/fullchain.pem" | cut -d= -f2)"

# ------------------------------------------------------- build and start
say "Building and starting JezoDrive (this takes a while the first time)"
deploy_ok=yes
bash "$APP/deploy/deploy-steps.sh" || deploy_ok=no

# ------------------------------------------------------------------ backups
say "Backups to MEGA"
rclone_version=$(rclone version 2>/dev/null | sed -n '1s/^rclone v//p' || true)
if [ -z "$rclone_version" ] || [ "$(printf '%s\n%s\n' "$RCLONE_MIN_VERSION" "$rclone_version" | sort -V | head -n1)" != "$RCLONE_MIN_VERSION" ]; then
    note "installing the current rclone from rclone.org (Ubuntu's is too old for MEGA)"
    tmpdir=$(mktemp -d)
    curl -fsSL -o "$tmpdir/rclone.deb" "https://downloads.rclone.org/rclone-current-linux-$ARCH.deb"
    dpkg -i "$tmpdir/rclone.deb" >/dev/null
    rm -rf "$tmpdir"
fi
note "$(rclone version | head -n1)"

remote_exists() { rclone --config "$RCLONE_CONF" listremotes 2>/dev/null | grep -qxF "$RCLONE_REMOTE:"; }
if [ "$RECONF_BACKUP" = 1 ] || ! remote_exists; then
    note "Every night at 03:30 the data is packed and uploaded to MEGA; the last 14 days are kept."
    note "Your MEGA login is saved only on this server, in $RCLONE_CONF (root only)."
    note "rclone stores the password obscured, which is NOT encryption: anyone with root here can read it."
    note "The MEGA account must NOT use two-factor login: a nightly job cannot type a 2FA code."
    note "If your main MEGA account has 2FA, make a separate free MEGA account for backups."
    if yes_no "Set up MEGA backups now?" Y; then
        install -d -m 700 "$(dirname "$RCLONE_CONF")"
        mega_user="" mega_pass="" mega_obscured=""
        for attempt in 1 2 3; do
            ask mega_user "MEGA email:"
            ask_secret mega_pass "MEGA password (not shown):"
            mega_obscured=$(rclone obscure - <<< "$mega_pass")
            unset mega_pass
            rclone --config "$RCLONE_CONF" config delete "$RCLONE_REMOTE" >/dev/null 2>&1 || true
            (umask 077; printf '[%s]\ntype = mega\nuser = %s\npass = %s\n\n' \
                "$RCLONE_REMOTE" "$mega_user" "$mega_obscured" >> "$RCLONE_CONF")
            unset mega_obscured
            chmod 600 "$RCLONE_CONF"
            if rclone --config "$RCLONE_CONF" mkdir "$RCLONE_REMOTE:jezodrive-backups"; then
                note "MEGA login works."
                break
            fi
            rclone --config "$RCLONE_CONF" config delete "$RCLONE_REMOTE" >/dev/null 2>&1 || true
            warn "MEGA login failed (attempt $attempt of 3): wrong email or password, or 2FA is on."
        done
    fi
fi
if remote_exists; then
    systemctl enable --now --quiet jezodrive-backup.timer
    if [ "$deploy_ok" = yes ] && yes_no "Run a first backup now, as a test?" Y; then
        if systemctl start jezodrive-backup.service; then
            note "First backup uploaded."
        else
            warn "The test backup failed. Details: sudo journalctl -u jezodrive-backup -n 30"
        fi
    fi
    backups=on
else
    systemctl disable --now --quiet jezodrive-backup.timer 2>/dev/null || true
    warn "No MEGA backups. Set them up later: sudo bash $0 --reconfigure-backup"
    backups=off
fi

# ------------------------------------------------------------- deploy user
say "Deploy access for GitHub Actions"
if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
    useradd --system --no-create-home --home-dir "/var/lib/$DEPLOY_USER" --shell /bin/sh "$DEPLOY_USER"
fi
usermod -p '*' "$DEPLOY_USER"   # no password, but not "locked" (key login keeps working)
# Home and key files belong to root, so the deploy user cannot change them.
install -d -o root -g root -m 755 "/var/lib/$DEPLOY_USER" "/var/lib/$DEPLOY_USER/.ssh"
if [ ! -s "$ETC/deploy_key" ]; then
    ssh-keygen -q -t ed25519 -N '' -C "jezodrive-github-actions" -f "$ETC/deploy_key"
fi
chmod 600 "$ETC/deploy_key"
# Whatever command the client sends, this key can only run the deploy.
printf 'restrict,command="sudo -n /usr/local/bin/jezodrive-deploy" %s\n' "$(cat "$ETC/deploy_key.pub")" \
    > "/var/lib/$DEPLOY_USER/.ssh/authorized_keys"
chmod 644 "/var/lib/$DEPLOY_USER/.ssh/authorized_keys"
sudoers_tmp=$(mktemp)
printf '# Written by deploy/install.sh: the deploy user may run the deploy, nothing else.\n%s ALL=(root) NOPASSWD: /usr/local/bin/jezodrive-deploy ""\n' \
    "$DEPLOY_USER" > "$sudoers_tmp"
visudo -cqf "$sudoers_tmp" || die "sudoers check failed"
install -o root -g root -m 440 "$sudoers_tmp" /etc/sudoers.d/jezodrive-deploy
rm -f "$sudoers_tmp"
note "user $DEPLOY_USER can only run /usr/local/bin/jezodrive-deploy"

# ------------------------------------------------------------------ summary
host_key=$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)
install_link=$(journalctl -u cryptpad.service -o cat --no-pager 2>/dev/null | grep -o 'https://[^ ]*/install/#[^ ]*' | tail -n1 || true)

line="------------------------------------------------------------------------"
printf '\n%s%s\n JezoDrive is installed: https://%s\n%s%s\n' "$green" "$line" "$MAIN_DOMAIN" "$line" "$reset"
if [ "$deploy_ok" != yes ]; then
    warn "The build or health check failed (see above). Fix it, then run: sudo jezodrive-deploy"
fi

cat <<EOF

1) GitHub secrets for automatic deploys
   github.com/JozkoAndroid/jezodrive > Settings > Secrets and variables > Actions
   > New repository secret. Paste them there, never into a chat.

   Name: DEPLOY_HOST
   Value:
$MAIN_DOMAIN

   Name: DEPLOY_KNOWN_HOSTS
   Value:
$MAIN_DOMAIN $host_key

   Name: DEPLOY_SSH_KEY
   Value (everything from BEGIN to END, both lines included):
EOF
cat "$ETC/deploy_key"
cat <<EOF

   Show them again later:
     sudo cat $ETC/deploy_key
     echo "$MAIN_DOMAIN \$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"

2) First admin account
EOF
if [ -n "$install_link" ]; then
    cat <<EOF
   Open this link and register: that account becomes the administrator.
   Keep the link private until then (anyone with it can become admin).
   $install_link
EOF
else
    cat <<EOF
   No install link in the log (an admin may already exist). It is printed once,
   when the server starts without an admin. Look for it with:
   sudo journalctl -u cryptpad -o cat | grep /install/#
EOF
fi
cat <<EOF

3) Close registration once your account exists:
   Administration > User directory > Close registration.
   (Logged-in users can still share documents with guests.)

4) Oracle console: the VCN security list must allow TCP 80 and 443 from
   0.0.0.0/0, or nobody can reach the site.

5) Claude connector (after step 2), see connector/README.md:
   sudo jezodrive-connector set-password
   In JezoDrive create a shared folder "Claude", copy its edit link, then:
   sudo jezodrive-connector set-folder
   In Claude add the custom connector https://$MAIN_DOMAIN/claude/mcp

Backups: $backups (nightly 03:30, 14 days kept, MEGA folder jezodrive-backups)
Logs:    sudo journalctl -u cryptpad -f   (connector: -u jezodrive-connector)
Deploy:  sudo jezodrive-deploy   (GitHub Actions runs it on every push to main)
EOF
