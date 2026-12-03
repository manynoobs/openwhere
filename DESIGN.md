---
name: OpenWhere
description: Ten years of Hong Kong shop licence records on one calm map, one readable change count per shopfront, and five tools that speak one vocabulary.
colors:
  change-0: "#3FBF6F"
  change-0-ink: "#06331A"
  change-0-dark: "#2E8C55"
  change-1: "#B4D335"
  change-1-ink: "#2C3804"
  change-2: "#FFCE3A"
  change-2-ink: "#4A3500"
  change-3: "#FF8A3A"
  change-3-ink: "#3F1500"
  change-4: "#D92D20"
  change-4-ink: "#FFFFFF"
  map-ground: "#F2F0EB"
  map-building: "#E6E2DA"
  map-park: "#DCEBD3"
  map-water: "#B9D9EE"
  map-road: "#FFFFFF"
  map-highway: "#FFE7A8"
  map-ground-dark: "#1E1F22"
  ink: "#1d1d1f"
  ink-2: "#4b4b52"
  ink-3: "#75757d"
  glass: "rgba(252, 252, 253, 0.84)"
  glass-solid: "#fcfcfd"
  fill: "rgba(118, 118, 128, 0.12)"
  fill-2: "rgba(118, 118, 128, 0.2)"
  line: "rgba(60, 60, 67, 0.14)"
  line-strong: "rgba(60, 60, 67, 0.24)"
  ink-dark: "#f2f2f5"
  glass-dark: "rgba(36, 37, 41, 0.82)"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", \"Noto Sans HK\", \"Microsoft JhengHei\", sans-serif"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  figure:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  year:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", sans-serif"
    fontSize: "17px"
    fontWeight: 600
    fontFeature: "tnum"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", sans-serif"
    fontSize: "15px"
    fontWeight: 600
    letterSpacing: "-0.01em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", \"Noto Sans HK\", \"Microsoft JhengHei\", sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
  body-small:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", sans-serif"
    fontSize: "12.5px"
    fontWeight: 450
    lineHeight: 1.4
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "tnum"
  micro:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Helvetica Neue\", \"PingFang HK\", sans-serif"
    fontSize: "10.5px"
    fontWeight: 400
rounded:
  tag: "6px"
  inner: "8px"
  sm: "9px"
  control: "10px"
  segmented: "11px"
  panel: "14px"
  full: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  glass-panel:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.glass-solid}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "36px"
  icon-button:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "0 12px"
    height: "40px"
  play-button:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.glass-solid}"
    rounded: "{rounded.full}"
    size: "36px"
  segmented:
    backgroundColor: "{colors.glass}"
    rounded: "{rounded.segmented}"
    padding: "3px"
  segmented-option:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.inner}"
    padding: "6px 16px"
  segmented-option-active:
    backgroundColor: "{colors.glass-solid}"
    textColor: "{colors.ink}"
    rounded: "{rounded.inner}"
  search-field:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "40px"
  change-chip-1:
    backgroundColor: "{colors.change-1}"
    textColor: "{colors.change-1-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "22px"
    padding: "0 6px"
  change-chip-4:
    backgroundColor: "{colors.change-4}"
    textColor: "{colors.change-4-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "22px"
    padding: "0 6px"
  tag:
    backgroundColor: "{colors.fill}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.tag}"
    padding: "4px 8px"
  unit-panel:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    width: "400px"
---

# Design System: OpenWhere

## Overview

**Creative North Star: "Apple Maps, Played Straight"**

The map is the screen. A soft, warm-grey basemap fills the viewport edge to edge, and every interface element floats above it as a translucent glass card in the system face, the way a native map app does it. Nothing is invented for its own sake: the world is the category standard for map apps, chosen by the user over rolled directions, with Apple Maps as the craft bar. Its distinctiveness comes from one thing only: a five-step change ramp (green, lime, yellow, orange, red) that is the sole saturated colour on the interface, carried by the map pins, the dots, the legend and the compare sheet. The heat wash keeps its own calmer ramp.

Density is map-app density: compact controls in the corners, a 14px body, one floating panel that slides in beside the live map rather than replacing it. Chrome is neutral ink on frosted white (or frosted graphite in dark mode); controls never borrow the ramp, so colour always means change frequency and nothing else. Motion is smooth and physical, a single long-tail ease used everywhere, with the map itself doing the largest moves (fly-to, heat cross-fade).

The build diverges from the direction contract in one small, deliberate place: the glass is 84% opaque rather than about 80%. The build is the record.

