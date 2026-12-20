# Men’s and women’s directory profile facts

All four directory detail screens on each platform render the same public fact names per entity type. Clubs use League, Location, Website; leagues use Competition level, Season, Country, Website. Missing values stay “Not listed,” and team affiliation links use the corresponding division route. IDs, logos, plans, review permissions, preview rights, and moderation remain independent and unchanged.

The forward-only migration adds only nullable official website and season fields to the existing women’s directory tables. It does not create or backfill records. Optional reads wait for a release with the schema ready: NEXT_PUBLIC_HOOPCHECK_DIRECTORY_PARITY_COLUMNS_ENABLED and EXPO_PUBLIC_HOOPCHECK_DIRECTORY_PARITY_COLUMNS_ENABLED default to off until the additive migration and live source data are verified. Existing profiles and cached results work before then.

Parity in facts and destinations is not equality of historical data coverage. The women’s directory does not have a compatible historical club-membership ledger or dedicated league-review namespace at this baseline. Neither app nor web queries the men’s namespace to fill these gaps. Official websites, women’s season labels and historical memberships require sourced data. Existing professional-review, roster, and licensed standings gates stay in place.
