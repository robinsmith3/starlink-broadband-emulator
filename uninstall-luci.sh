#!/bin/sh
# Remove the optional LuCI tab for starlink-emu.
# Does not uninstall /usr/sbin/starlink-emu or stop a running trial.

PATH="/usr/sbin:/usr/bin:/sbin:/bin:${PATH:-}"
export PATH

die() {
	printf 'uninstall-luci: %s\n' "$*" >&2
	exit 1
}

if [ "$(id -u)" -ne 0 ]; then
	die "must run as root on the router"
fi

rm -f /usr/share/luci/menu.d/luci-app-starlink-emu.json
rm -f /usr/share/rpcd/acl.d/luci-app-starlink-emu.json
rm -f /usr/libexec/rpcd/starlink-emu
rm -f /www/luci-static/resources/view/starlink-emu.js

if [ -x /etc/init.d/rpcd ]; then
	/etc/init.d/rpcd restart || die "failed to restart rpcd"
else
	printf 'uninstall-luci: warning: rpcd init script not found; restart rpcd manually\n' >&2
fi

rm -f /tmp/luci-indexcache
rm -rf /tmp/luci-modulecache/*

printf 'Removed LuCI Starlink Emulator tab.\n'
printf 'starlink-emu itself was left installed.\n'
