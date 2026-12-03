# Visual polish brief (Dec 2026)

Goal: a casual visitor who has no business need should still enjoy opening OpenWhere and want to play with it, while the interface stays organized, calm and low in density. Follow `DESIGN.md`, the product wording rules in `docs/chains-spec.md`, and Apple's fluid-interface principles (`~/.claude/skills/apple-design/SKILL.md`).

## Subject and the one memorable thing

The subject is Hong Kong's shopfronts and their signboards over ten years. Spend boldness in one place: **the map itself coming alive** — the whole city glowing with ten years of signboards, and the timeline replaying how they change. Everything around the map (sidebar, cards, controls) gets quieter, not louder.

## What a first-time visitor sees today (problems)

1. 5–10 s of a blank dark rectangle while tiles and data load.
2. It opens at street level in Tsim Sha Tsui, a cloud of pins; no sense of the whole city.
3. The sidebar reads like a manual: an intro paragraph, chips, five tools each with a two-line description, a sources line, the Teams row.
4. The place card lists facts but the signboard history — the one thing no other map has — is not the hero.

## Direction

Map and motion
- First load: never a void. Show the basemap's own background colour with the OpenWhere mark, then let the map materialise (opacity + slight scale settle, about 400 ms, critically damped). Pins arrive in one orchestrated wave from the centre outward (under 600 ms total). Reduced motion: a plain cross-fade.
- City overview: unless the address bar carries a view, open on all of Hong Kong. At city zoom, restaurants render as a soft luminous density (MapLibre heatmap or blurred circles tinted by signboard changes, using the existing pin colour ramp), which resolves into pins as you zoom in. Searching, clicking a district, or zooming moves in with a smooth `flyTo`.
- Timeline playback: while playing, signs first listed in the year bloom briefly (a ring that expands and fades, about 500 ms), signs no longer listed dim; the year counts up. No looping or idle animation. Reduced motion: no bloom, just the state change.
- Pointer feedback: a pin lifts slightly under the pointer; the selected pin keeps a soft halo. Feedback on pointer-down.

Panels
- Home: one short sentence instead of the paragraph; the map legend once (not twice); tools as a quiet list with one short line each; sources move into About. Fewer words everywhere.
- Place card: lead with the signboard history as a stack of name tiles in time order, the current one first and prominent, earlier ones smaller with their years. Key facts (cuisine, typical spend, seats, nearest station) in one compact row; the rest behind a disclosure.
- Motion: panels and sheets enter from where they were triggered and leave the same way; critically damped (no bounce) unless the user flicked a sheet. Buttons respond on press (`:active` scale 0.97). Translucent chrome with `backdrop-filter`, and solid fallbacks under `prefers-reduced-transparency` and `prefers-contrast: more`.
- Type: system font, size-specific tracking (headings slightly negative, small text near 0), tighter leading on large text.

Avoid the generic tells: no uppercase tracked eyebrows, no fade-and-slide on every section, no identical card grid with the same shadow, no gradient washes, no "→" appended to links, no decorative numbering.

## Quality floor

Both languages, light and dark, 1440×900, 390×844 and 360×740; keyboard reachable with visible focus; `prefers-reduced-motion` honoured; no outside network requests; all text through `web/src/i18n/`; build passes; frame rate stays smooth while panning (animate only transform and opacity; MapLibre paint transitions for map layers).