**Key Characteristics:**
- Full-bleed vector basemap (Protomaps extract of OpenStreetMap, served offline from a local PMTiles file), tuned pale so the ramp is the only saturated thing on screen.
- Floating glass surfaces: frosted, hairline-bordered, one soft two-layer shadow, 14px corners.
- System type only (SF Pro / PingFang HK); Chinese and English set side by side.
- One five-step change ramp shared by canvas pins, map dots, pin marks in the interface and the legend; the heat images use a separate grey-to-red ramp.
- Digits always carry the count; colour is never the only cue.
- Light, dark or Match system, chosen in the top-right appearance menu and kept in the browser; the basemap switches with it.

## Colors

A quiet, warm-neutral map and graphite-on-glass chrome, with one five-step ramp holding all of the saturation.

### Primary
The change ramp. Steps are 0, 1, 2, 3 and 4+ store changes since 2016; each fill has its own ink so the digit on it stays readable.
- **Steady Green** (change-0): units with no store change. Drawn smaller so changed units read first, digit kept. On the dark basemap it deepens to **Night Green** (change-0-dark).
- **Lime** (change-1) with deep olive ink: one change.
- **Signal Yellow** (change-2) with brown ink: two changes.
- **Tangerine** (change-3) with dark rust ink: three changes.
- **Alarm Red** (change-4) with white ink: four or more changes.

The heat wash is deliberately separate: pipeline/heat.py writes its own grey, teal, amber, orange, red stops into the data's metadata, and the heat legend gradient reads them from there.

### Secondary
The basemap ground, a Protomaps "light" flavour retuned toward Apple Maps.
- **Warm Paper Ground** (map-ground): land and app background; also the page colour behind the map before tiles load.
- **Stone Building** (map-building): building footprints, a half-step darker than the ground.
- **Pale Park** (map-park): parks and woods, desaturated green.
- **Pale Harbour** (map-water): water, light and low-chroma.
- **White Road** (map-road) on warm grey casings; **Soft Butter Highway** (map-highway) is the only warm accent in the basemap and stays pale.
- **Night Ground** (map-ground-dark): the dark basemap, near-black graphite with blue-black water.

### Neutral
- **Graphite Ink** (ink): primary text, the primary button, the play button, the active switch track. It is also the system's "accent": controls use ink, not colour.
- **Slate Ink** (ink-2): secondary text, inactive segment labels, addresses, English sign names under Chinese.
- **Mist Ink** (ink-3): tertiary text, placeholders, ticks, section headings in the panel, attribution links.
- **Frosted Glass** (glass) over **Glass Solid** (glass-solid): every floating surface; the solid value is the selected segment and the clear-button glyph.
- **Tint Fill / Tint Fill Strong** (fill, fill-2): search field, secondary buttons, tags, row hover, inactive switch track, compare bars.
- **Hairline / Hairline Strong** (line, line-strong): 0.5px borders and dividers on glass.
- **Dark scheme**: ink inverts to near-white (ink-dark) and glass to frosted graphite (glass-dark); every other neutral has a matching dark value in the stylesheet.

### Named Rules
**The One Colour Rule.** The change ramp is the only saturated colour on screen. Chrome is ink on glass; the basemap is pale. If a new control needs emphasis, it gets ink, weight or position, never a hue.

**The Shared Ramp Rule.** Pins, dots, pin marks and the legend read from one ramp definition. A step's colour never changes meaning between surfaces. The heat wash has its own stop list, written by the pipeline into meta.json.

**The Digit Rule.** Every coloured count also shows its number. Colour supports the digit; it never replaces it.

## Typography

**Display Font:** none; the system has no display face.
**Body Font:** system UI stack (-apple-system / SF Pro Text, Helvetica Neue, PingFang HK, Noto Sans HK, Microsoft JhengHei)
**Map Label Font:** Noto Sans glyph sets bundled with the basemap (Regular, Medium, Italic), because map labels need offline glyph files.

**Character:** Native and unadorned. Chinese text sets with zero tracking (see Interface language). Hierarchy comes from size steps of 1 to 4px and from weight (400, 450, 500, 600), never from a second family, uppercase, or tracking.

### Hierarchy
- **Figure** (600, 22px, tabular): the large change chip at the top of the unit panel; the single biggest number in the interface.
- **Headline** (600, 19px, 1.25, slightly tightened): the unit panel's address title.
- **Year** (600, 17px, tabular): the current year in the year bar.
- **Title** (600, 15–16px): app name in the top-left card, compare sheet title, popover titles; the search input sits at 15px regular.
- **Body** (400, 14px, 1.4): default text; sign names in the history step to 14.5px semibold.
- **Body Small** (400–500, 13–13.5px): addresses, filter options, toggles, About copy.
- **Caption** (450, 12.5px): secondary lines, timeline years, result subtitles, tooltips; usually Mist Ink.
- **Label** (600, 12px, line-height 1, tabular): the digits in change chips; 11–11.5px for count bubbles and the "Listed now" tag.
- **Micro** (400, 10.5px): year ticks and map attribution.

