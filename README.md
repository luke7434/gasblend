# GasBlend

Open-source gas blending desk for a dive fill station: trimix and nitrox blend
calculations, per-customer fill tracking in the cloud, pricing by cubic foot,
printed receipts, and tank stickers printed straight to a Niimbot label printer
over Bluetooth.

> GasBlend does arithmetic. It does not make gas safe. Every cylinder must be
> analyzed before a sticker goes on it, and the diver must analyze it again
> before use. Stickers can only be printed from analyzer readings.

## Features

- **Partial pressure blending** (He → O₂ → Air or O₂ → He → Air) from empty or
  topping up gas already in the cylinder, with an automatic bleed-down
  pressure when the leftover gas is in the way.
- **Continuous blending**: the O₂ and He intake readings to set at the compressor,
  with a warning above 40% intake oxygen.
- **Bank and booster check**: enter supply bank pressures to see whether each
  step can be decanted or needs the booster, and roughly what's left in the bank.
- **Real-gas correction** fitted at 68 °F to the CoolProp reference equations
  of state, including the helium–nitrogen and helium–oxygen mixing terms. Gauge
  targets stay within about 10 psi of the reference for nitrox and trimix (the
  tests check this). An "empty" cylinder is treated as holding 1 atm of air.
- **Pricing**: helium and oxygen per cubic foot, flat air/fill fee per cylinder,
  optional minimum oxygen charge, doubles.
- **Price-only modes** for fills priced by pressure used or volume used.
- **Fill log**: every saved fill gets a tracking number issued by the database,
  so two devices can never share a number. Saved fills can't be edited or
  deleted from the app.
- **Receipts** print to any normal printer.
- **Tank stickers** print directly to a Niimbot B1 Pro (other Niimbot models
  supported by niimbluelib should work):
  - left edge, vertical: MOD at ppO₂ 1.6 (adjustable)
  - centre: the analyzed mix as O₂/He
  - right edge, vertical: fill date
  - label size, darkness, date format and colour are all in Settings. Colour
    can be black only, red when the mix is hypoxic, or always red. Red needs
    Niimbot two-colour (black/red) labels.
- **Customers** tab: search customers, edit their details (phone, email,
  cert agency and level, notes) and see every fill they've had. Customers are
  also added automatically when a fill is saved.
- **History** tab: filter by name or tracking number and by date range, then
  download every matching fill as an **Excel (.xlsx)** file, or a PDF.
- **Quick sticker** tab for a tank you've just analyzed yourself. Nothing is saved.
- **Imperial or metric** units (psi/cu ft/ft or bar/L/m). Prices are stored per
  cubic foot and shown per cubic metre in metric.

## Requirements

- A Supabase project (the free tier is plenty for one fill station).
- Node.js 20 or newer to build.
- For Bluetooth sticker printing: **Chrome or Edge on Windows or Android**, and
  the app served over **https** or from `http://localhost`. iPhone and iPad
  browsers don't support Web Bluetooth.

## Set up Supabase

The database setup lives in `supabase/migrations/` and the auth settings
(public sign-ups off) in `supabase/config.jsonc`.

1. Create a project at supabase.com.
2. Apply the schema, either:
   - with the CLI: `npx supabase login`, then
     `npx supabase link --project-ref <your-ref>`,
     `npx supabase db push --dry-run` to preview, `npx supabase db push`, and
     `npx supabase config push`; or
   - by pasting `supabase/migrations/*_initial_schema.sql` into
     **SQL Editor → New query** and running it, then turning off "Allow new
     users to sign up" under **Authentication → Sign In / Providers**.
3. Use **Authentication → Users → Add user** to create a login for each person
   who uses the fill station.
4. To carry on numbering from an older system, run for example
   `select setval('public.fill_tracking_seq', 250);` and the next fill will be TF-00251.
5. Copy `.env.example` to `.env.local` and fill in the project URL and the
   publishable key from **Project Settings → API Keys**. Both are meant to be
   public; row level security keeps the data private to signed-in users.
   Never put a secret key in this app.

Without these values the app runs in **local mode**: everything is kept in that
browser only. That's handy for trying it out, but not for real fills.

## Run and build

```bash
npm install
npm test          # blending, pricing and sticker tests
npm run dev       # http://localhost:5173
npm run build     # static site in dist/
```

This repo publishes itself to GitHub Pages on every push to `main`
(`.github/workflows/pages.yml`), after the tests pass. The live fill station
runs at **https://fill.ascentscuba.com** (a CNAME record at Wix pointing
`fill` to `luke7434.github.io`, plus the custom domain set in
**Settings → Pages**).

`dist/` is a static site. Host it on any https static host (Netlify, Vercel,
Cloudflare Pages, GitHub Pages), or run `npm run preview` on the fill station
PC and use it at localhost.

## Printing the sticker

1. Turn on the Niimbot and load labels that match the size in Settings
   (50 × 30 mm by default).
2. Enter the analyzed O₂ and He. The Print button stays locked until both are in.
3. Press **Connect printer** the first time and pick the printer in the browser's
   Bluetooth window.
4. Do a test print after changing the label size. The sticker is fitted to the
   printer's print head width, which on the B1 Pro is a little narrower than a
   50 mm label.

## How the numbers are worked out

- Cylinders are stored as water volume and rated pressure. Imperial cylinders
  are entered by nominal size, and the water volume is set so a full cylinder
  of air at its rated pressure holds exactly the nominal cubic feet.
- Gas amounts are tracked in proportion to moles (pressure ÷ compressibility),
  so adding gas, bleeding down and mixing are exact bookkeeping. Gauge
  targets are then converted back to pressure for the mix in the cylinder at
  each step.
- The cubic feet that are charged come from those amounts, not from ideal-gas
  pressure ratios. Price-by-pressure mode uses the cylinder's nominal
  cu ft per psi, like a hand-worked fill sheet.
- MOD = (ppO₂ ÷ FO₂ − 1) × 33 ft (salt water) or 34 ft (fresh), rounded down.

## Credits and licence

- MIT licence, see `LICENSE`.
- Niimbot printing uses [niimbluelib](https://github.com/MultiMote/niimbluelib)
  (MIT) by MultiMote. It is not affiliated with NIIMBOT.
- Compressibility coefficients were fitted to [CoolProp](http://www.coolprop.org/) (MIT).
- Excel export uses [write-excel-file](https://gitlab.com/catamphetamine/write-excel-file) (MIT).

## Install on an Android phone

GasBlend is an installable web app. On the phone, open https://fill.ascentscuba.com in
Chrome, sign in, then tap the ⋮ menu and choose **Install app** (or **Add to home screen**).
It then opens full screen from its own GasBlend icon, and Bluetooth sticker printing to the
Niimbot works the same as in Chrome. Data is never cached on the phone: every fill is read
from and saved to Supabase live.

## iPhone and iPad

Safari and Chrome on iOS have no Web Bluetooth, so sticker printing won't work there. Install
the free **Bluefy** browser from the App Store and open https://fill.ascentscuba.com in it.
On iOS GasBlend opens the printer picker with name filters only (Bluefy shows no printers
when name and service filters are mixed) and asks for the Niimbot service as optional.
