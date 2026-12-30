#!/usr/bin/env bash
set -euo pipefail

fixture=$(cd "$(dirname "$0")" && pwd)
cd "$fixture/../../../../.."
trace=$(mktemp -d)
trap 'rm -rf "$trace"' EXIT

FB_DDS_TRACE_DIR="$trace" pnpm --dir apps/backend run test:e2e --runInBand test/display-scope.e2e-spec.ts
cd apps/panel
flutter test --no-pub --reporter expanded --dart-define="FB_DDS_TRACE_DIR=$trace" tool/display_scope_test.dart
cat "$trace/observed.txt"
diff -u "$fixture/baseline.txt" "$trace/observed.txt"