### Named Rules
**The System Face Rule.** All interface text is the platform's own UI face. No webfonts, no display face, no letter-spaced uppercase in the chrome.

**The Tabular Count Rule.** Every number that can change (counts, years, chips) uses tabular figures so it does not jitter while the year plays.

## Layout

One full-bleed map with floating glass, on a 12px outer gutter (plus safe-area insets).

- **Sidebar** (left, 360px, full height): logo and search on top, then exactly one view: **Home** (one sentence on what the map shows, example shops and a brand, *Explore* chips that switch map layers, each with its count, *Tools* as a quiet list of icon, title and one short line, and the Teams row at the foot; the pin explanation lives in the legend and the sources in About) or **one tool** under a title bar with a back chevron. Search results replace the view while they show. Tools live in `web/src/tools/<id>/` and are listed in `tools/index.ts`.
- **Map controls** (top right, 8px apart): Shops | Shop lifespan, Filters, appearance (Light, Dark, Match system), About. Nothing else.
- **Map foot** (bottom, between sidebar and right edge): the compact legend, the year bar (up to 560px, centred, hidden in Shop lifespan mode) and the Compare button.
- **Detail panel** (right, 400px): one shopfront or one place. One thing opens at a time.

When the panel opens, the map stays live and everything on the right yields: top-right controls, the map foot and the attribution move left by the panel width plus 24px. The attribution is a small glass label on the bottom strip, kept to the open part of the map (it wraps there); the map foot and the compare sheet stand on it, whatever its height. Below 1240px the legend steps aside and the controls stack; below 1080px the map foot hides while the panel is open. Fly-to and fit pad the map by the sidebar and panel so targets land in the open part.

Spacing runs on 4 / 8 / 12 / 16 / 24px. Panels pad at 16px, popovers at 16px, cards at 12px; gaps inside controls are 8px.

At 720px and below (phone), the sidebar becomes a bottom sheet with three detents (peek shows the search field, half, full, leaving the control row visible); the control row runs across the top with icon-only buttons, the legend sits under it as one compact row, and the year bar rides above the sheet's lowest stop. The detail panel is a second sheet over it, 62% tall, draggable to 90% or flicked down to close. The compare sheet always rises from the bottom, spanning the width between gutters. Filters and About open across the whole control row and down to the sheets, which step to their lowest rest on the spring while one is open and return to where they were when it closes (unless the person grabbed a sheet to close it); the panel scrolls inside itself, and the legend and year bar step out of its way. A sheet still moving can be caught anywhere on it.

**The Map Stays Live Rule.** Nothing covers the map edge to edge except the compare sheet the user explicitly opens. Detail opens beside the map, and the controls move out of its way rather than under it.

## Elevation & Depth

Depth is one floating layer over the map, made by translucency, blur and a single soft shadow, Apple Maps style. Every floating card uses the same frosted treatment (22px backdrop blur with 180% saturation, 0.5px hairline border) and the same two-layer ambient shadow, deeper in dark mode. Inside a card, depth is tonal: tint fills and a raised white segment, not further shadows. On the map, badges carry their own small soft shadow and a 1.5px white keyline so they separate from the basemap and from each other.

### Shadow Vocabulary
- **Float** (`0 6px 28px rgba(15,20,30,0.14), 0 1px 3px rgba(15,20,30,0.08)`; dark `0 6px 28px rgba(0,0,0,0.45), 0 1px 3px rgba(0,0,0,0.3)`): every glass surface.
- **Raised segment** (`0 1px 4px rgba(0,0,0,0.14)`; 3px blur variant in filter segments): the selected option in a segmented control.
- **Switch knob** (`0 1px 3px rgba(0,0,0,0.25)`): the white thumb of a toggle.
- **Badge** (canvas shadow, `rgba(20,20,30,0.28)`, 3px blur, 1px down): map badges only.

### Named Rules
**The One Float Rule.** There is one elevation for chrome. Popovers, panels, tooltips, sheets and buttons all use Float; nothing stacks a second, heavier shadow.

## Shapes

Soft, continuous rounding throughout, scaled to the element: 14px for floating cards and the panel, 10–11px for fields, buttons and the segmented track, 8–9px for nested options and rows, 6px for tags, and full circles for badges, chips, the play button, the close button and switch thumbs. Borders are 0.5px hairlines; strokes inside the map are white keylines. Icons are a small authored SVG set on a 20px grid with 1.6px round-capped strokes, drawn to sit beside SF Symbols weight.

Unit markers have two forms, used consistently across map, chip and legend: **filled** (listed now) and **hollow** (white centre with a ramp-coloured ring: no licence listed now).

