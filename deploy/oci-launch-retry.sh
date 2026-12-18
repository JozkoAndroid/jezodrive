#!/usr/bin/env bash
# Creates the JezoDrive server on Oracle Cloud, retrying until Always Free
# Ampere capacity is available. Run it in Oracle Cloud Shell (the >_ icon at
# the top of the Oracle console), which already has the OCI CLI and your login:
#
#   curl -fsSL https://raw.githubusercontent.com/JozkoAndroid/jezodrive/main/deploy/oci-launch-retry.sh | bash -s -- 'ssh-ed25519 AAAA... jezodrive'
#
# The argument is your PUBLIC SSH key (the .pub line). Stop it with Ctrl+C.
# Safe to run again: it reuses what already exists.
#
# GitHub Actions runs it as: oci-launch-retry.sh --minutes 8 'ssh-ed25519 ...'
# which gives up after about 8 minutes. With --micro it creates the small
# server instead (VM.Standard.E2.1.Micro, see below). Exit codes: 0 the server exists (last
# line JEZODRIVE_IP=...), 3 no room yet, 1 an error a person has to look at.
#
# What it makes (all Always Free / free of charge):
#   - network jezodrive-net with an internet gateway and a public subnet,
#     firewall open for SSH (22), HTTP (80) and HTTPS (443)
#   - server jezodrive: VM.Standard.A1.Flex, 1 OCPU, 4 GB, Ubuntu 24.04,
#     default boot volume, public IP
#   - or, with --micro, server jezodrive-micro: VM.Standard.E2.1.Micro (AMD,
#     1/8 OCPU, 1 GB), Ubuntu 24.04 x86. Oracle offers this shape in one
#     availability domain only; the script finds it.

NAME=jezodrive
VCN_NAME=jezodrive-net
SUBNET_NAME=jezodrive-public
SHAPE=VM.Standard.A1.Flex
OCPUS=1      # 1 fits on more hosts than 2; resize later when Oracle has room
MEMORY_GB=4
WAIT_SECONDS=120      # between rounds; Oracle rate-limits faster loops

