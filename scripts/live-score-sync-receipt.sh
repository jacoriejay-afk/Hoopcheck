#!/usr/bin/env bash
# Read only a synthetic or already received response; never call a provider here.
set -eu
status=$1
body=$2
requested=${3:-}
case "$status" in
  200) ;;
  401|403) echo '::error::Live-score sync authorization rejected. Check matching GitHub and production server secrets.'; exit 1 ;;
  400) echo '::error::Invalid reconciliation date; use a recent or explicitly approved historical Baku date.'; exit 1 ;;
  429) echo '::warning::Provider quota/cooldown blocked this request; do not retry immediately.'; exit 1 ;;
  503)
    if jq -e '.error == "Approved basketball coverage is not configured."' "$body" >/dev/null 2>&1; then
      echo '::error::Approved basketball coverage missing or invalid. Verify documented publication rights before configuring league IDs.'
    elif jq -e '.error == "Manual recovery requires the durable provider quota guard." or .error == "Provider quota unavailable."' "$body" >/dev/null 2>&1; then
      echo '::error::Durable provider quota guard unavailable. Do not retry recovery until accepted.'
    else
      echo '::error::Live-score sync production configuration unavailable.'
    fi
    exit 1 ;;
  502) echo '::error::Live-score provider returned an error or invalid response.'; exit 1 ;;
  500) echo '::error::Live-score sync failed server-side. Inspect production function logs.'; exit 1 ;;
  *) echo "::error::Unexpected live-score endpoint HTTP status: $status"; exit 1 ;;
esac
if [ -z "$requested" ] && jq -es 'length == 1 and (.[0] | type == "object" and keys == ["ok","remindersOnly"] and .ok == true and .remindersOnly == true)' "$body" >/dev/null 2>&1; then
  echo '::notice::Reminder check completed; no schedule provider request or score refresh.'
  exit 0
fi
if ! jq -es '
  def count_ok: type == "number" and . >= 0 and . <= 9007199254740991 and floor == .;
  def calendar_date: type == "string" and test("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") and (. as $v | try (strptime("%Y-%m-%d") | mktime | strftime("%Y-%m-%d") == $v) catch false);
  def utc_timestamp: type == "string" and test("^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{3})?Z$") and (.[0:10] | calendar_date);
  length == 1 and (.[0] | type == "object" and .ok == true and (.fixtureDate | calendar_date) and (.providerSnapshotReceivedAt | utc_timestamp) and (.providerGamesForDate | count_ok) and (.approvedGamesForDate | count_ok) and (.matchedGames | count_ok) and (.matchedGames <= .approvedGamesForDate and .approvedGamesForDate <= .providerGamesForDate))' "$body" >/dev/null 2>&1; then
  echo '::error::Live-score endpoint did not return a valid provider receipt.'
  exit 1
fi
if [ -n "$requested" ] && ! jq -e --arg requested "$requested" '.reconciliation == true and .fixtureDate == $requested' "$body" >/dev/null 2>&1; then
  echo '::error::Production endpoint did not confirm the requested recovery date. Verify the deployed revision; do not retry blindly.'
  exit 1
fi
jq -c '{fixtureDate, providerSnapshotReceivedAt, providerGamesForDate, approvedGamesForDate, matchedGames}' "$body"
if jq -e '.providerGamesForDate == 0' "$body" >/dev/null; then
  echo '::notice::Provider returned no fixtures for this date; no game freshness claimed.'
elif jq -e '.approvedGamesForDate == 0' "$body" >/dev/null; then
  echo '::warning::Provider returned fixtures but none are in approved league coverage. Do not expand publication rights automatically.'
elif jq -e '.matchedGames == 0' "$body" >/dev/null; then
  echo '::warning::Approved fixtures returned but none matched HoopCheck teams. Review mapping coverage.'
fi