## Components

### Buttons
Quiet and native; ink carries emphasis.
- **Shape:** gently rounded (10px), 36px tall.
- **Primary:** Graphite Ink fill with white text, semibold, 16px side padding ("Pin to compare").
- **Secondary:** Tint Fill with ink text.
- **Icon button:** a 40px glass card (14px radius), icon plus label at weight 500, or 40px square for icon only; a small ink count bubble shows active filters.
- **Play:** a 36px ink circle with a white play or pause glyph.
- **Close:** a 30px Tint Fill circle with a Slate Ink cross.
- **Disabled:** 50% opacity. **Focus:** a 3px soft ink outline (35% ink in light, 45% in dark) offset by 1px, everywhere.

### Segmented Control
- **Style:** glass track (11px radius, 3px inset); options are text at weight 500 in Slate Ink.
- **Active:** Glass Solid pill (8px radius) with the raised-segment shadow and full ink; background, colour and shadow ease over 200ms.
- **Filter variant:** a Tint Fill track (9px) inside popovers with equal-width 13px options.

### Change Chip (signature)
The pin mark: the map pin drawn as inline SVG, reused in the legend, search results, hover card, compare rows and the panel header, so a count looks the same wherever it appears.
- **Style:** white outer pin with a soft drop shadow, ramp-filled inner pin, bold digit in the step's ink.
- **Hollow:** white inner pin with a 2px ring in the step colour (no licence listed now).
- **Sizes:** 20px in search, 22px in the legend and hover card, 26px in compare, 40px in the panel header.

### Map Badges (signature)
Drawn on canvas in the system font at 2× or higher and registered as map images, so they render like native pins without glyph files.
- Apple Maps–style pin, chosen by the user from four rendered concepts (disc, pin, ring, tile): 24px head with a 7px tail whose tip sits on the shopfront (icon-anchor bottom), white outer pin, ramp-filled inner pin with a slight top-to-bottom tonal shift, soft shadow, bold 13px digit. Zero keeps its digit and is drawn smaller.
- Below zoom 15.7 units are coloured dots (no-change dots smaller); badges fade in over half a zoom level above it and dots stay underneath. Below the dots, at city zoom, see City Glow.
- Badges never overlap: the unit with more changes places first, so a hidden neighbour still shows as its dot.
- Hover lifts the pin under the pointer slightly, a copy drawn in the DOM and moved by transform with a soft contact shadow at the shopfront. Pointer-down presses it; a click rises it to the selection size (1.3×) above all others, and the selected pin keeps a soft halo.
- While the year bar plays, one ring blooms from each sign first listed in the year shown (520ms, ease-out cubic; radius and width follow zoom, and it is quieter at city zoom). Reduced motion: no bloom.

### City Glow (signature)
At city zoom a shop is a soft glow: one blurred disc in its change colour, the changed shops brighter and the quiet ones a faint haze, so the churn reads first. Between about zoom 12.4 and 13.7 the glow cross-fades into the dots, and the dots in turn into badges at 15.7, so there is never a moment with neither. Unless the address names a shop or a tool, the map opens on all of Hong Kong. A brand search keeps its dots at every zoom, and Shop lifespan drops the glow. The glow sits under the basemap's labels, and the basemap names towns only at city zoom (villages from street level).

### Map Load (signature)
Never a blank rectangle. First load shows the basemap's own ground colour with the OpenWhere mark, centred in the open part of the map. The veil lifts once the basemap has drawn (or after 4 s at most), the map settles in with a slight scale (1.025 to 1, 520ms ease), and the shops arrive in one wave from the centre of the open map outward, nearest first, each fading in over 180ms in three steps (about half a second in all). Reduced motion: the veil cross-fades and the map does not scale.

### Shop Lifespan Wash (signature)
One RGBA image generated by the data pipeline: the distance-weighted share of new shops still listed three years after opening, red (short-lived) through orange, yellow and lime to green (lasting), the pin colours read as stability. Colour fades toward white as the estimate rests on fewer shops (15 down to 3), so paleness means "less data", and nothing is drawn more than about 45 m from a shop. It sits under the basemap labels. Switching to Shop lifespan cross-fades it in over 450ms while pins fade to small dots; the legend shows the gradient with its percentage ends and "Paler colour = fewer shops to go on".

