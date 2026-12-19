#!/bin/sh
# Install the standard iproute2 netem delay-distribution tables.
# OpenWrt's tc-full package ships tc without /usr/lib/tc/*.dist, and
# `tc qdisc ... netem delay ... distribution normal|pareto` fails without them.

PATH="/usr/sbin:/usr/bin:/sbin:/bin:${PATH:-}"
export PATH

DEST="${TC_LIB_DIR:-/usr/lib/tc}"

die() {
	printf 'install-dist-tables: %s\n' "$*" >&2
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

find_src() {
	_dir=$(script_dir)
	for _cand in "$_dir/../dist" "$_dir/dist" "./dist" "$_dir"; do
		if [ -f "$_cand/normal.dist" ] && [ -f "$_cand/pareto.dist" ]; then
			printf '%s\n' "$_cand"
			return 0
		fi
	done
	return 1
}

if [ "$(id -u)" -ne 0 ]; then
	die "must run as root to write $DEST"
fi

SRC=$(find_src) || die "could not find dist/normal.dist and dist/pareto.dist"

mkdir -p "$DEST" || die "cannot create $DEST"
cp "$SRC/normal.dist" "$DEST/normal.dist" || die "failed to install normal.dist"
cp "$SRC/pareto.dist" "$DEST/pareto.dist" || die "failed to install pareto.dist"
chmod 644 "$DEST/normal.dist" "$DEST/pareto.dist"

# Sanity-check the table headers so a truncated copy is caught immediately.
head -n 1 "$DEST/normal.dist" | grep -q "normal distribution" \
	|| die "$DEST/normal.dist does not look like a netem distribution table"
head -n 1 "$DEST/pareto.dist" | grep -q "pareto distribution" \
	|| die "$DEST/pareto.dist does not look like a netem distribution table"

printf 'Installed netem distribution tables into %s\n' "$DEST"
printf '  %s/normal.dist\n' "$DEST"
printf '  %s/pareto.dist\n' "$DEST"
