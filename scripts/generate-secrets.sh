#!/usr/bin/env sh
# Generates a .env file with strong random secrets, based on .env.example.
# Usage: ./scripts/generate-secrets.sh

set -e

cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo ".env already exists. Refusing to overwrite. Delete it first if you want to regenerate."
  exit 1
fi

cp .env.example .env

rand() { openssl rand -hex 32; }

# Portable in-place sed for both GNU and BSD/macOS sed
replace() {
  key="$1"; value="$2"
  if sed --version >/dev/null 2>&1; then
    sed -i "s|^${key}=.*|${key}=${value}|" .env
  else
    sed -i '' "s|^${key}=.*|${key}=${value}|" .env
  fi
}

replace "JWT_ACCESS_SECRET" "$(rand)"
replace "JWT_REFRESH_SECRET" "$(rand)"
replace "COOKIE_SECRET" "$(rand)"
replace "MONGO_PASSWORD" "$(rand)"

echo "Generated .env with strong random secrets."
echo "Review CORS_ORIGIN and other values before deploying."