### Places (Explore chips)
One chip per category from `places/index.json` (falling back to the kinds in `facilities.geojson`), each with its count in Mist Ink: Restaurants, Food shops, Convenience stores, Supermarkets and Pharmacies first, the rest behind "N more"; a chip loads its category file the first time it is switched on. Food shops draw each kind with its own glyph (bakery, siu mei, frozen confection, fresh provisions, food factory, canteen) in the one category hue. Each category has one quiet hue kept clear of the green-to-red ramp (blues, violets, magentas, cyan, taupe, slate), shown as the chip's dot: small dots at district zoom, an 18px hue disc with a white glyph from zoom 15.6, and names from 16.6 in the interface language. Chinese labels use the first available Chinese name, English name or brand. English labels use the brand or English name. MapLibre draws Chinese ideographs using the device font. All labels sit under the shop pins. A click opens the place card (names in Chinese and English, kind, brand, address, restaurants within 100 m, source and date, Check this spot).

### Site Check
The first tool in the sidebar (`tools/site/`). Cuisine select and a 50–500 m radius slider, then the headline figure (shops listed now in the radius) with one note giving the count around a typical restaurant in the district, Save and Print, then three groups: *Nearest* (four pin-mark rows, "Show all"), *Around this spot* (facts) and *My brand*; Chains nearby, Shops and services, Rent nearby (its median in the summary) and prices sit behind disclosures. On the map: a dashed ink circle with a faint fill and an ink centre dot; same-cuisine competitors always show their pin on top, other shops inside the circle fade to 45% and shops outside to 15%.

### Teams Sheet
Opened from a locked feature, or from Home's last row ("OpenWhere for teams ›", or "Teams is unlocked on this device" with Lock). A 440px solid glass card centred over a dimmed map (a bottom sheet edge to edge on a phone) that rises 56px on the house spring while it fades in, and leaves the same way; Escape, the close button and the scrim close it, focus moves to its title, stays inside and returns to what opened it. Under reduced motion it cross-fades. Top to bottom: title, one sentence on who Teams is for, "What Teams adds" as the questions it answers grouped by tool (the one the visitor came from on Tint Fill), then a footer that stays in view: "Enter access code" (a 40px Tint Fill field and an ink Unlock button; a wrong code gets one plain sentence under the field, no shake), and "Ask for access" with the contact from plans.json once one is set. Unlocked, the footer reads "Teams is unlocked on this device." with Done and Lock. No prices.

### Logo
A map pin (where) whose head holds a shop awning (open): ink pin, white shopfront, green awning in the step-0 green, wordmark "Open" bold and "Where" regular in the system face. Files in docs/brand.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** Frosted Glass with blur; Float shadow; 0.5px hairline.
- **Internal Padding:** 12px (legend, search card) to 16px (panel, popovers, About).
- **Popovers:** open from their button with a 220ms scale-and-drop (from 96%, 4px up), anchored top right, and close by shrinking back into it (160ms, then unmounted; the About panel the same).

### Motion
Surfaces enter from what opened them and leave the same way. Popovers and About shrink back into their button; the compare sheet sinks and fades; leaving surfaces are inert, so nothing closing can take a click or focus. Sheets move on the house spring. Buttons scale to 0.96 while pressed (rows 0.985, segments 0.97). Under `prefers-reduced-motion`, nothing travels or scales: surfaces cross-fade (140ms in, 120ms out), press scaling is off, and the map veil cross-fades. Map motion is described under Map Badges and Map Load.

### Inputs / Fields
- **Search:** a 40px Tint Fill field (10px radius) with a Mist Ink magnifier, 15px text and Mist Ink placeholder; an 18px round clear button appears when there is text. Results list below a hairline, rows highlight with Tint Fill on hover or keyboard selection.
- **Switch:** 38 × 23px track in Tint Fill Strong, white thumb; on is ink, the thumb travels over 220ms.
- **Year slider:** the native range input in Slate Ink, with tabular year ticks every second year beneath.

### Shop Card
The 400px glass panel slides in from the right as the map flies to the shop and its pin lifts, as one motion. It leads with the signboard history, the one thing no other map shows. Top: the change count with its pin mark, then the sign listed now as the card's largest name, on a tinted tile with the month it was first listed. Below it, earlier signs follow as smaller tiles with their years, the first four shown and "Show all" for the rest (two on a phone), each with the gap before it where one applies. Then, in order: for a chain, "Part of 〈brand〉 · 105 branches ›", which opens Brands; the address in English and Chinese in Mist Ink; one row of facts (cuisine, from OpenRice or a name-based guess marked as such, price per person, outside seating, nearest MTR exit), with 12px Mist Ink labels over 16px semibold values. Actions: Check this spot (ink), Save (to the shortlist) and Pin (to compare histories). Behind a "More" disclosure sit how long the shop has been here, its station area (a link that opens Areas) and rent nearby; the licence records (full kitchen or light refreshment, and the FEHD liquor licence line where the unit is on it) sit behind their own disclosure.

The place card follows the same frame: kind with its category dot, names, address, brand with "1,179 7-Eleven stores on the map" and a Show all button that draws them in the category hue, restaurants within 100 m, Check this spot, source and date.

