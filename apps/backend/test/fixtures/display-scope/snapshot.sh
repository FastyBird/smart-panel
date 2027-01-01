#!/usr/bin/env bash
set -euo pipefail

fixture=$(cd "$(dirname "$0")" && pwd)
cd "$fixture/../../../../.."
trace=$(mktemp -d)
trap 'rm -rf "$trace"' EXIT

FB_DDS_SNAPSHOT_FIXTURE_DIR="$trace" pnpm --dir apps/backend run test:e2e --runInBand test/display-snapshot.e2e-spec.ts
cd apps/panel
flutter test --no-pub --reporter expanded --dart-define="FB_DDS_SNAPSHOT_FIXTURE_DIR=$trace" tool/display_snapshot_test.dart
