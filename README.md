# BEAT ME: EVOLUTION

Isolated static game release; no dependencies, database, API keys, payments or changes to Book of Humanity main. Deploy to a separate Cloudflare Pages project on the free plan, not the existing commerce Worker. For Git integration select production branch `beat-me-evolution`, build command `npm run build`, output directory `dist`; alternatively upload only the three files under public/ using Pages direct upload. Test production link, mobile play, share and daily challenge before promotion. No real payments, verified global leaderboard or server-side anti-cheat in this release. Do not enable paid services without owner approval. Never add secrets to this public repository.

## Release checklist (Cloudflare Pages Free)

Create a **new** Pages project for BEAT ME. Leave the Book of Humanity project, its domains, and the repository default branch untouched.

- Git repository: `samidaloull420-web/book-of-humanity`; authorize only that repository if GitHub presents the choice.
- Production branch: **`beat-me-evolution`**. Before saving, confirm it is not `main`. Disable preview builds for other branches. Do not merge the game branch into `main`.
- Framework preset: None. Repository root: default. Build command: `npm run build`. Output: `dist`. Leave environment variables and bindings empty.
- Use the assigned `pages.dev` URL. No paid add-ons, domain purchases, payment services, or changes to existing DNS.
- Before promotion: verify the production commit and a 200 for the main URL, check mobile play and Arabic layout, finish the daily challenge, evolve and beat a second-generation course, and open its share link from a fresh session to see the rival replay. Confirm favicon, PNG download, and no console errors.
- If the game deployment regresses, roll back **only** the new game Pages project to its previous verified deployment.

## Local checks

`node --test tests/core.test.mjs` verifies course generation, obstacle rules, score calculation, challenge and replay codes, and the daily UTC rollover. Build with `npm run build`, then serve `dist/` to test keyboard or touch controls and the full sharing loop.

For the browser smoke test, with Python Playwright and Chromium installed, serve the build (`python -m http.server 8765 --directory dist`) and run `python tests/browser.py`. Set `GAME_URL` to the verified production origin to exercise that deployment instead. The scripted runs cover touch and keyboard, a loss and three complete runs, evolution and re-sharing, a rival replay, a downloaded result card, the daily streak, RTL, and saved local progress.