### Compare Sheet
A bottom sheet rising over 320ms and leaving by sinking 16px and fading (200ms, then unmounted), up to 1120px wide, holding up to three pinned units as lanes on one 2016–2026 axis: a 248px identity column (pin mark, street line, floor and area), a 14px track with separated rounded bands per sign (the current one in ink), ramp-coloured dots at each store change, dashed gaps with no licence, sign names on two staggered lines under the track, one line of facts about the history, and a second about the site (price per person, MTR distance, local 3-year survival, same-cuisine shops within 200 m). Empty slots show a dashed pin with an invitation to pin another.

## Tool Vocabulary

The five tools are built from one set of pieces (`web/src/tools/common.tsx`, styled in `web/src/tools/tools.css`). A tool's own stylesheet holds only what is genuinely its own: the Areas table, the Brands comparison hues and branch table, the Site check place rows, the New and gone markers, the Compare sheet. If two tools mean the same thing, they use the same piece.

- **Title** (`Title`): what the tool is showing. 21px semibold, Chinese first with English beside or under it in Slate Ink; up to two quiet lines (cuisine group, "Station area · Wan Chai").
- **Sub-navigation** (`.t-up`): "‹ All station areas", 13px Slate Ink, above the title. The title bar's back chevron always returns to Home.
- **Headline figure** (`Figure`): one 34px semibold tabular number, a 15px semibold label beside it and one 12.5px Mist Ink line under the label. Every tool opens with exactly one.
- **Group** (`Group`): a hairline above, a 13px semibold Mist Ink heading, 16px above and 12px inside. A tool's first screen (1440×900, or the phone's half sheet) is the headline and at most three groups.
- **Disclosure** (`Disclosure`, `HowCounted`): a full-width 44px row, 14px semibold Graphite Ink label, an optional Mist Ink figure on the right (the rent median, a count), a chevron that turns 90° on open. Everything past the first three groups sits behind one. Every tool ends with exactly one "How this is counted", a bulleted list of sources, dates and definitions; nothing it says is repeated above it.
- **Row** (`.t-rows` / `.t-row`): every list item in every tool. Full-width button, at least 44px tall, 8px padding, 9px corners, hairline separators inset 8px that disappear around a hovered or current row, Tint Fill on hover and for the open item. Main text 14px weight 500 (`b`), a second line 12.5px Slate Ink (`small`), a meta line 12px Mist Ink (`.t-row-meta`), a figure on the right (`.t-row-end`). Presses to 0.985 with Tint Fill Strong on pointer-down.
- **Share bars** (`ShareBars`): a row with label, figure and a 3px ink bar at 55% under it, for "where it is", cuisine mix and chains here.
- **Facts** (`.t-facts`): label left in Slate Ink, figure right in semibold, hairline between; a second line under the figure in Mist Ink.
- **Show more** (`ShowMore`): "Show all 156" and "Show fewer", an underlined 13px text button under the list. No other wording.
- **Note** (`Note`): 12px Mist Ink, 1.45 leading, under the figure or chart it explains. One note per figure at most; definitions go to "How this is counted".
- **Empty** (`Empty`): 13px Slate Ink sentence for nothing to show ("No branch listed now here."). An unknown value inside a sentence or table is "No data" in Mist Ink (`NoData`), never zero or a dash.
- **Segmented control** (`.fseg.t-seg`): the Filters popover's segmented control; counts sit after the label in Mist Ink without brackets ("Listed now 105").
- **Pickers** (`Pick`): a native select only as wide as its value. `inline` inside a sentence ("Showing [restaurants listed now] and [first listed, 12 months]"), `chip` in a filter row (32px, hairline, Tint Fill when not the default). Brand pickers are one component everywhere (`BrandSearch`): a search field with a keyboard-navigable list.
- **Search field** (`SearchField`, `.t-search`): the sidebar search's look, 40px (36px compact), Escape clears.
- **Actions** (`.t-actions`): 32px secondary buttons in a wrapping row at the end of what they act on.
- **Locked** (`Locked`, `TeamsMark`): a feature outside the visitor's plan. It stands where the feature would be, in the disclosure row's rhythm: hairline above, the feature's heading (14px semibold Graphite Ink), one 12.5px Mist Ink sentence saying what it answers, and on the right a quiet "Teams" label (12.5px weight 500, Mist Ink) with an 12px lock glyph. A tap opens the Teams sheet with that question marked. No blurred or invented figures, no colour, no "upgrade" wording. Inside a button (Print, Save when the free shortlist is full) a 16px lock stands where the button's icon would be, and the button opens the Teams sheet; a locked sort header in Areas carries a 10px lock. When the plan includes the feature, the real one shows in its place.
- **Charts** (`charts.tsx`): ink only, first listed solid above the axis, no longer listed hollow below it. With many columns the chosen one is read out in a fixed line above the chart and the ticks beside it step aside. Net change for the last three years is a small table (`NetTable`) with Hong Kong's row in Mist Ink.

