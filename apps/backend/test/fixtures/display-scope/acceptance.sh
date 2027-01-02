#!/usr/bin/env bash
set -euo pipefail

fixture=$(cd "$(dirname "$0")" && pwd)
cd "$fixture/../../../../.."
trace=$(mktemp -d)
trap 'rm -rf "$trace"' EXIT

# Keep the historical synthetic comparison independent of the Fastify captures.
bash "$fixture/run.sh"
pnpm --dir apps/backend exec jest --runInBand --testTimeout=60000 --runTestsByPath \
  src/modules/displays/services/display-space-scope.integration.spec.ts \
  src/modules/dashboard/services/display-content-scope.integration.spec.ts \
  src/modules/devices/services/display-devices.integration.spec.ts \
  src/modules/display-snapshot/services/display-live.service.spec.ts
pnpm --dir apps/backend run test:e2e --runInBand test/display-scope-events.e2e-spec.ts
bash "$fixture/snapshot.sh"

FB_DDS_ACCEPTANCE_DIR="$trace" pnpm --dir apps/backend run test:e2e --runInBand test/display-scope-acceptance.e2e-spec.ts
cd apps/panel
flutter test --no-pub -j 1 --reporter expanded --dart-define="FB_DDS_ACCEPTANCE_DIR=$trace" tool/display_scope_test.dart
cat "$trace/results.txt"
flutter test --no-pub -j 1 --reporter expanded \
  test/core/services/display_snapshot_test.dart test/core/services/socket_test.dart \
  test/modules/devices/repositories/channel_properties_repository_test.dart \
  test/modules/devices/services/composite_command_service_test.dart
