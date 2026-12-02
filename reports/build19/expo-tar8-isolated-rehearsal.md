# Expo SDK 54 / tar 8 review-only rehearsal

Baseline: efcd6356edf228c5d0ec97a3036b0ee675ac1df0. PR #1290 has fresh high-severity advisories covering all tar 7.x versions (e.g. GHSA-mhqm-9wj8-w7r4, GHSA-hqgx-p3r3-2cfg); the old compatible 7.5.21 pin no longer passes. Do not lower the audit threshold or blindly upgrade Expo. The exact experimental version 8.0.4 is outside the observed affected ranges; current audits must establish whether it is acceptable.

Expo CLI 54.0.28 uses Node stream pipeline with tar.extract(options, files) in utils/npm.ts and tar.extract({file,cwd}) in utils/tar.ts. Tar 8 changed to promise/Web Stream input, so a plain override is not equivalent. The new isolated fixture probes the actual installed CLI module, including checksum, strip, path transformation, filter and file extraction. The scoped module loader adapter runs in the synthetic test process only. It is not a production or install-time patch. A green probe still requires a reviewed durable integration, exact lockfile diff/provenance, negative-path/error/containment tests, native prebuild and full candidate CI. A failed probe is not approval to bypass audit.

The workflow resolves the override only in its disposable runner. No application manifests, dependencies, migrations, hosted settings, activation flags or paid builds are changed by this branch. Both deployment maps explicitly disable it. Do not merge as release repair; use results to select a verified compatible implementation.

References: https://github.com/expo/expo/blob/sdk-54/packages/%40expo/cli/src/utils/npm.ts ; https://github.com/expo/expo/blob/sdk-54/packages/%40expo/cli/src/utils/tar.ts ; https://github.com/isaacs/node-tar/blob/v8.0.4/CHANGELOG.md .