### Tools and the map
A tool's highlighted shops are drawn whatever Filters and the Restaurants chip say; Filters keep applying to the other shops, and while a tool draws its own set the Filters popover says so in one line at the top. The year bar and legend stay. Opening a shop never changes a filter: the open shop is always drawn, lifted above the rest. On a phone, fitting the map to a tool's set pads for the sheet's height, including the detent it is moving to.

### Wording
"Listed", "first listed", "no longer listed", "sign", "branch", "No data". Never closed, failed, vacant, operator, tenant, best, score or a verdict such as "more than usual"; comparisons name what they compare with ("24% across Hong Kong", "around a typical restaurant in Yau Tsim: 131").

## Interface language

The interface speaks Traditional Chinese (Hong Kong) or English. Chinese is chosen when any of the browser's languages is `zh*`, English otherwise; the "中 | EN" segmented control in the top-right group, beside Appearance, switches it and the choice is kept in this browser. Links stay language-neutral. `<html lang>` is `zh-Hant-HK` or `en`, and the page title and description follow. Every interface string lives in `web/src/i18n/en.ts` and `zh.ts` (same keys, checked by TypeScript); names that come from the data (categories, kinds, districts, stations, sources) have their Chinese in `web/src/i18n/labels.ts`. `web/scripts/check-i18n.mjs`, run by the build, fails on interface text written into a component.

**Register.** Hong Kong written Chinese (書面語) in Traditional characters, the register of a well-edited Hong Kong app: short, plain, no Cantonese particles (嘅、咗、喺), no Mainland terms (门店、信息、数据), no translationese. Full-width punctuation (，。：；「」（）) and half-width figures; a space between Chinese and Latin letters or figures ("105 間分店", "120 米", "2016 年至今"), none inside a date ("2026年11月", "2026年11月24日"). Shop names and addresses are records and are never translated; when the interface is Chinese they show Chinese first.

**The record-only rules hold in Chinese.** A sign is 在列, 首次列出 or 不再列出. Never 結業, 倒閉, 執笠, 空置, 經營者, 租客; never 評分, 推薦, 最佳, 預測. Unknown is 沒有資料.

### Glossary

One term per concept, used everywhere without exception.

| English | 中文 |
| --- | --- |
| OpenWhere | OpenWhere (not translated) |
| listed / listed now | 在列 / 現時在列 |
| first listed | 首次列出 |
| last listed | 最後列出 |
| no longer listed | 不再列出 |
| no licence listed now | 現時沒有牌照在列 |
| sign | 招牌 |
| sign history | 招牌紀錄 |
| store change(s) | 更換招牌 ("3 store changes" 更換招牌 3 次) |
| Store changes since 2016 | 2016 年至今更換招牌次數 |
| shopfront (a unit on the map) | 舖位 |
| shop (a business under a sign) | 店舖 |
| restaurant | 食肆 |
| restaurants listed now | 現時在列食肆 |
| street level / upstairs / all floors | 地舖 / 樓上 / 所有樓層 |
| licence / licence list / licence records | 牌照 / 牌照名單 / 牌照紀錄 |
| general restaurant / light refreshment / marine restaurant | 普通食肆 / 小食食肆 / 水上食肆 |
| provisional licence | 暫准牌照 |
| liquor licence | 酒牌 |
| outside seating | 露天座位 |
| brand | 品牌 |
| chain | 連鎖品牌 |
| branch | 分店 |
| chain share | 連鎖佔比 |
| cuisine | 菜式 |
| price per person | 人均消費 |
| district | 地區 |
| station area | 車站一帶 (旺角站一帶) |
| across Hong Kong (a comparison) | 全港 ("24% across Hong Kong" 全港為 24%) |
| nearest MTR exit | 最近港鐵站出口 |
| rent | 租金 |
| median | 中位數 |
| lease (recorded) | 租約 ("from 7 leases" 根據 7 宗租約) |
| asking rent | 叫價租金 |
| per sq ft / sq ft | 每呎 / 平方呎 |
| no longer listed within three years | 三年內不再列出 |
| distance | 距離 (straight-line 直線距離) |
| Shops (map mode) | 舖位 |
| Shop lifespan (map mode) | 招牌存續 |
| Explore / Tools | 探索 / 工具 |
| Site check | 選址查看 |
| Brands | 品牌 |
| Areas | 地區比較 |
| New and gone | 新舊招牌 |
| Shortlist | 候選名單 |
| Save to shortlist | 加入候選名單 |
| Compare / Pin (to compare) | 比較 / 加入比較 |
| My brand | 我的品牌 |
| Where it is not | 沒有分店的地方 |
| Chains nearby | 附近的連鎖品牌 |
| Shops and services nearby | 附近的商店及服務 |
| Rent nearby | 附近租金 |
| Check this spot | 查看這個地點 |
| Filters / Reset | 篩選 / 重設 |
| Appearance: Light, Dark, Match system | 外觀：淺色、深色、跟隨系統 |
| About | 關於 |
| How this is counted | 計算方法 |
| Show all 156 / Show fewer | 顯示全部 156 項 / 顯示較少 |
| No data | 沒有資料 |
| Print / Export CSV | 列印 / 匯出 CSV |
| Free / Teams (plans) | 免費版 / 團隊版 |
| access code / Unlock | 存取碼 / 解鎖 |
| Name not on record | 紀錄上沒有名稱 |
| Loading… | 載入中… |
| Save / Saved (shop card) | 儲存 / 已儲存 |
| Surroundings · Stability · Cost · Access · Anchors (Compare groups) | 周邊 · 招牌變動 · 租金 · 交通 · 商店及服務 |
| Network by year / Change by year / Net change | 分店網絡逐年變化 / 逐年變化 / 淨變化 |
| Where it is / What is here / Chains here | 分店分佈 / 菜式分佈 / 區內連鎖品牌 |
| median stay (of branches no longer listed) | 在列時間中位數 |
| same cuisine group | 同類菜式 |
| typical price per person | 常見人均消費 |
| Also without | 同時沒有 |
| a small sample | 樣本較少 |
| area average (rent) | 地區平均 |
| asking listings | 放盤 |
| provisional (figure) | 臨時數字 |
| Chains only | 只顯示連鎖品牌 |
| approval paper | 審批文件 |
| Lock / Ask for access | 上鎖 / 申請使用 |
| Centaline Commercial / Rating and Valuation Department | 中原工商舖 / 差餉物業估價署 |

