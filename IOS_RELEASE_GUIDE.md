# iOS App Build & App Store Release Guide (Kids Go Adventure)

This project is pre-configured as a native **Capacitor iOS App** using **Swift Package Manager (SPM)** — no CocoaPods required, 100% offline-capable (including local KataGo `b10c128` ONNX + WASM/WebGPU runtime inside the app bundle), with native iOS Haptics, StatusBar, Splash Screen, Safe Area insets, and Tap-to-Confirm anti-misclick support.

## Option A: Cloud Build via GitHub Actions (Zero Local Xcode Required!)

Every push to the `en` branch automatically runs **`.github/workflows/ios-build.yml`** on GitHub's cloud Apple Silicon Mac (`macos-latest`) with Xcode pre-installed:
- Runs all 17 unit tests + `npm run build:ios` (offline KataGo + WASM sync)
- Resolves Swift Package Manager plugins (`@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/splash-screen`)
- Compiles the real iOS Release `.app` bundle and uploads **`KidsGoAdventure-iOS-Simulator.zip`** as an artifact

### One-Click Cloud Upload to TestFlight / App Store Connect

When you are ready to publish to TestFlight & App Store without installing Xcode locally, add these **GitHub Repository Secrets** (`Settings → Secrets and variables → Actions`):

| Secret Name | Where to Get It |
|---|---|
| `APPLE_TEAM_ID` | Apple Developer Portal → Membership → Team ID (10 characters) |
| `APPLE_DIST_CERT_P12_BASE64` | Base64 of your Apple Distribution `.p12` certificate (`base64 -i dist.p12 \| pbcopy`) |
| `APPLE_DIST_CERT_PASSWORD` | Password set when exporting `dist.p12` |
| `APPLE_PROVISIONING_PROFILE_BASE64` | Base64 of App Store Distribution `.mobileprovision` for `work.danielsgarden.kidsgo` |
| `APP_STORE_CONNECT_KEY_ID` | App Store Connect → Users & Access → Integrations → App Store Connect API |
| `APP_STORE_CONNECT_ISSUER_ID` | Same App Store Connect API page (Issuer ID UUID) |
| `APP_STORE_CONNECT_PRIVATE_KEY` | Full contents of the downloaded `AuthKey_XXXXXX.p8` file |

Then open GitHub → **Actions → Build iOS App (Cloud macOS) → Run workflow** (Branch: `en`, check **`release_testflight: true`**) to archive, sign, and upload directly to TestFlight!

---

## Option B: Local Build in Xcode (Requires ~40 GB Free Disk Space)

1. **Install Xcode** from the Mac App Store (free) and launch it once to accept the license and install the iOS platform runtime.
2. Point macOS developer tools to Xcode (if not set automatically):
   ```bash
   sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
   ```
3. *(For App Store / TestFlight distribution)* An **Apple Developer Program** account (\$99/year). Testing on your own iPhone/iPad via USB works with a free Apple ID.

## Build & Run in Xcode

Whenever you edit the web app code, rebuild the offline bundle and sync into iOS:

```bash
npm run build:ios    # Builds 100% offline dist/ (with local KataGo + WASM) & syncs ios/
npm run ios:open     # Opens ios/App/App.xcodeproj in Xcode
```

Inside Xcode:
1. Click the **App** project in the left navigator → **Signing & Capabilities**.
2. Choose your **Team** (Bundle Identifier is pre-set to `work.danielsgarden.kidsgo`; change if needed).
3. Wait a few seconds for Swift Package Manager (`CapApp-SPM`) to resolve `@capacitor/haptics`, `@capacitor/status-bar`, and `@capacitor/splash-screen`.
4. Select an **iPhone / iPad Simulator** or your plugged-in device and press **⌘R (Run)**!

## Submitting to the App Store (TestFlight & Production)

1. In Xcode, select **Any iOS Device (arm64)** as the build destination.
2. Menu: **Product → Archive**.
3. In the Organizer window, click **Distribute App → App Store Connect → Upload**.
4. In **App Store Connect**:
   - **Privacy**: Select **"No, we do not collect data from this app"** (zero analytics, zero tracking, zero backend servers, 100% local storage).
   - **Export Compliance**: Already configured (`ITSAppUsesNonExemptEncryption = false` in `Info.plist`).
   - **Kids Category (Optional)**: Because this app has zero ads, zero external links, and zero third-party tracking SDKs, it meets Apple's Kids Category guidelines out of the box!
   - **Category Suggestion**: Games → Board / Education (Ages 4+).

## Key Native iOS Features Included

- **App Icon & Launch Screen**: 1024×1024 Panda Go Coach icon (`AppIcon-512@2x.png`) + warm cream `#FFF8EC` 2732×2732 Splash Screen.
- **Native Haptics**: Subtle tactile taps on stone placement, medium/heavy pulses on captures, success notification on level clears, and gentle warnings on illegal moves.
- **Tap-to-Confirm Anti-Misclick**: Auto-enables on touch screens for 13×13 and 19×19 boards (and toggleable anytime via `👆 Confirm Move`) so little fingers never misclick.
- **100% Offline Airplane-Mode Ready**: All 24 levels, sound effects, KataGo `b10c128` weights, and ONNX Runtime WASM binaries are bundled directly in `ios/App/App/public/`.
