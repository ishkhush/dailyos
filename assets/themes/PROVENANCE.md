# Private character theme assets

Downloaded 8 October 2026 for the owner's private DailyOS themes. Initially prepared locally; the owner subsequently requested deployment to the existing shared desktop/iPhone GitHub Pages app, whose static assets are public. Character intellectual property remains with its respective owners; third-party download-site labels do not establish permission from the franchise owners.

PNG assets retain real alpha transparency and have phone/desktop variants. PNG resizing used macOS sips. Phone PNGs are at least 240 pixels on their longest side; desktop section art is 475–900 pixels. Render phone section art no wider than 120 CSS pixels for retina sharpness. The Ash phone/desktop images are 360/720 pixels; render no taller than 180/360 CSS pixels. SVG motifs and placeholders scale cleanly on every display.

| Theme / asset | Character | Source |
| --- | --- | --- |
| Pokémon `ash-{phone,desktop}.png` | Ash Ketchum | [PNG Gallery Ash page](https://pnggallery.com/ash-ketchum); downloaded `https://pnggallery.com/wp-content/uploads/ash-ketchum-01.png` (site labels CC BY-NC 4.0) |
| Pokémon `pikachu-{phone,desktop}.png` | Pikachu | [Official Pokédex](https://www.pokemon.com/us/pokedex/pikachu); downloaded `https://assets.pokemon.com/assets/cms2/img/pokedex/full/025.png` |
| Pokémon `health-{phone,desktop}.png` | Umbreon | [Official Pokédex](https://www.pokemon.com/us/pokedex/umbreon); downloaded `https://assets.pokemon.com/assets/cms2/img/pokedex/full/197.png` |
| Pokémon `habits-{phone,desktop}.png` | Gengar | [Official Pokédex](https://www.pokemon.com/us/pokedex/gengar); downloaded `https://assets.pokemon.com/assets/cms2/img/pokedex/full/094.png` |
| Pokémon `stack-{phone,desktop}.png` | Mewtwo | [Official Pokédex](https://www.pokemon.com/us/pokedex/mewtwo); downloaded `https://assets.pokemon.com/assets/cms2/img/pokedex/full/150.png` |
| Pokémon `progress-{phone,desktop}.png` | Rayquaza | [Official Pokédex](https://www.pokemon.com/us/pokedex/rayquaza); downloaded `https://assets.pokemon.com/assets/cms2/img/pokedex/full/384.png` |
| Akatsuki `home-{phone,desktop}.png` | Itachi Uchiha | [FreePNGimg Itachi source](https://freepngimg.com/png/33543-itachi-uchiha-transparent); downloaded `https://freepngimg.com/download/naruto/33543-9-itachi-uchiha-transparent.png` (site labels CC BY-NC 4.0, uploader John Reeks) |
| Akatsuki `health-{phone,desktop}.png` | Orochimaru portrait and snake | [PNG All Orochimaru gallery](https://www.pngall.com/orochimaru-png/); downloaded `https://www.pngall.com/wp-content/uploads/15/Orochimaru-PNG-Images.png` (site labels personal use) |
| Akatsuki `habits-{phone,desktop}.png` | Pain | [PNG Gallery Naruto Pain page](https://pnggallery.com/naruto-pain); downloaded `https://pnggallery.com/wp-content/uploads/naruto-pain-01.png` (site labels CC BY-NC 4.0) |
| Akatsuki `stack-{phone,desktop}.png` | Hidan | [Owner-supplied WallpaperCat image](https://wallpapercat.com/w/full/a/a/c/738377-1932x2572-iphone-hd-hidan-background.jpg); white background removed with built-in imagegen, refined alpha, local 360/900px PNG variants |
| Akatsuki `progress-{phone,desktop}.png` | Tobi | [Owner-supplied Google image thumbnail](https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSM8hEGk6oBhVO6QmxsElqvP7wPPe0DDD0TGBW_vH8P_w&s=10), 324×617 source; transparent cutout and edge refinement with built-in imagegen, local 360/900px variants |
| Akatsuki `crow.svg` | Crow | Original vector motif |
| Akatsuki `crimson/itachi-mangekyo.svg` | Itachi's Mangekyo Sharingan | [ShounenSuki's Itachi-specific vector](https://commons.wikimedia.org/wiki/File:Mangekyou_Sharingan_Itachi.svg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); geometry retained, viewBox added. The adapted SVG remains under CC BY-SA 3.0. |
| Akatsuki `crimson/crow-{spread,bank}.svg` | Itachi's crows | Original feathered vector redraws based on [an anime still](https://www.looper.com/836420/the-untold-truth-of-itachi-uchiha-from-naruto/); the prior `crow.svg` is no longer rendered. |
| Akatsuki `crimson/rinnegan.svg` | Pain's Rinnegan | Original lavender, concentric-ring vector redrawn against [this reposted anime close-up](https://br.pinterest.com/pin/848787861027733681/). |
| Akatsuki `crimson/jashin.svg` | Hidan's ritual mark | Original inverted triangle inside a circle, checked against [the official Hidan retrospective](https://naruto-official.com/en/news/01_1749). |
| Akatsuki `crimson/{settings,appearance}.svg` | Interface controls | Original utility icons; they do not represent anime symbols. |

## Images still needed

## Supplied Akatsuki cloud

The owner supplied [this Pinterest image](https://i.pinimg.com/736x/e9/20/50/e920508528c394e8bbc81662a7185933.jpg). Built-in imagegen removed its black background and unused margins, preserving a red cloud with white outline. Selected output was resized with sips to `akatsuki/cloud-phone.png` (480px wide) and `akatsuki/cloud-desktop.png` (960px wide). Both have alpha, are precached offline, and are verified in deployment. The retired `red-cloud.svg` is removed. The direct image address does not supply a license declaration; no additional license rights are inferred from Pinterest.

Prompt: "Use case: background-extraction. Edit target: the supplied red Akatsuki cloud emblem on black. Remove only the pure black background, including any black exterior gaps, to transparent alpha. Preserve the exact supplied silhouette, its left pointed tail, three inward curling white lines, solid crimson red fill and thick pure white outline. Do not redesign, redraw or substitute a different cloud. Crop away the large unused black margins; output the same entire emblem tightly framed on a wide transparent PNG canvas with a small clear margin. Sharpen only the cutout edge with smooth antialiasing, no halo or fringe. No shadows, background, extra symbols, text or changes of color."

None. All requested characters now have bundled transparent artwork. The supplied Tobi image is a low-resolution Google thumbnail; its cutout edges were refined for header display rather than claiming to recover original high-resolution detail. Orochimaru is supplied as a clean head-and-snake composition, rather than a full body render. Hidan now uses the owner-supplied image with its white background removed; white character details are preserved.

## Tobi cutout update

Built-in imagegen produced a transparent cutout from the owner's 324×617 Google thumbnail. Local PNG variants are `akatsuki/progress-phone.png` (189×360) and `akatsuki/progress-desktop.png` (472×900), resized with sips and precached for offline use. The upscaled edge refinement is not a replacement for an original high-resolution source. The owner subsequently requested publishing the shared app with these bundled assets.

Prompt: "Use case: background-extraction. Edit target: the supplied Tobi/Obito anime illustration, a small 324x617 reference. Remove only the white background and white empty gaps, creating actual transparent PNG alpha. Preserve the exact full-body pose, orange spiral mask with black eye hole, spiky dark hair, hand held to the chin, long dark olive-black Akatsuki cloak with red clouds and white outlines, sandals and pale leg wraps. Preserve the original art composition, outlines and colors. Refine and smoothly antialias the low-resolution edges for a clean app cutout at a taller resolution; do not change identity, outfit, pose or add detail that changes the illustration. All pixels outside the true dark subject outline must be completely transparent with no white speckles, colored fringe, shadow or halo. Preserve white cloud outlines and pale leg clothing inside the character. Entire head and sandals visible, with a small transparent margin. No background, added effects, text or new characters."

## Visual research

## Owner-selected Naruto art revision — 8 October 2026

Replaced Itachi, Orochimaru, and Pain with the owner's chosen compositions. Itachi source: `https://static.wikia.nocookie.net/characterprofile/images/a/a1/Uchiha_Itachi.png/revision/latest?cb=20160221115529` (320×638, real alpha). Orochimaru source: `https://static.wikia.nocookie.net/deathbattlefanon/images/4/44/Oroch_2.png/revision/latest?cb=20200622150129` (1742×3923, real alpha). Both URLs return WebP bytes; they were converted directly to transparent PNG and resized with sips, without generated changes. Itachi phone/desktop variants are 180×360 and 320×638; Orochimaru variants are 160×360 and 399×900. Invisible black/white pixels in Orochimaru's source have zero alpha and do not appear in the UI.

Pain source: `https://i.pinimg.com/736x/a7/9e/67/a79e67c22c4c5afd649356285b4d77af.jpg` (736×1661). The source's checkerboard is baked into the JPEG; built-in imagegen extracted it to actual transparent alpha. The supplied Deva Path pose and identity are retained. PNG phone/desktop variants are 159×360 and 399×900. A first parallel imagegen call failed output moderation; the separate Pain extraction succeeded. No CLI or API fallback was used.

Pain extraction prompt: "Use case: background-extraction. Edit target: supplied Pain (Deva Path/Yahiko appearance) anime character illustration. Remove ONLY the baked gray-white checkerboard background including gaps around fingers and between legs. Preserve the exact character drawing, full body, outstretched right hand, orange spiky hair, Rinnegan eyes, piercings, dark Akatsuki cloak with red clouds and pale outlines, trousers and sandals. Entire head and feet visible. Produce genuine transparent alpha with clean antialiasing, no checkerboard pixels, fringe, halo, shadow or added objects. Do not redesign, change pose, or recolor. Tight framing with small transparent margin. For a private app asset."

### Hidan cutout update

Built-in imagegen was used for background extraction and a second alpha-edge refinement; the selected output was resized with sips into `akatsuki/stack-phone.png` (270×360) and `akatsuki/stack-desktop.png` (676×900). Both preserve actual PNG transparency and are precached for offline use. The owner subsequently requested publishing the shared app with these bundled assets.

Extraction prompt: "Use case: background-extraction. Edit target: the supplied Hidan character illustration. Remove only the white background, including white empty gaps between the scythe blades, chain, arms and body. Preserve Hidan's exact appearance, face, pose, original anime line art, colors, clothing, triple-bladed scythe and chain. Preserve white details that belong to the character: cloud outlines, leg wraps and scythe handle wrapping. Retain the entire character and entire weapon, without cropping. Output a clean actual transparent-alpha PNG cutout, tightly framed with a small transparent margin. No added effects, shadows, halo, background, text, redesign, or new illustration. This is a private app character asset."

Refinement prompt: "Use case: background-extraction. Refine ONLY the alpha boundary of this transparent Hidan cutout. It currently has stray white speckles and colored fringe outside the dark character outlines, especially around the scythe's outer edge and around the white shin wraps. Remove all disconnected background remnants and edge halos. Preserve the entire subject and scythe, exact colors, original drawing, all details inside the black outlines, white cloud outlines and white leg wraps. Use a smooth antialiased alpha edge hugging the true dark outline. Keep 12 pixels clear transparent margin on all sides; don't crop weapon tips. Background must be truly transparent, no shadow. Do not redraw or stylize."

- [Official Pokémon animation overview](https://parents.pokemon.com/en-us/animation/) explicitly connects the series to friendship, cooperation and working toward becoming the best.
- [Pokémon: I Choose You!](https://www.pokemon.com/us/animation/movies/pokemon-the-movie-i-choose-you) describes Ash and Pikachu becoming close partners and embarking on a shared adventure.
- Pokémon type motifs: Umbreon is Dark (moon/rings), Gengar is Ghost/Poison (playful purple spirit), Mewtwo is Psychic (violet), and Rayquaza is Dragon/Flying (green sky serpent). Their established abilities are Synchronize, Cursed Body, Pressure and Air Lock respectively; these are decorative identity cues, never app behavior.
- [Official Naruto Noir Edge Itachi feature](https://naruto-official.com/en/news/01_2624) describes monochrome with crimson accents, Sharingan red, and crow wings emerging from Itachi's cloak.
- [Official Akatsuki figure project](https://naruto-official.com/en/news/01_2348) identifies the group and characters.
- [Akatsuki background reference](https://naruto.fandom.com/wiki/Akatsuki) provides the red-cloud cloak identity and the organization's evolution through loss and ambition. Pain/loss symbolism is narrative visual inspiration and is not health guidance.

## UFC — fight-night poster, December 2026

Replaces every earlier UFC section. The design is ported from the approved visual target (`mockups/ufc-walkout/target.html`, `target/target.css`, `target/target.js`). All earlier UFC art (titles, embroidery, velvet, cape, gold trim, bull, roses, carnation, thread, spool, paper and concrete textures, wood board, tear-off calendar, brushes, scale, cloth belt, ink landscape, seal, silver tubes, engraved strips, bell, brass plates, loupe, pinstripe, shamrock, tiger, forged logo, steel letters) was removed from the theme, `sw.js` and this file. The retired files sit in the git-ignored `art-source/retired-ufc-theme-2026-12-22/` on the owner's machine only; they are never committed, deployed or precached.

### Pictures that ship
| File | Source | Rights |
|---|---|---|
| `ufc/logo.webp`, `ufc/conor.webp`, `ufc/gsp.webp`, `ufc/ilia.webp`, `ufc/islam.webp` | Supplied by the owner (logo and fighter cut-outs) | Owner-supplied, private personal use |
| `ufc/art/home/bottle.webp`, `ufc/art/home/bottle-mask.webp` | Blender 4.5 render of a plain sports bottle and its fill mask (made for this app; Blender never ships) | Original render |
| `ufc/art/stack/ridges.webp` | Prokudin-Gorskii, *Dagestan. View of the village of Nizhny Gunib*, 1905–15 — Library of Congress 2018679939, https://www.loc.gov/item/2018679939/ | LOC: "No known restrictions on publication" |

### Made in code (approved in the target)
- Arena spotlights (Home header, walkout intro) and the prayer sky (sunrise, midday, golden afternoon, sunset, stars and moon) are WebGL fragment shaders in `ufc/ufc.js` (`UFC.SHADERS`), copied from `target/target.js`. They pause off-screen and when the tab is hidden, and stop after a short run with reduced motion.
- The Octagon XP ring, energy gauge, supplement capsules, climb line and check marks are SVG/CSS from the target. No textures, fake metal, fake cloth or carved lettering.

### Fonts
- `ufc/fonts/anton.woff2`: Anton, SIL OFL 1.1 (`ufc/fonts/OFL-Anton.txt`), https://github.com/googlefonts/AntonFont. Titles, names and big numbers.
- `ufc/fonts/saira.woff2`: Saira, SIL OFL 1.1 (`ufc/fonts/OFL-Saira.txt`), https://github.com/Omnibus-Type/Saira. Everything else.
- Archivo and Barlow Condensed were removed.

### Intro sound
Never in the repo. The owner chooses it per device ("Choose intro sound or clip" in Settings); it lives only in IndexedDB `dailyos-ufc-intro` and plays from a `blob:` URL. It is never synced, backed up, precached or uploaded. The localhost review build may read `art-source/ufc/its-time.mp3`.

## Retro — PS2 after dark, December 2026

Ported from the mockup `mockups/retro/` (for looks the mockup wins, for data and features the app wins). Everything that ships in `retro/` is code-drawn: the stage, panels, meters, sky, props and the 3D model's mesh are built at runtime; there are no pictures in the folder.

- `retro/fonts/chakra-{500,600,700}.woff2`: Chakra Petch, SIL OFL 1.1 (`retro/fonts/OFL-ChakraPetch.txt`), https://github.com/m4rc1e/Chakra-Petch. The only face.
- **Ali's character (the Ish pack)**: never in the repo or on the site. His character card, face sheet, the measurements taken from it, his mouth shapes and his voice line are built on his Mac into `art-source/retro/ish-pack.json` (git-ignored) by `mockups/retro/dev/ishpack.cjs`, and imported on each device into IndexedDB `dailyos-retro-ish`. They are never synced, backed up, precached or fetched. Without a pack, Retro shows "No character yet" and skips the intro.