Cuisine groups, licence types and price bands are in `en.ts` / `zh.ts` (`cuisine.*`, `licence.*`) and `labels.ts`; categories, kinds, districts, MTR stations and exits ("油麻地站 A1 出口") in `labels.ts`.

**Chinese typography.** The size-specific negative tracking on Latin headings and figures is zero when the interface is Chinese (`html:lang(zh)`), headings get a little more leading, and weights stay at 400/500/600 (PingFang HK has no 450). Chart ticks keep "’16" for years and use "11月" for months.

## Do's and Don'ts

### Do:
- **Do** take every hue that means "change" on pins and controls from the five-step ramp; the heat wash keeps its own stops from meta.json.
- **Do** show the digit with every coloured count, in tabular figures.
- **Do** float new chrome as a glass card: Frosted Glass, 22px blur at 180% saturation, 0.5px hairline, Float shadow, 14px radius.
- **Do** emphasise controls with Graphite Ink (or near-white in dark mode), weight and placement.
- **Do** move anything a person can grab or that slides (sidebar Home and tool views, bottom sheets, the detail panel) on the spring in `motion/spring.ts`: critically damped by default, started from the current value, velocity carried through a re-target, a little overshoot only after a flick. Sheets track the finger 1:1 from the grab point, project the release velocity (`project()`, 0.995) to choose a detent and rubber-band past the ends; enter and exit follow one path.
- **Do** give feedback on pointer-down: every button scales to 0.96 (wide rows 0.985 with a darker fill) instantly and eases back on release.
- **Do** use the one ease (`cubic-bezier(0.22, 1, 0.36, 1)`) for state changes: 200ms for state, 220ms for popovers, 450ms for map paint cross-fades, 900ms for fly-to. Under reduced motion springs jump and a short cross-fade stands in; reduced transparency makes glass solid; more contrast firms hairlines and secondary ink.
- **Do** keep the basemap pale and low-chroma so the ramp stays the loudest thing on screen; swap the zero step to Receding Slate on the dark map.
- **Do** set Chinese and English side by side, Chinese first for sign names.
- **Do** keep map labels above the heat wash.

### Don't:
- **Don't** colour buttons, toggles, links or selection states with a ramp step or any other hue.
- **Don't** add a second typeface, a display face, or uppercase tracked labels to the interface chrome.
- **Don't** wrap the map in sidebars of charts or KPI tiles; detail opens beside the live map.
- **Don't** stack shadows or give one floating surface more elevation than another.
- **Don't** use glyph or emoji icons; extend the authored 20px SVG set at 1.6px stroke.
- **Don't** let badges overlap; resolve collisions by placing the higher count first.
