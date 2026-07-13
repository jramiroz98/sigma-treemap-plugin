# Sigma Treemap Plugin

A D3-powered treemap chart plugin for Sigma Computing, similar to Tableau's
treemap. Supports nested categories (e.g. Region → Product) sized by a
numeric value column, with hover tooltips and a color per top-level group.

## 1. Install & run locally

```bash
npm install
npm run dev
```

This starts a Vite dev server at `http://localhost:5173` (port is pinned in
`vite.config.js` to match what Sigma's dev workflow expects).

## 2. Point a Sigma element at your dev server

1. Open a workbook in Sigma (edit mode).
2. Add a new Plugin element (or select an existing one).
3. Hover the element → click the `•••` menu → **Point to Development URL**.
4. Enter `http://localhost:5173` → Confirm.
5. In the plugin's editor panel (right sidebar), set:
   - **source**: the data element (table) to visualize
   - **category**: one or more columns to nest by — first column is the
     outermost grouping, additional columns nest inside it
   - **value**: the numeric column that sizes each rectangle

Changes to `src/App.jsx` hot-reload directly in the workbook — no refresh
needed.

## 3. Deploying to production

### 3.1 What "production" actually requires

Sigma plugins are rendered inside an `<iframe>` on Sigma's own page, which
is always served over HTTPS. Two consequences that aren't obvious from the
quick-start docs:

- **Your production URL must be HTTPS.** Browsers block "mixed content"
  (an `http://` iframe inside an `https://` page), so a plain `http://`
  host will silently fail to load for users, even though Sigma's UI won't
  necessarily tell you why. Every option below gives you HTTPS by default.
- **Your host must allow itself to be framed by Sigma's domain(s).** If
  your server (or CDN) sends `X-Frame-Options: DENY` or a restrictive
  `Content-Security-Policy: frame-ancestors 'self'`, Sigma's page will show
  a blank element instead of your plugin. Static hosts like Netlify/Vercel/S3
  don't send these headers by default, so this mostly matters if you're
  self-hosting behind your own nginx/Caddy config — see 3.3 below.
- **The bundle is fully static.** `npm run build` produces plain HTML/JS/CSS
  in `dist/`. There's no server-side logic to run — any static file host
  works, which is why Netlify/Vercel/S3 are the common recommendations from
  Sigma's own docs and community guides.

Build it:

```bash
npm run build
```

This creates `dist/index.html` + `dist/assets/*`. That's the entire
deployable artifact.

### 3.2 Hosting options

**Netlify (fastest, what Sigma's own example plugins use)**
```bash
npm install -g netlify-cli
netlify deploy --prod --dir=dist
```
Free tier is enough for a plugin like this (static files, low traffic).
Netlify gives you HTTPS and a stable URL automatically — copy the
`https://your-site.netlify.app` URL it prints out.

**Vercel**
```bash
npm install -g vercel
vercel --prod dist
```
Same idea — HTTPS static hosting, zero config needed since there's no
server code.

**S3 + CloudFront** (if your org standardizes on AWS)
1. `aws s3 sync dist/ s3://your-bucket-name --delete`
2. Serve the bucket through a CloudFront distribution (S3 static website
   hosting alone is HTTP-only — you need CloudFront in front of it for
   HTTPS).
3. Use the CloudFront domain (or your own custom domain via ACM cert) as
   the production URL.

**Your own server / reverse proxy**
Copy `dist/` to any server with a webserver in front of it (nginx, Caddy,
etc.) and a valid TLS certificate (Let's Encrypt is fine). Make sure the
server does **not** send `X-Frame-Options: DENY` or a `frame-ancestors`
CSP directive that excludes Sigma — see 3.3.

> **Note on self-hosting generally:** whatever you host this on needs to be
> reachable over the public internet by both Sigma's servers and every
> teammate's browser — an internal-only address behind a VPN or private
> network won't work. If your org doesn't already have standard static
> hosting infrastructure for this kind of thing, Netlify/Vercel's free tier
> is the least operational overhead for a handful of static files.

### 3.3 If self-hosting: required response headers

Whatever server you use, confirm it does *not* block framing. With nginx:

```nginx
# Do NOT set X-Frame-Options: DENY / SAMEORIGIN
# If you set a CSP, explicitly allow Sigma to frame you, e.g.:
add_header Content-Security-Policy "frame-ancestors 'self' https://*.sigmacomputing.com";
```

Adjust the domain to match your Sigma deployment (embedded/white-labeled
Sigma instances may use a custom domain — check with your Sigma admin).

### 3.4 Register the plugin with your org

As a Sigma Admin (or a custom role with the "Manage plugins" permission):

1. **Admin Portal → Account → Custom Plugins → Add.**
2. **Name** it something identifiable (e.g. "Treemap Chart").
3. **Production URL**: the HTTPS URL from step 3.2 (e.g.
   `https://your-site.netlify.app`).
4. **Development URL** (optional): `http://localhost:5173`, if your team
   will keep iterating on it — this lets developers use "Point to
   Development URL" on any element without re-registering anything.
5. Click **Create Plugin**.
6. It's now available under **UI ELEMENTS → PLUGINS** when editing any
   workbook in your org.

### 3.5 Rolling out updates safely

Because the production URL is what every workbook using this plugin loads
live, treat updates like any other production deploy:

1. Test changes locally via `npm run dev` + **Point to Development URL**
   on a scratch workbook first — don't edit against production directly.
2. When ready, `npm run build` and redeploy to the *same* production URL
   (Netlify/Vercel: just re-run the deploy command; it overwrites the
   existing site). Existing workbooks pick up the change automatically
   the next time they load — no need to re-register or reconfigure the
   plugin in Sigma.
3. If something breaks, redeploy the previous build (Netlify/Vercel both
   keep deploy history you can instantly roll back to from their
   dashboards — worth checking that before you deploy for the first time).
4. Config option changes are the one thing that *aren't* backward
   compatible: if you rename/remove a `name` in `configureEditorPanel`,
   existing workbooks will need that field re-set in the editor panel,
   since Sigma stores config values keyed by that name.

### 3.6 Pre-launch checklist

- [ ] `npm run build` completes with no errors
- [ ] Tested against a real data element (not just Sigma's sample data) —
      confirm category/value columns of the types you actually use
      (dates, nulls, very large category counts) render sensibly
- [ ] Verified the deployed HTTPS URL loads standalone in a browser tab
      (should show the "select a data source" placeholder, not a blank
      page or error)
- [ ] Confirmed it renders inside an actual workbook element, not just
      the dev playground
- [ ] Checked behavior when the plugin element is resized small (labels
      should hide gracefully — see `w > 40 && h > 20` thresholds in
      `App.jsx`)
- [ ] Registered under the org's Custom Plugins with the correct
      Production URL

## How the data mapping works

Sigma delivers data column-oriented: `{ columnId: [v0, v1, v2, ...] }`.
`App.jsx` converts that into row objects, then recursively groups rows by
each selected `category` column (in order) and sums `value` at the leaves —
producing a tree that `d3.hierarchy()` + `d3.treemap()` can lay out directly.

## Customizing

- **Colors**: change `d3.schemeTableau10` in `App.jsx` to any D3 categorical
  scheme (e.g. `d3.schemeSet2`, `d3.schemeObservable10`), or swap in a custom
  array of hex colors.
- **Labels/number format**: adjust `numberFormat` (currently `d3.format(",.2~f")`)
  or the label-visibility thresholds (`w > 40 && h > 20`, etc.).
- **Padding between rects**: `paddingOuter` / `paddingInner` in the
  `d3.treemap()` call.
