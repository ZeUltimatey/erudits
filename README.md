### erudīts v2.0

Live quizzes: questions on the big screen, answers on phones.

- `api/`: Laravel API, game state and live updates
- `web/`: React pages for players, the host and the main screen

### Tests

| What | Where | Command |
|---|---|---|
| Server rules, access, points | `api/` | `php vendor/bin/phpunit` |
| Page logic | `web/` | `npm test` |
| Whole games in a browser, errors, readability in light and dark | `web/` | `npm run test:e2e` |

The browser tests need Docker and PHP. They start their own database, API and
live-update server on free ports and remove them afterwards, so they never touch
the real site. The first time, run `npx playwright install chromium`.

### Authors

- [ZeUltimatey](https://github.com/ZeUltimatey)
- [Roberts Rozenvalds](https://github.com/r-rozenvalds)
