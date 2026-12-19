#!/usr/bin/env bash
# Converts Apple Distribution .cer + local private key into .p12,
# uploads all 7 Apple signing & App Store Connect secrets to GitHub Actions,
# and triggers the Cloud macOS Signed IPA + TestFlight upload workflow!

set -euo pipefail

SIGN_DIR="$(cd "$(dirname "$0")/.." && pwd)/.apple-signing"
REPO="chengxue250/go-play"

if [ $# -lt 3 ]; then
  echo "Usage: bash scripts/upload-apple-secrets.sh <APPLE_TEAM_ID> <ASC_KEY_ID> <ASC_ISSUER_ID>"
  echo ""
  echo "Make sure these 3 files from Apple Developer / App Store Connect are placed in .apple-signing/:"
  echo "  1. distribution.cer         (Apple Distribution certificate downloaded using ios-dist.csr)"
  echo "  2. *.mobileprovision        (App Store Distribution provisioning profile for work.danielsgarden.kidsgo)"
  echo "  3. AuthKey_*.p8             (App Store Connect API private key)"
  exit 1
fi

TEAM_ID="$1"
ASC_KEY_ID="$2"
ASC_ISSUER_ID="$3"

KEY_FILE="$SIGN_DIR/ios-dist.key"
CER_FILE=$(ls "$SIGN_DIR"/*.cer 2>/dev/null | head -n 1 || true)
PROFILE_FILE=$(ls "$SIGN_DIR"/*.mobileprovision 2>/dev/null | head -n 1 || true)
P8_FILE=$(ls "$SIGN_DIR"/*.p8 2>/dev/null | head -n 1 || true)

for f_desc in "Private key:$KEY_FILE" "Distribution .cer:$CER_FILE" "Provisioning profile:$PROFILE_FILE" "ASC .p8 key:$P8_FILE"; do
  label="${f_desc%%:*}"
  fpath="${f_desc#*:}"
  if [ -z "$fpath" ] || [ ! -f "$fpath" ]; then
    echo "ERROR: Missing $label in $SIGN_DIR"
    exit 1
  fi
done

echo "1/4 Converting .cer + .key into PKCS#12 (.p12)..."
P12_PASS=$(openssl rand -hex 16)
openssl x509 -in "$CER_FILE" -inform DER -out "$SIGN_DIR/dist.pem" -outform PEM
# Note: macOS OpenSSL / LibreSSL compatibility flag
if openssl pkcs12 -help 2>&1 | grep -q -- "-legacy"; then
  openssl pkcs12 -export -legacy -inkey "$KEY_FILE" -in "$SIGN_DIR/dist.pem" -out "$SIGN_DIR/dist.p12" -passout "pass:$P12_PASS"
else
  openssl pkcs12 -export -inkey "$KEY_FILE" -in "$SIGN_DIR/dist.pem" -out "$SIGN_DIR/dist.p12" -passout "pass:$P12_PASS"
fi

echo "2/4 Encoding .p12 and .mobileprovision as base64..."
P12_B64=$(base64 < "$SIGN_DIR/dist.p12" | tr -d '\n')
PROFILE_B64=$(base64 < "$PROFILE_FILE" | tr -d '\n')

echo "3/4 Uploading all 7 GitHub Actions secrets to $REPO..."
gh secret set APPLE_TEAM_ID --repo "$REPO" --body "$TEAM_ID"
gh secret set APPLE_DIST_CERT_P12_BASE64 --repo "$REPO" --body "$P12_B64"
gh secret set APPLE_DIST_CERT_PASSWORD --repo "$REPO" --body "$P12_PASS"
gh secret set APPLE_PROVISIONING_PROFILE_BASE64 --repo "$REPO" --body "$PROFILE_B64"
gh secret set APP_STORE_CONNECT_KEY_ID --repo "$REPO" --body "$ASC_KEY_ID"
gh secret set APP_STORE_CONNECT_ISSUER_ID --repo "$REPO" --body "$ASC_ISSUER_ID"
gh secret set APP_STORE_CONNECT_PRIVATE_KEY --repo "$REPO" < "$P8_FILE"

echo "4/4 Triggering Cloud macOS Signed IPA & TestFlight Upload..."
gh workflow run ios-build.yml --repo "$REPO" --ref en -f release_testflight=true

echo ""
echo "✅ Done! Monitor the TestFlight upload at:"
echo "   https://github.com/$REPO/actions/workflows/ios-build.yml"
