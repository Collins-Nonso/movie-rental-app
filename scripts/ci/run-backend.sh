#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/../../backend"
# Never run this CI script against Atlas or a real database.
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo 'GitHub-hosted CI only; use local PowerShell tests instead'; exit 1; }
[[ ! -f .env && ! -f .env.test ]] || { echo 'Unexpected local database credentials in CI'; exit 1; }
unset MONGODB_URI_FILE JWT_ACCESS_SECRET_FILE MOVIE_SHOP_DEPLOYMENT_MODE
export NODE_ENV=development PAYMENT_ENV=sandbox OPAY_ENABLED=false OPAY_PAYOUT_ENABLED=false
export TEST_DB_NAME=movie_shop_ci MONGODB_URI='mongodb://127.0.0.1:27017/movie_shop_ci?replicaSet=rs0&directConnection=true'
JWT_ACCESS_SECRET="$(node -e "process.stdout.write(require('crypto').randomBytes(64).toString('hex'))")"; export JWT_ACCESS_SECRET
export MOVIE_SHOP_STREAMING_TEST_CONFIRMED=TEST MOVIE_SHOP_MEDIA_ACCOUNT_TEST_CONFIRMED=TEST MOVIE_SHOP_ENGAGEMENT_TEST_CONFIRMED=TEST MOVIE_SHOP_OPERATIONS_TEST_CONFIRMED=TEST MOVIE_SHOP_RUNTIME_TEST_CONFIRMED=TEST
node --test src/tests/runtimeCore.test.js src/tests/runtimeHttp.test.js src/tests/operationsCore.test.js src/tests/engagementCore.test.js src/tests/mediaAccountCore.test.js src/tests/streamingCore.test.js
for test in runtimeIntegration operationsIntegration engagementIntegration mediaAccountIntegration streamingIntegration adminReportService adminBusinessService adminCustomerService walletService rentalService withdrawalService opayProvider opayCallback opayPayoutProvider opayPayoutResponse refreshTokenUtils sessionModel; do
  node "src/tests/${test}.test.js"
done
