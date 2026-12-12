#!/bin/sh
set -eu

case "$(uname -m)" in
  x86_64) arch=x64; sha=d28a96af6c38596f6d9d97c0ee531c13d238d757742387d1928de822d959e997 ;;
  aarch64) arch=arm64; sha=406fe3fbde1c054adff8b297c16fdb5af6659db327c1ac8acd46b56ef1af9a92 ;;
  *) echo "Unsupported build architecture: $(uname -m)" >&2; exit 1 ;;
esac

# Match the runtime in nixpacks.toml. Hashes come from the release SHASUMS256.txt.
version=v26.13.0
archive=node-$version-linux-$arch.tar.xz
curl -fsSL --retry 3 "https://nodejs.org/dist/$version/$archive" -o "$archive"
echo "$sha  $archive" | sha256sum -c -
mkdir -p /opt/node
tar -xJf "$archive" -C /opt/node --no-same-owner --strip-components=1
rm "$archive"
