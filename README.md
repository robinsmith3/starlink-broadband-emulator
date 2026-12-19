# OpenWrt Starlink Broadband Emulator

`starlink-emu` uses Linux `tc netem` on an OpenWrt router to make the **whole home network** feel like Starlink for hours or days. It is meant for a real trial before you cancel fibre: video calls, gaming, backups, smart-home devices, and evening congestion all share the same WAN impairments.

The emulator shapes **WAN only**. Upload is shaped on the WAN egress device. Download is shaped on the WAN ingress IFB. LAN-to-LAN and LAN-to-router traffic stay on the local path and should remain under 1 ms.

This is an independent approximation of publicly discussed Starlink behaviour. It is not affiliated with Starlink or SpaceX, and it is not a substitute for a real Starlink circuit.

## Why use it

A five-minute speed test will not tell you whether Starlink is good enough for your household. Satellite handovers, evening cell load, brief dropouts, and higher jitter show up over a workday or a weekend. Running a preset on the router lets every device experience that path without moving the fibre connection yet.

Typical uses:

- Live on `normal` for a few evenings before deciding.
- Switch to `worst` during a storm-like or busy-cell window.
- Try `mobile` if you are comparing a dish on a vehicle or a weak install.
- Use `harsh` when you want streaming and video calls to stall on a severely congested path.
- Keep fibre in place until the trial is over. `starlink-emu stop` or a reboot restores the previous WAN qdiscs.

## Requirements

- OpenWrt router with a separate WAN device and a LAN bridge
- Root SSH access
- Kernel modules and tools:
  - `kmod-netem` — netem qdisc
  - `tc-full` — `tc` with netem support
  - `coreutils-sleep` — fractional `sleep` for 150–400 ms handover glitches
  - `kmod-ifb` — IFB device for download shaping (usually already present if SQM is installed)
  - `ip-full` — only needed if the emulator must create the IFB itself

OpenWrt's BusyBox `sleep` rejects values such as `0.15`, so handover glitches need `coreutils-sleep`. OpenWrt's `tc-full` package installs `tc` but **not** the netem distribution tables. Without `/usr/lib/tc/normal.dist` and `/usr/lib/tc/pareto.dist`, commands such as `netem delay 18ms 8ms distribution normal` fail with `No distribution data for normal`.

### OpenWrt 25.12 and later (`apk`)

```sh
apk update
apk add kmod-netem tc-full coreutils-sleep kmod-ifb
```

### OpenWrt 24.10 and earlier (`opkg`)

```sh
opkg update
opkg install kmod-netem tc-full coreutils-sleep kmod-ifb
```

If `ip link add` cannot create an IFB, also install `ip-full`.

The optional LuCI tab also needs a standard LuCI install plus `rpcd`, which are already present on typical OpenWrt web-interface images.

## Install

Copy this repository to the router, then install the daemon and the distribution tables:

```sh
scp -r starlink-emu scripts dist root@your-router:/tmp/starlink-emu-src
ssh root@your-router
cd /tmp/starlink-emu-src
cp starlink-emu /usr/sbin/starlink-emu
chmod +x /usr/sbin/starlink-emu /tmp/starlink-emu-src/scripts/install-dist-tables.sh
./scripts/install-dist-tables.sh
```

`your-router` is a placeholder for the SSH name you already use to reach the router.

Confirm the tables and fractional sleep:

```sh
ls -l /usr/lib/tc/normal.dist /usr/lib/tc/pareto.dist
sleep 0.15 && echo "fractional sleep works"
tc qdisc add netem help 2>&1 | grep Usage
```

## Find `UP_DEV` and `DOWN_DEV`

Shape the WAN kernel device only. Do **not** point the emulator at `br-lan` or another LAN device.

```sh
# Kernel name of the WAN device (examples: eth1, wan, eth1.100, pppoe-wan)
uci get network.wan.device
ifstatus wan | grep l3_device

# Existing qdiscs. SQM download shaping usually appears on ifb4<wan-device>
tc qdisc show
ip link show
```

