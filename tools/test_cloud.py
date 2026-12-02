#!/usr/bin/env python3
"""Standalone connectivity + control test for the Dream Maker cloud.

Run this on your Home Assistant host, or on any machine with Python 3.11+, to confirm
the certificates, login, state read AND control writes work independently of Home
Assistant:

    pip install aiohttp
    python test_cloud.py --region de --account you@example.com --password 'secret'

Read-only by default: it performs login -> device/list -> device/deviceinfo for each
fan and prints the raw state the cloud returns.

Add --probe to also test control writes (display light and oscillation). This WILL
briefly change the device: it reads the current state, then sends light off/on and
toggles oscillation, printing the server's response code for each write, and puts
both back as they were.

This imports the integration's own api.py directly (not the package), so it does not
need `homeassistant` installed and uses the exact same wire code as the integration.
"""

from __future__ import annotations

import argparse
import asyncio
import importlib.util
import json
from pathlib import Path

import aiohttp

# Load custom_components/dreammaker/api.py directly, bypassing the package __init__
# (which imports homeassistant and would fail off a HA host).
_API_PATH = Path(__file__).resolve().parents[1] / "custom_components" / "dreammaker" / "api.py"
_spec = importlib.util.spec_from_file_location("dreammaker_api", _API_PATH)
assert _spec and _spec.loader
_api = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_api)

DreamMakerClient = _api.DreamMakerClient
DreamMakerError = _api.DreamMakerError
build_ssl_context = _api.build_ssl_context


def _as_int(value) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


async def _send(client: DreamMakerClient, dev: dict, props: dict) -> None:
    """Send one single-key control and report the outcome."""
    try:
        await client.control(
            dev["product_id"],
            dev["device_id"],
            int(dev.get("resource_id", 0)),
            dev.get("comm_version", ""),
            props,
        )
        print(f"      -> {json.dumps(props)}  ACCEPTED (code 0)")
    except DreamMakerError as err:
        print(f"      -> {json.dumps(props)}  REJECTED: {err}")


async def _probe(client: DreamMakerClient, dev: dict) -> None:
    """Actively test the display light and oscillation writes on one fan."""
    print("    -- probe: reading current full state --")
    try:
        info = await client.device_info(dev["product_id"], dev["device_id"])
    except DreamMakerError as err:
        print(f"    deviceinfo failed, cannot probe safely: {err}")
        return
    print(f"    deviceinfo : {json.dumps(info)}")

    # Try to locate the status map the same way the coordinator does.
    status: dict = {}
    if isinstance(info, dict):
        for key in ("fan_status", "device_data", "status"):
            inner = info.get(key)
            if isinstance(inner, dict):
                status = inner
                break
    light = _as_int(status.get("light"))
    roll = _as_int(status.get("roll_enable"))
    print(f"    reported: light={light!r}  roll_enable={roll!r}")

    print("    -- probe: display light --")
    await _send(client, dev, {"light": 0})
    await asyncio.sleep(1.5)
    await _send(client, dev, {"light": 1})
    await asyncio.sleep(1.5)
    # Restore if we knew the original.
    if light is not None:
        await _send(client, dev, {"light": light})

    print("    -- probe: oscillation (roll_enable) --")
    target = 0 if roll else 1
    await _send(client, dev, {"roll_enable": target})
    await asyncio.sleep(2.0)
    if roll is not None:
        await _send(client, dev, {"roll_enable": roll})
    print("    (watch the fan: did the light and the head-sweep actually change?)")


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--region", default="de", choices=["de", "cn"])
    parser.add_argument("--account", required=True)
    parser.add_argument("--password", required=True)
    parser.add_argument("--installer", action="store_true")
    parser.add_argument(
        "--probe",
        action="store_true",
        help="actively test light + oscillation writes (briefly changes the device)",
    )
    args = parser.parse_args()

    ssl_ctx = build_ssl_context()
    async with aiohttp.ClientSession() as session:
        client = DreamMakerClient(session, ssl_ctx, args.region)
        try:
            await client.login(args.account, _api.password_hash(args.password), args.installer)
        except DreamMakerError as err:
            print(f"LOGIN FAILED: {err}")
            return 1
        print(f"Login OK (app_key={client.app_key[:6]}...)")

        devices = await client.device_list(args.installer)
        print(f"\n{len(devices)} device(s) on the account:")
        for dev in devices:
            print(
                f"  - {dev.get('device_name')!r} "
                f"[{dev.get('device_type')}/{dev.get('device_protocol')}] "
                f"online={dev.get('is_online')} "
                f"product={dev.get('product_id')} resource={dev.get('resource_id')} "
                f"comm={dev.get('comm_version')!r}"
            )
            print(f"    device_data: {json.dumps(dev.get('device_data'))}")
            if dev.get("device_type") != "fan":
                continue
            try:
                info = await client.device_info(dev["product_id"], dev["device_id"])
                print(f"    deviceinfo : {json.dumps(info)}")
            except DreamMakerError as err:
                print(f"    deviceinfo : (failed: {err})")
            if args.probe:
                await _probe(client, dev)
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
