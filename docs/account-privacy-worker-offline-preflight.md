# Privacy worker offline configuration check

Use the worker's already-protected environment; don't paste keys into commands, chat, logs or files.

- `node scripts/run-account-export-worker.mjs --check-config`
- `node --experimental-strip-types scripts/run-account-deletion-worker.mjs --check-config`

These commands do not construct clients, make network requests, claim jobs, or change flags. The only success is `config_checked_network_not_run`: the local project/key claims and explicit worker switch are aligned, and deletion additionally has a registered scope with a matching approved policy version. Token acceptance, database policy, worker operation, and end-to-end delivery/erasure remain separate signed acceptance checks. A local JWT claims check is not authentication.

Exit 2 is a held or unsupported configuration, with a fixed diagnostic and no sensitive values. A misspelled check option is rejected rather than executing the worker. Existing scheduler commands with no arguments are unchanged.
