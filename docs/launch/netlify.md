# Putting the web build on Netlify (for John)

Nothing here has been done for you: no Netlify account, site or deploy exists. These are the steps when you're ready.
The repo already has `netlify.toml` (build `pnpm build`, publish `packages/game/dist`), so Netlify needs no other
settings.

## One-time setup (about 5 minutes)
1. Sign in at netlify.com (GitHub sign-in is simplest) and choose **Add new site → Import an existing project**.
2. Pick GitHub, then the Railbird repository. Choose the branch to publish (usually `main`, once the night branch is
   merged).
3. Netlify reads `netlify.toml` and fills in the build command and publish directory. Leave them as they are.
   Node comes from `.nvmrc` and pnpm from the `packageManager` field.
4. Click **Deploy**. The first build takes a couple of minutes.
5. Optional: under **Site configuration → Site details**, rename the site (e.g. `railbird-game`) so the address is
   easy to type on the phone.

## What to open on the iPhone
| Address | What it is |
|---|---|
| `https://<site>.netlify.app/` | Coach Table (the main web mode) |
| `https://<site>.netlify.app/?mode=heat` | Today's Daily Heat Check (20 hands; SHARE at the end) |
| `https://<site>.netlify.app/?scene=lab` | CardLab, for the P3 card-feel sign-off |

Tips:
- Hold the phone in landscape. Add the page to the Home Screen (Share → Add to Home Screen) for the full 3× scale;
  Safari's toolbars can drop it to 2×.
- Heat Check uses the phone's local date, so everyone gets the same shoe on the same calendar day.

## Pull-request previews (optional)
Netlify builds a **Deploy Preview** for every pull request automatically once the site exists. The preview link
appears as a check on the PR.

## Not covered yet
itch.io and CrazyGames uploads, a custom domain, and analytics (the brief says no tracking SDKs).