# Runs the OCI CLI and always prints JSON: the CLI prints nothing at all when
# a list is empty. On failure the CLI's own error is shown and the script stops.
ocij() {
    local out
    if ! out=$(oci "$@" </dev/null); then
        echo "Oracle refused: oci $1 $2 $3 (error above). Send a screenshot." >&2
        return 1
    fi
    [ -n "$out" ] || out='{"data": []}'
    printf '%s' "$out"
}
# json 'python expression using d'  (reads JSON on stdin; empty input = failure
# already reported by ocij)
json() { python3 -c "import json,sys
t=sys.stdin.read()
if not t.strip(): sys.exit(1)
d=json.loads(t); $1"; }

ensure_network() {
    local vcn igw rt sl subnet

    # 1. An existing public subnet anywhere in the account: use it.
    subnet=$(ocij network subnet list --compartment-id "$TENANCY" --all \
        | json 'print(next((s["id"] for s in d["data"] if not s.get("prohibit-public-ip-on-vnic") and s["lifecycle-state"] == "AVAILABLE"), ""))')
    if [ -n "$subnet" ]; then
        echo "    using the existing public subnet"
        open_ports "$subnet"
        SUBNET=$subnet
        return
    fi

    # 2. Otherwise build the network.
    vcn=$(ocij network vcn list --compartment-id "$TENANCY" --all --display-name "$VCN_NAME" \
        | json 'print(next((v["id"] for v in d["data"] if v["lifecycle-state"] == "AVAILABLE"), ""))')
    if [ -z "$vcn" ]; then
        echo "    creating network $VCN_NAME"
        vcn=$(ocij network vcn create --compartment-id "$TENANCY" --display-name "$VCN_NAME" \
                --cidr-blocks '["10.0.0.0/16"]' --dns-label jezodrive --wait-for-state AVAILABLE \
            | json 'print(d["data"]["id"])')
    fi

    igw=$(ocij network internet-gateway list --compartment-id "$TENANCY" --vcn-id "$vcn" --all \
        | json 'print(next((g["id"] for g in d["data"] if g["lifecycle-state"] == "AVAILABLE"), ""))')
    if [ -z "$igw" ]; then
        echo "    creating the internet gateway"
        igw=$(ocij network internet-gateway create --compartment-id "$TENANCY" --vcn-id "$vcn" \
                --is-enabled true --display-name "$VCN_NAME-gateway" --wait-for-state AVAILABLE \
            | json 'print(d["data"]["id"])')
    fi

    rt=$(ocij network vcn get --vcn-id "$vcn" | json 'print(d["data"]["default-route-table-id"])')
    echo "    routing internet traffic through the gateway"
    oci network route-table update --rt-id "$rt" --force \
        --route-rules "[{\"destination\": \"0.0.0.0/0\", \"destinationType\": \"CIDR_BLOCK\", \"networkEntityId\": \"$igw\"}]" \
        </dev/null >/dev/null

    sl=$(ocij network vcn get --vcn-id "$vcn" | json 'print(d["data"]["default-security-list-id"])')
    echo "    creating subnet $SUBNET_NAME"
    subnet=$(ocij network subnet create --compartment-id "$TENANCY" --vcn-id "$vcn" \
            --display-name "$SUBNET_NAME" --cidr-block 10.0.0.0/24 --dns-label public \
            --prohibit-public-ip-on-vnic false --route-table-id "$rt" \
            --security-list-ids "[\"$sl\"]" --wait-for-state AVAILABLE \
        | json 'print(d["data"]["id"])')
    open_ports "$subnet"
    SUBNET=$subnet
}

# Makes sure the subnet's first security list lets in TCP 22, 80 and 443.
open_ports() {
    local subnet="$1" sl rules
    sl=$(ocij network subnet get --subnet-id "$subnet" | json 'print(d["data"]["security-list-ids"][0])')
    rules=$(ocij network security-list get --security-list-id "$sl" | python3 -c '
import json, sys
d = json.load(sys.stdin)["data"]

def camel(o):
    """The CLI prints kebab-case keys but wants camelCase keys back."""
    if isinstance(o, dict):
        out = {}
        for k, v in o.items():
            if v is None:
                continue
            parts = k.split("-")
            out[parts[0] + "".join(p.title() for p in parts[1:])] = camel(v)
        return out
    if isinstance(o, list):
        return [camel(x) for x in o]
    return o

rules = camel(d.get("ingress-security-rules") or [])
def is_open(port):
    for r in rules:
        rng = ((r.get("tcpOptions") or {}).get("destinationPortRange")) or None
        if r.get("protocol") in ("6", "all") and r.get("source") == "0.0.0.0/0":
            if rng is None or rng["min"] <= port <= rng["max"]:
                return True
    return False
added = False
for port in (22, 80, 443):
    if not is_open(port):
        rules.append({"source": "0.0.0.0/0", "protocol": "6", "isStateless": False,
                      "tcpOptions": {"destinationPortRange": {"min": port, "max": port}}})
        added = True
print(json.dumps(rules) if added else "")
')
    if [ -n "$rules" ]; then
        echo "    opening ports 22, 80 and 443 in the network firewall"
        oci network security-list update --security-list-id "$sl" --force \
            --ingress-security-rules "$rules" </dev/null >/dev/null
    else
        echo "    ports 22, 80 and 443 are already open"
    fi
}

show_ip() { # show_ip instance-ocid   (waits until RUNNING, then prints the public IP)
    local id="$1" state="" ip=""
    echo "==> Waiting for the server to start"
    for _ in $(seq 1 60); do
        state=$(oci compute instance get --instance-id "$id" --query 'data."lifecycle-state"' --raw-output </dev/null)
        [ "$state" = RUNNING ] && break
        sleep 10
    done
    ip=$(oci compute instance list-vnics --instance-id "$id" --query 'data[0]."public-ip"' --raw-output </dev/null 2>/dev/null || true)
    echo
    echo "    State:     $state"
    echo "    Public IP: ${ip:-none yet (add an ephemeral public IP on the VNIC)}"
    echo
    echo "JEZODRIVE_IP=${ip:-}"
}

main() {
    set -euo pipefail
    local minutes=0 micro=0
    while [ $# -gt 0 ]; do
        case "$1" in
            --minutes)
                minutes="${2:-}"
                case "$minutes" in ''|*[!0-9]*) echo "--minutes needs a whole number" >&2; exit 1 ;; esac
                shift 2 ;;
            --micro) micro=1; shift ;;
            *) break ;;
        esac
    done
    local shape_args=(--shape-config "{\"ocpus\": $OCPUS, \"memoryInGBs\": $MEMORY_GB}")
    if [ "$micro" = 1 ]; then
        NAME=jezodrive-micro
        SHAPE=VM.Standard.E2.1.Micro
        shape_args=()
    fi
    local pubkey="${1:-}"
    case "$pubkey" in
        ssh-ed25519\ *|ssh-rsa\ *|ecdsa-sha2-*) ;;
        *) echo "Give your public SSH key as the argument, in single quotes (see the top of this script)." >&2; exit 1 ;;
    esac
    local keyfile="$HOME/jezodrive-ssh.pub"
    printf '%s\n' "$pubkey" > "$keyfile"

    # Cloud Shell sets OCI_TENANCY; the root compartment has the tenancy's OCID.
    TENANCY="${OCI_TENANCY:-}"
    if [ -z "$TENANCY" ]; then
        echo "OCI_TENANCY is not set. Run this in Oracle Cloud Shell." >&2
        exit 1
    fi

    echo "==> Looking for an existing $NAME server"
    local existing
    existing=$(ocij compute instance list --compartment-id "$TENANCY" --all --display-name "$NAME" \
        | json 'print(next((i["id"] for i in d["data"] if i["lifecycle-state"] not in ("TERMINATED", "TERMINATING")), ""))')
    if [ -n "$existing" ]; then
        echo "A server named $NAME already exists."
        show_ip "$existing"
        return 0
    fi

    echo "==> Network"
    ensure_network

    echo "==> Finding the newest Ubuntu 24.04 image for $SHAPE"
    local image
    image=$(ocij compute image list --compartment-id "$TENANCY" --all \
            --operating-system "Canonical Ubuntu" --operating-system-version "24.04" \
            --shape "$SHAPE" --sort-by TIMECREATED --sort-order DESC \
        | json 'print(next((i["id"] for i in d["data"] if "Minimal" not in i["display-name"]), ""))')
    if [ -z "$image" ]; then
        echo "No Ubuntu 24.04 image found for $SHAPE." >&2
        exit 1
    fi
    echo "    found"

    local ads
    ads=$(ocij iam availability-domain list --compartment-id "$TENANCY" | json 'print("\n".join(a["name"] for a in d["data"]))')
    if [ "$micro" = 1 ]; then
        # Only the availability domain(s) that offer the micro shape
        local ad_ok="" a
        while read -r a; do
            [ -n "$a" ] || continue
            if ocij compute shape list --compartment-id "$TENANCY" --availability-domain "$a" --all \
                    | json 'sys.exit(0 if any(s["shape"] == "'"$SHAPE"'" for s in d["data"]) else 1)'; then
                ad_ok="$ad_ok$a"$'\n'
            fi
        done <<< "$ads"
        if [ -z "$ad_ok" ]; then
            echo "No availability domain offers $SHAPE in this region." >&2
            exit 1
        fi
        ads="$ad_ok"
    fi
    echo "==> Availability domains: $(echo "$ads" | tr '\n' ' ')"
    if [ "$minutes" = 0 ]; then
        echo "==> Trying every ${WAIT_SECONDS}s until one has room. Keep this tab open; Ctrl+C stops."
        echo "    'full' and 'Oracle says slow down' are normal. Only an 'error' needs you."
    else
        echo "==> Trying for about $minutes minutes"
    fi
    local stop_at=$((SECONDS + minutes * 60))

    local round=0 ad out id backoff=300 limited
    while true; do
        round=$((round + 1))
        limited=0
        while read -r ad; do
            [ -n "$ad" ] || continue
            printf '%s  round %d  %s: ' "$(date +%H:%M:%S)" "$round" "${ad##*:}"
            if out=$(oci compute instance launch --no-retry \
                    --compartment-id "$TENANCY" \
                    --availability-domain "$ad" \
                    --shape "$SHAPE" \
                    "${shape_args[@]}" \
                    --image-id "$image" \
                    --subnet-id "$SUBNET" \
                    --assign-public-ip true \
                    --display-name "$NAME" \
                    --ssh-authorized-keys-file "$keyfile" </dev/null 2>&1); then
                id=$(printf '%s' "$out" | json 'print(d["data"]["id"])')
                echo "CREATED"
                show_ip "$id"
                return 0
            fi
            case "$out" in
                *"ut of host capacity"*|*"ut of capacity"*) echo "full" ;;
                *TooManyRequests*|*"Too many requests"*) echo "Oracle says slow down"; limited=1; break ;;
                *ServiceUnavailable*|*InternalServerError*|*"timed out"*|*"Connection reset"*|*"Max retries exceeded"*)
                    echo "temporary Oracle problem" ;;
                *)
                    echo "error"
                    printf '%s\n' "$out" | tail -n 15
                    echo "This is not a capacity problem. Send a screenshot of the lines above." >&2
                    exit 1
                    ;;
            esac
        done <<< "$ads"
        if [ "$minutes" != 0 ]; then
            # The next run starts right after this one, so slow down here:
            # leaving at once on "slow down" only makes the next run hit it too.
            local pause=$WAIT_SECONDS
            [ "$limited" = 1 ] && pause=180
            if [ $((SECONDS + pause)) -ge "$stop_at" ]; then
                echo "No room yet; the next run tries again."
                exit 3
            fi
            [ "$limited" = 1 ] && echo "    pausing $((pause / 60)) minutes"
            sleep "$pause"
            continue
        fi
        if [ "$limited" = 1 ]; then
            echo "    pausing $((backoff / 60)) minutes"
            sleep "$backoff"
            backoff=$((backoff * 2 > 1800 ? 1800 : backoff * 2))
        else
            backoff=300
            sleep "$WAIT_SECONDS"
        fi
    done
}

main "$@"