| Role | Variable | Default | How to recognise it |
| --- | --- | --- | --- |
| Upload / WAN egress | `UP_DEV` | `eth1` | Device on the default route toward the ISP |
| Download / WAN ingress IFB | `DOWN_DEV` | `ifb4eth1` | SQM IFB named `ifb4` plus the WAN device, truncated to the kernel interface-name limit |

Examples of generic mappings:

| WAN device | `UP_DEV` | `DOWN_DEV` |
| --- | --- | --- |
| `eth1` | `eth1` | `ifb4eth1` |
| `wan` | `wan` | `ifb4wan` |
| `pppoe-wan` | `pppoe-wan` | `ifb4pppoe-wan` |

If SQM is already enabled, use the same WAN and IFB names SQM uses. The emulator replaces those WAN qdiscs while it runs. By default (`SQM_RESTART=auto`), `stop` and auto-off timeout run `/etc/init.d/sqm restart` when `/etc/init.d/sqm enabled` succeeds, which brings CAKE back. Use `SQM_RESTART=1` to always restart SQM when the init script exists, or `SQM_RESTART=0` to opt out.

If SQM is not used, the emulator creates `DOWN_DEV` when it is missing, redirects WAN ingress onto that IFB, and removes what it created on `stop`.

Set the devices with flags or environment variables:

```sh
UP_DEV=wan DOWN_DEV=ifb4wan starlink-emu start normal
starlink-emu --up-dev wan --down-dev ifb4wan start normal
```

LAN traffic never enters `UP_DEV` egress or the WAN IFB, so local copies, NAS access, and pinging the router itself stay fast.

## Presets

Delay and jitter are applied **each way**. Approximate idle RTT is about twice the one-way delay, plus whatever latency already exists beyond the router.

| Preset | Scenario | Down / up | One-way delay | Distribution | Loss | Reorder | Handover glitch | Dropouts | Other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `best` | Clear sky, off-peak | 200 / 30 Mbit/s | 12 ± 3 ms | normal | 0.05% | — | every 15 s: +10 ms and 1% loss for 150 ms | — | — |
| `normal` | Typical evening | 120 / 15 Mbit/s | 18 ± 8 ms | normal | 0.2% (25% corr.) | 0.1% (50% corr.) | every 15 s: +50 ms and 5% loss for 300 ms | — | — |
| `worst` | Partial obstruction, busy cell | 60 / 8 Mbit/s | 25 ± 12 ms | normal | 0.5% (30% corr.) | 0.5% (50% corr.) | every 15 s: +80 ms and 10% loss for 300 ms | every 45 s for 1.5 s | — |
| `mobile` | Weak signal, congested cell | 25 / 5 Mbit/s | 30 ± 25 ms | pareto | 0.3% (40% corr.) | 0.3% (50% corr.) | every 25 s: +100 ms and 15% loss for 400 ms | every 90 s for 3 s | every 5 s rate wobbles to 30–100% of the preset rates |
| `harsh` | Severe congestion, video stalls | 3 / 1 Mbit/s | 80 ± 40 ms | pareto | 5% (40% corr.) | 0.5% (50% corr.) | every 20 s: +120 ms and 25% loss for 500 ms | every 30 s for 2.5 s | — |

The `mobile` preset specified a 25 s handover interval. The glitch size (+100 ms / 15% loss for 400 ms) is set slightly stronger than `worst`.

`harsh` is a stress preset below the other Starlink-like rates. About 3 Mbit/s down and 1 Mbit/s up, with high delay, jitter, and loss, is meant to make adaptive video and video calls stall.

## Quick start

```sh
# Typical evening Starlink until you stop it
starlink-emu start normal

# Same preset for one hour, then automatic restore
starlink-emu start normal 3600

# Other presets
starlink-emu start best
starlink-emu start worst
starlink-emu start mobile
starlink-emu start harsh

# Change profile without stopping the trial
starlink-emu preset best
starlink-emu preset worst

# Inspect daemon, preset, timer, and WAN qdiscs
starlink-emu status

# Restore SQM or remove netem
starlink-emu stop
```

