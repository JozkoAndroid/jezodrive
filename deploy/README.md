# Server setup and deploys

Everything needed to run JezoDrive on one Ubuntu 24.04 server: made for
Oracle Cloud Always Free with free DuckDNS names: the small
VM.Standard.E2.1.Micro (x86_64, 1/8 OCPU, 1 GB) or, when Oracle has room, the
VM.Standard.A1.Flex (arm64, 1 OCPU / 4 GB). Nothing in it is Oracle-only
except the iptables note and the two Oracle workflows.

## Creating the Oracle server

Oracle's free Ampere servers are often "out of capacity". `oci-launch-retry.sh`
keeps trying and creates the network, firewall rules and server itself. Two ways
to run it:

- **GitHub (no tab to keep open):** the workflow `oracle-launch.yml` runs it
  every 10 minutes once two repository secrets exist. In the Oracle console:
  profile icon, My profile, API keys, Add API key, Generate API key pair,
  Download private key, Add. Then in GitHub (Settings, Secrets and variables,
  Actions) add `OCI_CONFIG` = the "Configuration file preview" text and
  `OCI_API_KEY` = the downloaded `.pem` file's contents. When the server exists
  the workflow opens an issue with its IP and switches itself off; on an error
  that retrying cannot fix it opens an issue with a link to the log.
- **Cloud Shell:** see the top of `oci-launch-retry.sh`.
- **Small server now:** the workflow `oracle-micro.yml` ("Create small Oracle
  server", same secrets) creates `jezodrive-micro`. Press Run workflow once.
  On the micro, `install.sh` adds 3 GB swap and sets `JD_RENDER=off` (no
  Chromium slide previews for Claude: no room in 1 GB).

### Keeping it running

Oracle stops Always Free servers that stay idle for 7 days (under 20% CPU and
network), after a warning email. `server-watchdog.yml` ("Keep server running")
checks every 15 minutes and starts any stopped `jezodrive*` server, then opens
an issue. To stop a server on purpose, disable that workflow first.

### Moving to the A1 server later

1. Let `oracle-launch.yml` create `jezodrive` (A1), or run it again.
2. On the old server, so it stops claiming the names:
   `sudo jezodrive-backup && sudo systemctl disable --now jezodrive-duckdns.timer`.
3. On the new one: run `bootstrap.sh` (First install), then the Restore steps
   below. DuckDNS points the names at the new IP by itself.
4. Update the three deploy secrets it prints, disable "Keep server running",
   terminate `jezodrive-micro` in the Oracle console, enable it again.

The SSH public key the server trusts is `owner-ssh.pub`.

## First install

Before you start:

- The repository must be **public**: the server downloads it without a login.
- Oracle console, VCN security list: allow TCP 22, 80 and 443 from `0.0.0.0/0`.
- Have your DuckDNS token and the MEGA login for backups at hand. You type
  them on the server only.

Then, logged in over SSH as `ubuntu`:

```bash
curl -fsSL https://raw.githubusercontent.com/JozkoAndroid/jezodrive/main/deploy/bootstrap.sh | bash
```

It asks for the DuckDNS token, whether to install the office editors (their
licenses), and the MEGA login. At the end it prints the three GitHub secrets,
the first-admin link and what is left to do. Running it again is safe.

## What ends up where

| Path | What |
| --- | --- |
| `/opt/jezodrive` | this repository (user `cryptpad`); read-only for the running server |
| `/var/lib/jezodrive` | all data: documents, files, accounts (backed up) |
| `/etc/jezodrive/jezodrive.env` | domain names and options, no secrets |
| `/etc/jezodrive/duckdns.token` | DuckDNS token (root only) |
| `/etc/jezodrive/deploy_key` | private key for GitHub Actions (root only) |
| `/root/.config/rclone/rclone.conf` | MEGA login for backups (root only) |

Services: `cryptpad` (the app, port 3000 behind nginx), `nginx`,
`jezodrive-duckdns.timer` (every 5 minutes), `jezodrive-backup.timer`
(03:30 nightly), `certbot.timer` (certificate renewal).

Domains: `jezodrive.duckdns.org` (the app), `sandbox.jezodrive.duckdns.org`
(CryptPad's sandbox origin, required for security) and
`embed.jezodrive.duckdns.org` (reserved for interactive embeds, 404 for now).

## Files in this folder

| File | Role |
| --- | --- |
| `bootstrap.sh` | entry point for `curl \| bash`: gets the code, starts `install.sh` |
| `install.sh` | installs and configures everything (root, asks questions) |
| `deploy-steps.sh` | writes config, installs packages, builds, restarts, health report |
| `bin/jezodrive-deploy` | pulls `main`, then runs `deploy-steps.sh` (used by GitHub Actions) |
| `bin/jezodrive-duckdns` | points the DuckDNS names at this server |
| `bin/jezodrive-backup` | packs `/var/lib/jezodrive` and uploads it to MEGA, keeps 14 days |
| `config/config.js` | CryptPad server config (paths, limits) |
| `config/infra.js.template` | CryptPad origins and ports |
| `nginx/`, `systemd/` | web server and service files |

## Deploys

A push to `main` (not only `.md` files) runs `.github/workflows/deploy.yml`.
It logs in as `jezodeploy`, whose key can do one thing only: run
`/usr/local/bin/jezodrive-deploy`. That pulls `main`, runs `deploy-steps.sh`
and prints a health report. Until the three secrets exist the workflow skips.

By hand on the server: `sudo jezodrive-deploy`.

Actions logs are public once the repository is: the deploy output must never
contain secrets or the first-admin link.

## Backups

Nightly at 03:30 a `.tar.gz` of `/var/lib/jezodrive` plus the config files
goes to the MEGA folder `jezodrive-backups`; older than 14 days is deleted.
Documents are encrypted by CryptPad before they reach the server, so the
archives hold ciphertext. Mind the 20 GB of a free MEGA account: 14 copies of
your data must fit.

The MEGA account must not use two-factor login (rclone cannot answer a code
each night). Use a separate MEGA account for backups if needed.

```bash
sudo jezodrive-backup                                    # back up now
sudo bash /opt/jezodrive/deploy/install.sh --reconfigure-backup   # new MEGA login
```

Restore (replaces the current data):

```bash
sudo rclone --config /root/.config/rclone/rclone.conf lsf jezodrive-mega:jezodrive-backups
sudo rclone --config /root/.config/rclone/rclone.conf copy jezodrive-mega:jezodrive-backups/ARCHIVE.tar.gz /var/tmp/
sudo systemctl stop cryptpad
sudo mv /var/lib/jezodrive /var/lib/jezodrive.old
sudo tar -xzf /var/tmp/ARCHIVE.tar.gz -C / var/lib/jezodrive
sudo systemctl start cryptpad
```

## Troubleshooting

```bash
sudo journalctl -u cryptpad -n 100           # app log
sudo journalctl -u jezodrive-backup -n 30    # last backups
sudo systemctl status jezodrive-duckdns jezodrive-backup
sudo bash /opt/jezodrive/deploy/install.sh --reconfigure-duckdns   # new DuckDNS token
sudo bash /opt/jezodrive/deploy/install.sh --reconfigure-office    # ask again about the office editors
```
