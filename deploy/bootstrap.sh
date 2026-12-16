#!/usr/bin/env bash
# JezoDrive: first step on a fresh Ubuntu 24.04 server. As the default user:
#
#   curl -fsSL https://raw.githubusercontent.com/JozkoAndroid/jezodrive/main/deploy/bootstrap.sh | bash
#
# It gets the code into /opt/jezodrive and hands over to deploy/install.sh,
# which asks a few questions. Safe to run again.

# Everything is inside main() so bash reads the whole script before running
# it: under "curl | bash", a command that reads stdin cannot eat the rest.
main() {
    set -euo pipefail
    local repo_url="https://github.com/JozkoAndroid/jezodrive.git"
    local app=/opt/jezodrive
    local app_user=cryptpad

    if ! { : </dev/tty; } 2>/dev/null; then
        echo "Run this in an interactive SSH session: the installer asks questions." >&2
        exit 1
    fi
    cd /

    echo "==> Installing git"
    sudo apt-get update -q </dev/null
    sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -q git ca-certificates </dev/null

    if ! id -u "$app_user" >/dev/null 2>&1; then
        echo "==> Creating the $app_user system user"
        sudo useradd --system --create-home --home-dir "/home/$app_user" --shell /usr/sbin/nologin "$app_user"
    fi

    if [ -d "$app/.git" ]; then
        echo "==> Updating $app"
        sudo -u "$app_user" -H git -C "$app" fetch --quiet "$repo_url" main </dev/null
        sudo -u "$app_user" -H git -C "$app" reset --quiet --hard FETCH_HEAD </dev/null
    else
        echo "==> Downloading JezoDrive into $app"
        sudo install -d -o "$app_user" -g "$app_user" -m 755 "$app"
        sudo -u "$app_user" -H git clone --quiet "$repo_url" "$app" </dev/null
    fi

    exec sudo bash "$app/deploy/install.sh" "$@" </dev/tty
}

main "$@"