`start` detaches with `setsid`, so the trial keeps running after SSH disconnects. State and logs live in `/tmp/starlink-emu/`. `events.log` rotates at 256 KB so a multi-day run cannot fill RAM.

If CAKE SQM restarts and replaces the emulator qdiscs, the daemon notices within a couple of seconds and reapplies the current preset.

### Safe rollback

```sh
starlink-emu stop
```

If you cannot run the script, reboot the router. Qdiscs and `/tmp` state are not persistent across reboot. After reboot, restart SQM yourself if you normally use it.

When SQM is enabled, `stop` restores CAKE automatically:

```sh
starlink-emu start normal
# later
starlink-emu stop    # runs /etc/init.d/sqm restart if SQM is enabled
```

`SQM_RESTART` controls that restore:

- `auto` (default): restart SQM on stop or timer expiry when `/etc/init.d/sqm` is executable and `/etc/init.d/sqm enabled` succeeds
- `1` or `--sqm-restart`: always run `/etc/init.d/sqm restart` if the init script is executable
- `0`: never restart SQM

The same restore runs after a LuCI **Stop** or auto-off timeout, because the web UI calls this CLI.

## Optional LuCI web interface

OpenWrt 25.12 and later can expose the same controls under **Network → Starlink Emulator**. The page is a client-side LuCI view. It talks to `rpcd` over `ubus` and calls the installed `/usr/sbin/starlink-emu` binary.

The tab shows whether the emulator is active or idle, the active preset, the remaining auto-off timer, and the current WAN `tc` / shaping status. Start accepts the same presets as the CLI (`best`, `normal`, `worst`, `mobile`, `harsh`) and an optional timeout in seconds. Leaving the timeout empty keeps the CLI default: the trial runs until **Stop** or reboot. A positive timeout uses the same auto-off path as `starlink-emu start <preset> <seconds>`.

The LuCI backend uses the same `UP_DEV` / `DOWN_DEV` defaults as the CLI (`eth1` / `ifb4eth1`). Set those devices with the CLI when the WAN mapping is different. Start and stop from the tab use the CLI default `SQM_RESTART=auto`, so enabled SQM / CAKE is restored when the trial ends.

Install `starlink-emu` first, then from this repository:

```sh
chmod +x install-luci.sh uninstall-luci.sh
./install-luci.sh
```

`install-luci.sh` copies the menu, ACL, `rpcd` backend, and JS view, restarts `rpcd`, and clears `/tmp/luci-indexcache` plus `/tmp/luci-modulecache/*` so the tab appears immediately.

Remove only the web interface with:

```sh
./uninstall-luci.sh
```

That leaves `/usr/sbin/starlink-emu` in place. Stop a running trial with the CLI or the LuCI **Stop** button.

## Testing and verification

Run these from a LAN client **and** from the router.

1. **WAN latency and loss**

   ```sh
   ping -c 20 1.1.1.1
   ```

   Expect roughly the preset RTT, visible jitter, and occasional handover spikes. `worst`, `mobile`, and `harsh` should also show brief timeouts during dropouts.

2. **LAN stays local**

   From a LAN client, ping the router's LAN address (the default gateway). That path should stay under 1 ms. Also copy a file between two LAN hosts; that transfer should not be capped at the Starlink preset rates.

