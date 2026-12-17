# Game Schedule cutover

The existing game, team, league, and chat identifiers are unchanged. Website schedule, home, team hub, and chat headers plus mobile list/home/room cards show matchup and local tip-off time, not live scoreboards. The schedule preserves role access and separates empty data from a failed read. Past fixtures remain available as schedules, without reviving scoreboards. Postponed/cancelled entries show the original scheduled time and do not offer new alerts.

The existing GitHub job still checks pregame reminders every 15 minutes. Regular ticks use only eight nominal Baku windows per day for one fixture date (today through +7); all other ticks return a reminder-only receipt without a provider request. Approved-league filtering, mapping, quota behavior, and signed administrative historical recovery remain intact. Fixture upserts omit the legacy score, period, and score-freshness columns: they don't overwrite or erase old scores. The legacy admin recovery path can still repair confirmed historical results. Delayed Actions runs and approved competition coverage remain best-effort; no live clock or score is promised.

No new server, provider, project, secret, migration, or online data job was used for development. Verify approved schedule coverage and one receipt on the existing stack before public cutover. Never broaden approved competition IDs to compensate for missing data. Since the workflow runs only on main against production, do not merge before the backend and client rollout are explicitly approved.

## Temporary public hold

Game Schedule and linked game rooms are paused on web and mobile. The public hold is declared in `lib/game-schedule/release.ts`. Discovery, public landing shortcuts, saved-shortcut menus, dashboard previews, club and league schedule sections, and sitemap links honor that hold. Existing direct links leave the schedule without loading it. Existing fixture data, verified club submissions, and unrelated membership and attendance controls are not modified.

Re-enable only after reviewing fixture sources and publication rights, confirming representative upcoming coverage across men's and women's competitions, and verifying schedules, changes, and cancellations in the affected surfaces. A commit does not alter an installed app.
