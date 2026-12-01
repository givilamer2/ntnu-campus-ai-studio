# AI Studio Firebase game

AI Studio frontend retained under `firebase-game/` at source commit
`47424a60bb0f89e4f3bcc3cdaaa90ffecc7e924e`.

This is the game frontend selected by `config/game-backend.json` with
`"backend": "firebase"`. It is built by `Dockerfile.game.firebase` into a static
nginx image and talks to the Firebase project in `firebase-applet-config.json`.

Production selects `"backend": "firebase"`; the custom `src/` build stays in
the repository as the alternative frontend.
