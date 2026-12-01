# AI Studio Firebase game

Vendored build of `givilamer2/ntnu-campus-ai-studio` at commit
`47424a60bb0f89e4f3bcc3cdaaa90ffecc7e924e`.

This is the game frontend selected by `config/game-backend.json` with
`"backend": "firebase"`. It is built by `Dockerfile.game.firebase` into a static
nginx image and talks to the Firebase project in `firebase-applet-config.json`.

The current custom game in `src/` remains the `"backend": "custom"` variant.
