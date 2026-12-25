#!/bin/sh
# Paneli Mac uygulaması olarak kurar: ~/Applications/YouTube Paneli.app
# Xcode komut satırı araçları gerekir (xcode-select --install). Panel klasörü taşınırsa yeniden çalıştır.
set -e
cd "$(dirname "$0")"
PANEL="$(cd .. && pwd)"
HEDEF="$HOME/Applications/YouTube Paneli.app"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
APP="$T/YouTube Paneli.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$T/s.iconset" "$HOME/Applications"
xcrun swiftc -O -swift-version 5 Panel.swift -o "$APP/Contents/MacOS/panel"
xcrun swiftc -swift-version 5 simge.swift -o "$T/simge" && "$T/simge" "$T/1024.png"
for b in 16 32 128 256 512; do
  sips -z $b $b "$T/1024.png" --out "$T/s.iconset/icon_${b}x${b}.png" >/dev/null
  sips -z $((b*2)) $((b*2)) "$T/1024.png" --out "$T/s.iconset/icon_${b}x${b}@2x.png" >/dev/null
done
iconutil -c icns "$T/s.iconset" -o "$APP/Contents/Resources/simge.icns"
P="$APP/Contents/Info.plist"
plutil -create xml1 "$P"
ekle() { plutil -insert "$1" -string "$2" "$P"; }
ekle CFBundleName "YouTube Paneli"
ekle CFBundleDisplayName "YouTube Paneli"
ekle CFBundleIdentifier "local.youtube-paneli"
ekle CFBundleExecutable panel
ekle CFBundleIconFile simge
ekle CFBundlePackageType APPL
ekle CFBundleShortVersionString 1.0
ekle LSMinimumSystemVersion 12.0
ekle NSDesktopFolderUsageDescription "Panel, video projelerini ve notları bu klasörden okur."
ekle NSDocumentsFolderUsageDescription "Panel, video projelerini ve notları bu klasörden okur."
ekle PanelKlasoru "$PANEL"
plutil -insert NSHighResolutionCapable -bool true "$P"
plutil -insert NSAppTransportSecurity -json '{"NSAllowsLocalNetworking":true}' "$P"
codesign --force -s - "$APP"
rm -rf "$HEDEF"
mv "$APP" "$HEDEF"
echo "Kuruldu: $HEDEF"
