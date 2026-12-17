#!/usr/bin/env bash
# Creates the JezoDrive server on Oracle Cloud, retrying until Always Free
# Ampere capacity is available. Run it in Oracle Cloud Shell (the >_ icon at
# the top of the Oracle console), which already has the OCI CLI and your login:
#
#   curl -fsSL https://raw.githubusercontent.com/JozkoAndroid/jezodrive/main/deploy/oci-launch-retry.sh | bash -s -- 'ssh-ed25519 AAAA... jezodrive'
#
# The argument is your PUBLIC SSH key (the .pub line). Stop it with Ctrl+C.
# Everything it creates is Always Free-eligible: VM.Standard.A1.Flex,
# 2 OCPU, 4 GB, Ubuntu 24.04, default boot volume.

main() {
    set -euo pipefail
    local name=jezodrive shape=VM.Standard.A1.Flex ocpus=2 memory=4 wait=60
    local pubkey="${1:-}"

    case "$pubkey" in
        ssh-ed25519\ *|ssh-rsa\ *|ecdsa-sha2-*) ;;
        *) echo "Give your public SSH key as the argument, in single quotes (see the top of this script)." >&2; exit 1 ;;
    esac
    local keyfile="$HOME/jezodrive-ssh.pub"
    printf '%s\n' "$pubkey" > "$keyfile"

    # Cloud Shell sets OCI_TENANCY; the root compartment has the tenancy's OCID.
    local tenancy="${OCI_TENANCY:-}"
    if [ -z "$tenancy" ]; then
        echo "OCI_TENANCY is not set. Run this in Oracle Cloud Shell." >&2
        exit 1
    fi

    json() { python3 -c "import json,sys; d=json.load(sys.stdin); $1"; }

    echo "==> Looking for an existing $name server"
    local existing
    existing=$(oci compute instance list --compartment-id "$tenancy" --all --display-name "$name" 2>/dev/null \
        | json 'print(next((i["id"] for i in d.get("data", []) if i["lifecycle-state"] not in ("TERMINATED", "TERMINATING")), ""))' || true)
    if [ -n "$existing" ]; then
        echo "A server named $name already exists: $existing"
        show_ip "$existing"
        return 0
    fi

    echo "==> Finding a public subnet"
    local subnet
    subnet=$(oci network subnet list --compartment-id "$tenancy" --all \
        | json 'print(next((s["id"] for s in d.get("data", []) if not s.get("prohibit-public-ip-on-vnic") and s["lifecycle-state"] == "AVAILABLE"), ""))')
    if [ -z "$subnet" ]; then
        echo "No public subnet found. In the console: Networking, Virtual cloud networks," >&2
        echo "Start VCN Wizard, 'Create VCN with Internet Connectivity', name jezodrive-net. Then run this again." >&2
        exit 1
    fi
    echo "    $subnet"

    echo "==> Finding the newest Ubuntu 24.04 image for $shape"
    local image
    image=$(oci compute image list --compartment-id "$tenancy" --all \
            --operating-system "Canonical Ubuntu" --operating-system-version "24.04" \
            --shape "$shape" --sort-by TIMECREATED --sort-order DESC \
        | json 'print(next((i["id"] for i in d.get("data", []) if "Minimal" not in i["display-name"]), ""))')
    if [ -z "$image" ]; then
        echo "No Ubuntu 24.04 image found for $shape." >&2
        exit 1
    fi
    echo "    $image"

    local ads
    ads=$(oci iam availability-domain list --compartment-id "$tenancy" | json 'print("\n".join(a["name"] for a in d["data"]))')
    echo "==> Availability domains: $(echo "$ads" | tr '\n' ' ')"
    echo "==> Trying every ${wait}s until one has room. Keep this tab open; Ctrl+C stops."

    local round=0 ad out id
    while true; do
        round=$((round + 1))
        while read -r ad; do
            [ -n "$ad" ] || continue
            printf '%s  round %d  %s: ' "$(date +%H:%M:%S)" "$round" "$ad"
            if out=$(oci compute instance launch \
                    --compartment-id "$tenancy" \
                    --availability-domain "$ad" \
                    --shape "$shape" \
                    --shape-config "{\"ocpus\": $ocpus, \"memoryInGBs\": $memory}" \
                    --image-id "$image" \
                    --subnet-id "$subnet" \
                    --assign-public-ip true \
                    --display-name "$name" \
                    --ssh-authorized-keys-file "$keyfile" </dev/null 2>&1); then
                id=$(printf '%s' "$out" | json 'print(d["data"]["id"])')
                echo "CREATED"
                echo "==> Server created: $id"
                show_ip "$id"
                return 0
            fi
            case "$out" in
                *"ut of host capacity"*|*"ut of capacity"*) echo "full" ;;
                *TooManyRequests*|*"429"*) echo "too many requests, slowing down"; sleep 120 ;;
                *)
                    echo "error"
                    printf '%s\n' "$out" | tail -n 15
                    echo "This is not a capacity problem. Send a screenshot of the lines above." >&2
                    exit 1
                    ;;
            esac
        done <<< "$ads"
        sleep "$wait"
    done
}

show_ip() { # show_ip instance-ocid   (waits until RUNNING, then prints the public IP)
    local id="$1" state ip
    echo "==> Waiting for the server to start"
    for _ in $(seq 1 60); do
        state=$(oci compute instance get --instance-id "$id" --query 'data."lifecycle-state"' --raw-output)
        [ "$state" = RUNNING ] && break
        sleep 10
    done
    ip=$(oci compute instance list-vnics --instance-id "$id" --query 'data[0]."public-ip"' --raw-output 2>/dev/null || true)
    echo
    echo "    State:     $state"
    echo "    Public IP: ${ip:-none yet (add an ephemeral public IP on the VNIC)}"
    echo
}

main "$@"
