# UI comparison report (against `peak/reference/UI_Reference_Pack.pdf`)

Method: each reference screenshot was downloaded and inspected at full size; the HUD was rebuilt on a 1920x1080 grid (`--u` in
`index.html`) so it scales with the window; our build was screenshotted at 1920x1080 and compared by eye. All artwork (icons,
backpack, item models) is our own; no logos, lettering or assets from the references are used.

## Done (priority 1 and 2: gameplay HUD, slots, contextual prompts)
| Element | Reference | Ours |
|---|---|---|
| Stamina bar | bottom-left, thin cream outline, green fill, hatched orange bites with small icons above | same position and size; hatched bites per affliction with own icons |
| Reserve bar | lime bar with a bolt, just below | same, bolt icon, lime fill, shows reserve stamina |
| Item slots | 3 square slots bottom-right, chosen one larger and cream-filled, number badges under, name above chosen slot | same; name wraps over the chosen slot |
| Backpack slot | character/pack silhouette, diamond count badge, greyed when absent | own backpack art, diamond shows items stored, greyed when not worn |
| Action list | right edge, hand-lettered lines with key caps: heal injuries [mouse], drop [Q], throw [Q] hold | same, driven by the held item; Q tap drops, Q hold throws |
| Look-at prompt | big stroked name, then [E] and a lowercase action | same ("LUGGAGE / E open") |
| Centre of screen | kept clear | a single small dot |
| Arms | thick orange sausage arms | thick orange arms, our own shapes |

## Not done yet (be clear about these)
- Main menu: DONE as a 3D signpost (hover yellow, click), rough title, countdown tag and note. The reference's exact lettering and logos are not copied.
- Airport invite kiosk and lobby (needs multiplayer, which is not built).
- Controls screen with key icons and rebinding (priority 4); the pause menu has sliders only.
- Accolades: strip of round colourful badges with a Back control. The reference link returned 404, so this is our own restrained approximation.
- Passport / cosmetics screen and customisable character.
- World render style: pass one applied (outlines at silhouettes, teal shadows, smooth painted shapes, moss, clouds). Still missing: halftone detail on items,
  brush-stroke rock textures, and PEAK's larger broad-leaf jungle plants.
- Typeface: the references use a hand-drawn rounded face; we use Fredoka (bundled, free). Close in feel, not identical.

## Assumptions (not visible in the references)
- The lime bolt bar is treated as reserve stamina; the screenshots show it full in normal play, which we do not reproduce.
- Icons above the bites are our own simple glyphs (heart, apple-like blob, snowflake, flame, drop, z, weight).
- Orange "uses" tick above a slot is shown only for multi-use items.
