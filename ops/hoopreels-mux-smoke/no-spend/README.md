# Synthetic recovery integration only

Run from this directory: `node --import ./no-network.mjs --test ./combined-recovery.test.mjs`.

This is a portable snapshot of the coordinator and support modules, with synthetic IDs, invalid network hosts, fake credentials and injected transport. It must not be imported by the application or a live/protected runner. No npm install, network, or real media is required. Fixture adapters simulate stage, SQL, processing and closure; this does not prove live provider, Test DB, deployment, spend, or authorization.

Changes to production implementation need separate review and live gate after this synthetic regression.