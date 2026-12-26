#!/bin/sh
# Builds the Auf app for the Dock: mac/build.sh [target folder] [address] [bundle id]
set -eu
here=$(cd "$(dirname "$0")" && pwd)
project=$(dirname "$here")
target=${1:-"$HOME/Applications"}
address=${2:-http://localhost:5210/}
id=${3:-local.auf.dock}
app="$target/Auf.app"
node="$HOME/.local/share/mise/installs/node/22/bin/node"
[ -x "$node" ] || node=$(command -v node) || {
  echo "Node.js is missing. Install it from https://nodejs.org, then run this again." >&2
  exit 1
}
draft=$(mktemp -d)
trap 'rm -rf "$draft"' EXIT

mkdir -p "$draft/Auf.app/Contents/MacOS" "$draft/Auf.app/Contents/Resources" "$target"
swiftc -O -parse-as-library -swift-version 5 -target arm64-apple-macos14 -o "$draft/Auf.app/Contents/MacOS/Auf" "$here/Auf.swift" "$here/ChromePages.swift"
cp "$here/Auf.icns" "$draft/Auf.app/Contents/Resources/Auf.icns"
cat > "$draft/Auf.app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Auf</string>
  <key>CFBundleDisplayName</key><string>Auf</string>
  <key>CFBundleIdentifier</key><string></string>
  <key>CFBundleExecutable</key><string>Auf</string>
  <key>CFBundleIconFile</key><string>Auf</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>$(date +%Y%m%d%H%M%S)</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>Auf brings its open page in Chrome to the front instead of opening another one, and closes it when you quit.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST
# plutil takes care of special characters.
set_value() { plutil -replace "$1" -string "$2" "$draft/Auf.app/Contents/Info.plist"; }
set_value CFBundleIdentifier "$id"
set_value AufFolder "$project"
set_value AufNode "$node"
set_value AufAddress "$address"
codesign --force --sign - "$draft/Auf.app"
rm -rf "$app"
mv "$draft/Auf.app" "$app"
echo "$app"
