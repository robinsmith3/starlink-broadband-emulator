#!/bin/sh
# Install the optional LuCI tab for starlink-emu on OpenWrt 25.12+.
# Copies menu, ACL, rpcd backend, and JS view, then restarts rpcd and
# clears LuCI caches so Network -> Starlink Emulator appears immediately.

PATH="/usr/sbin:/usr/bin:/sbin:/bin:${PATH:-}"
export PATH

die() {
	printf 'install-luci: %s\n' "$*" >&2
	exit 1
}

script_dir() {
	_self=$0
	case "$_self" in
		/*) dirname "$_self" ;;
		*)
			_dir=$(dirname "$_self")
			CDPATH='' cd "$_dir" 2>/dev/null && pwd
			;;
	esac
}

install_file() {
	_src=$1
	_dst=$2
	_mode=$3
	_dir=$(dirname "$_dst")

	[ -f "$_src" ] || die "missing $_src"
	mkdir -p "$_dir" || die "cannot create $_dir"
	cp "$_src" "$_dst" || die "failed to install $_dst"
	chmod "$_mode" "$_dst" || die "failed to chmod $_dst"
}

if [ "$(id -u)" -ne 0 ]; then
	die "must run as root on the router"
fi

ROOT=$(script_dir) || die "cannot resolve script directory"
SRC="$ROOT/luci"

[ -d "$SRC" ] || die "missing $SRC (run this script from the repository checkout)"
[ -x /usr/sbin/starlink-emu ] || printf 'install-luci: warning: /usr/sbin/starlink-emu is not installed yet; the LuCI tab stays hidden until it is present\n' >&2

install_file "$SRC/usr/share/luci/menu.d/luci-app-starlink-emu.json" \
	/usr/share/luci/menu.d/luci-app-starlink-emu.json 644
install_file "$SRC/usr/share/rpcd/acl.d/luci-app-starlink-emu.json" \
	/usr/share/rpcd/acl.d/luci-app-starlink-emu.json 644
install_file "$SRC/usr/libexec/rpcd/starlink-emu" \
	/usr/libexec/rpcd/starlink-emu 755
install_file "$SRC/www/luci-static/resources/view/starlink-emu.js" \
	/www/luci-static/resources/view/starlink-emu.js 644

if [ -x /etc/init.d/rpcd ]; then
	/etc/init.d/rpcd restart || die "failed to restart rpcd"
else
	die "rpcd init script not found; install rpcd and LuCI first"
fi

rm -f /tmp/luci-indexcache
rm -rf /tmp/luci-modulecache/*

printf 'Installed LuCI Starlink Emulator tab.\n'
printf 'Open Network -> Starlink Emulator in LuCI.\n'
