import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));

if (process.platform !== "darwin") {
  console.log(
    `[poby-calendar] Skipping macOS EventKit helper build on ${process.platform}. iCal (.ics) URL feeds are supported on all platforms.`,
  );
  process.exit(0);
}

try {
  execFileSync("xcrun", ["--find", "swiftc"], { stdio: "ignore" });
} catch {
  console.log(
    "[poby-calendar] Swift compiler (Xcode Command Line Tools) not found. Skipping macOS EventKit helper build; iCal (.ics) URL feeds remain available.",
  );
  process.exit(0);
}

const supportDir = path.join(homedir(), "Library", "Application Support", "poby-calendar");
const appDir = path.join(supportDir, "PobyCalendarHelper.app");
const contentsDir = path.join(appDir, "Contents");
const macosDir = path.join(contentsDir, "MacOS");
const swiftSrc = path.join(dir, "PobyCalendarHelper.swift");
const binOut = path.join(macosDir, "PobyCalendarHelper");

rmSync(appDir, { recursive: true, force: true });
mkdirSync(macosDir, { recursive: true });

const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>Poby Calendar</string>
  <key>CFBundleExecutable</key>
  <string>PobyCalendarHelper</string>
  <key>CFBundleIdentifier</key>
  <string>com.poby.paseo-calendar-helper</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Poby Calendar</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSCalendarsFullAccessUsageDescription</key>
  <string>Poby Calendar reads your macOS Calendar events to display upcoming schedules in the Paseo sidebar.</string>
  <key>NSCalendarsUsageDescription</key>
  <string>Poby Calendar reads your macOS Calendar events to display upcoming schedules in the Paseo sidebar.</string>
</dict>
</plist>
`;

writeFileSync(path.join(contentsDir, "Info.plist"), infoPlist, "utf8");

execFileSync(
  "swiftc",
  ["-O", "-framework", "AppKit", "-framework", "EventKit", "-framework", "Foundation", swiftSrc, "-o", binOut],
  { stdio: "inherit" },
);

execFileSync(
  "codesign",
  ["--force", "--sign", "-", "--identifier", "com.poby.paseo-calendar-helper", appDir],
  { stdio: "inherit" },
);

console.log(`[poby-calendar] Built ${appDir}`);