3. **Bufferbloat under load**

   Open the [Waveform Bufferbloat Test](https://www.waveform.com/tools/bufferbloat) while the emulator is running. Throughput should land near the preset rates, and latency under load should reflect the added Starlink delay rather than fibre-like idle ping times.

4. **Qdiscs are on WAN only**

   ```sh
   tc qdisc show
   starlink-emu status
   ```

   You should see `netem` on `UP_DEV` and `DOWN_DEV`. `br-lan` should still show the usual LAN qdisc.

5. **Live preset switch and restore**

   ```sh
   starlink-emu preset worst
   ping -c 10 1.1.1.1
   starlink-emu stop
   ping -c 10 1.1.1.1
   ```

   After `stop`, WAN ping should return to the unshaped or SQM-shaped baseline.

## Example test results

Waveform Bufferbloat Test results from a LAN client. The first result is the non-emulated baseline with the emulator stopped. The later results were captured while the emulator was running: throughput sits near the preset caps, and latency under load reflects the added Starlink delay.

### Baseline, emulator stopped (Grade A+)

Non-emulated / stopped baseline. Unloaded 7 ms, +0 ms download active, +0 ms upload active, 801.3 Mbps down / 89.8 Mbps up.

![Waveform Bufferbloat result with the emulator stopped: Grade A+](docs/images/waveform-baseline.png)

### `best` (Grade C)

Unloaded 35 ms, +61 ms download active, +7 ms upload active, 184.3 Mbps down / 14.8 Mbps up.

![Waveform Bufferbloat result on the best preset: Grade C](docs/images/waveform-best.png)

### `normal` (Grade D)

Unloaded 51 ms, +79 ms download active, +302 ms upload active, 109.7 Mbps down / 13.7 Mbps up.

![Waveform Bufferbloat result on the normal preset: Grade D](docs/images/waveform-normal.png)

## Commands and environment

```
starlink-emu [options] start [best|normal|worst|mobile|harsh] [SECONDS]
starlink-emu [options] preset <name>
starlink-emu [options] status
starlink-emu [options] stop
```

| Name | Default | Meaning |
| --- | --- | --- |
| `UP_DEV` / `--up-dev` | `eth1` | WAN device for upload shaping |
| `DOWN_DEV` / `--down-dev` | `ifb4eth1` | IFB device for download shaping |
| `SQM_RESTART` / `--sqm-restart` | `auto` | On stop or timer expiry: `auto` restarts SQM if it is enabled, `1` always restarts SQM when the init script exists, `0` never restarts SQM |
| `TC_LIB_DIR` | `/usr/lib/tc` | Location of `normal.dist` and `pareto.dist` |

## Files

| Path | Purpose |
| --- | --- |
| `starlink-emu` | POSIX `sh` / BusyBox `ash` daemon and CLI |
| `scripts/install-dist-tables.sh` | Installs the iproute2 distribution tables into `/usr/lib/tc/` |
| `luci/` | Optional OpenWrt 25.12 LuCI menu, ACL, `rpcd` backend, and JS view |
| `install-luci.sh` | Installs the LuCI tab, restarts `rpcd`, and clears LuCI caches |
| `uninstall-luci.sh` | Removes the LuCI tab and leaves `starlink-emu` installed |
| `dist/normal.dist` | Standard netem normal delay table |
| `dist/pareto.dist` | Standard netem pareto delay table |
| `docs/images/waveform-baseline.png` | Example Waveform Bufferbloat result with the emulator stopped |
| `docs/images/waveform-best.png` | Example Waveform Bufferbloat result on the `best` preset |
| `docs/images/waveform-normal.png` | Example Waveform Bufferbloat result on the `normal` preset |

The `.dist` files are the same tables generated by iproute2 from the classic NISTnet generators. They are included because OpenWrt does not ship them with `tc-full`.

## Limitations

- This models a Starlink-like last mile on your current ISP path. It cannot reproduce satellite weather fade, CGNAT, or Starlink routing beyond the impairment numbers above.
- Rates are software caps on the WAN devices. If the underlying fibre or DSL link is already slower than the preset, the slower link wins.
- Hardware flow offload can bypass `tc` on some routers. If WAN ping does not change after `start`, disable software/hardware offloading for the trial and test again.
- The emulator needs to run on the router that actually forwards the household WAN traffic.

## License

MIT. See [LICENSE](LICENSE).
