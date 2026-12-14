#!/usr/bin/env python3
"""Configure a disposable simulator checkout; never apply to a device build."""
import os
from pathlib import Path

fixtures = {
    "EXPO_PUBLIC_SUPABASE_URL": "https://fixture.supabase.co",
    "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY": "fixture-publishable-key",
    "EXPO_PUBLIC_HOOPCHECK_API_URL": "https://api.test",
}
if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_OS") != "macOS":
    raise SystemExit("Only the disposable macOS CI checkout can use guest fixture storage.")
if any(os.environ.get(key) != value for key, value in fixtures.items()):
    raise SystemExit("Unexpected fixture binding; refusing to prepare an app.")

path = Path("src/lib/supabase.ts")
source = path.read_text()
marker = 'storage: Platform.OS === "web" ? webStorage : secureStorage,'
if source.count(marker) != 1:
    raise SystemExit("Expected exactly one Supabase auth storage binding.")
# Keep actual session bootstrap, navigation and the Supabase auth client.
# This unsigned preview has no existing user and cannot validate Keychain.
replacement = '''storage: {
        getItem: async (_key: string) => null,
        setItem: async (_key: string, _value: string) => { throw new Error("Read-only guest fixture"); },
        removeItem: async (_key: string) => {},
      },'''
network = 'global: { fetch: guardAuthResponses(supabaseConfigurationError ? "https://placeholder.supabase.co" : projectUrl!, authIntents) },'
if source.count(network) != 1:
    raise SystemExit("Expected exactly one Supabase auth fetch binding.")
path.write_text(source.replace(marker, replacement).replace(network,
    'global: { fetch: async () => { throw new Error("Network disabled for guest screenshots"); } },'))
