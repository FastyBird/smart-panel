# Admin UI design specification

> **Status:** implemented. Approved on 2026-11-19 after three design rounds; every screen and plugin was moved onto it
> by 2026-12-04, and the lint rules are errors everywhere. The work is tracked in
> [`tasks/epics/EPIC-ADMIN-UI-REDESIGN.md`](../tasks/epics/EPIC-ADMIN-UI-REDESIGN.md).
>
> **Scope:** the Vue admin app (`apps/admin/`) and every admin plugin. The wall display app has its own spec,
> [`display-app-design-spec.md`](display-app-design-spec.md).
>
> **Sources:** the design canvas (about 170 boards on 14 pages: foundations, components, plugin slot frames,
> 10 page templates and every screen at desktop, dark, tablet, wide and phone) and the designer's implementation
> handoff. Both are claude.ai artifacts shared with maintainers:
> [design canvas](https://claude.ai/artifact/YKSBrWoQ2Xq7KMfaFWPRBP),
> [implementation handoff](https://claude.ai/artifact/FJwhyVns5dZmyqxECU7aWJ). This file is the repo copy of the
> handoff and is authoritative when they differ.
>
> **Theme files:** the approved theme lives in the admin app and is the source for every token:
> [`base.scss`](../apps/admin/src/assets/styles/base.scss) and [`dark.scss`](../apps/admin/src/assets/styles/dark.scss)
> in `apps/admin/src/assets/styles/`, and [`uno.theme.ts`](../apps/admin/uno.theme.ts) (used by `uno.config.ts`).

## How to use this spec

- Read it before any change to an admin screen, shared component, plugin form or style.
- It **overrides** layout, colour, spacing and component choices in older documents: the "Admin" sections of
  `docs/superpowers/specs/*`, `docs/superpowers/plans/*`, `docs/admin-devices-architecture.md` and feature task
  files. Those stay valid for behaviour, data and API contracts.
- A screen not yet migrated may still look different. New work follows this spec; changes to an old screen move it
  onto its template when practical.
- [`admin-ui-screens-and-plugins.md`](admin-ui-screens-and-plugins.md) inventories what each screen and plugin
  shows today. Use it to check that a migrated screen keeps all its content.

## 1. Principles

- **Element Plus stays.** The redesign changes the theme, twelve shared wrapper components (plus two for plugins)
  and the page composition of every module. No new UI kit.
- **Brand red is an accent only.** `#d9230f` stays on the logo block, the active sidebar marker and auth screens.
  `--el-color-primary` is blue `#2563c9`. Red on screen always means danger.
- **One palette.** Colours are defined once in `base.scss` and `dark.scss`; UnoCSS reads the same CSS variables.
  No `gray-*` utilities and no hex values in `.vue` files.
- **Flat surfaces.** Cards and tables never get a shadow. Shadows are for overlays and sticky footers only.
- **One button width.** Buttons use Element Plus 2.13.5 default padding (20 / 16 / 12 px) at three heights
  (40 / 32 / 24 px). The old 50 px override and every `px-4!` on buttons go.
- **Every routed screen has a page header** on desktop and the dark app bar on phone. Breadcrumbs live only in the
  top bar.
- **Plugins draw only inside slots.** The host renders identity, status and the Save footer; plugins render form
  sections (section 7).

## 2. Theme tokens

Element Plus variables carry almost everything; `--fb-*` tokens cover the rest. Light values live in `base.scss`
(the `$colors` map and `:root`), dark values in `dark.scss` under `html.dark`. Every pair meets WCAG AA for its use.

| Role | Variable | Light | Dark |
| --- | --- | --- | --- |
| Primary (actions, focus, switches) | `--el-color-primary` | `#2563c9` | `#3570d8` |
| Primary as text (links, active tab) | `--fb-primary-text` | `#2563c9` | `#8ab4f8` |
| Success | `--el-color-success` | `#2a7530` | `#2a7530` (text `#6cc070`) |
| Warning | `--el-color-warning` | `#a35600` | `#a35600` (text `#f0a742`) |
| Danger / error | `--el-color-danger`, `--el-color-error` | `#c62828` | `#c62828` (text `#f2706b`) |
| Info / neutral | `--el-color-info` | `#5b6675` | `#5b6675` (text `#a3acb9`) |
| Text primary | `--el-text-color-primary` | `#1b1f26` | `#e9eaec` |
| Text regular | `--el-text-color-regular` | `#343a45` | `#cfd2d6` |
| Text secondary | `--el-text-color-secondary` | `#5b6270` | `#a2a7af` |
| Text muted (captions) | `--fb-text-muted` | `#646b77` | `#959ba4` |
| Placeholder / hint | `--el-text-color-placeholder` | `#707682` | `#8a9099` |
| Disabled (exempt from AA) | `--el-text-color-disabled` | `#8b919b` | `#6b7079` |
| Page background | `--el-bg-color-page` | `#f3f4f6` | `#121315` |
| Surface (cards, tables) | `--el-bg-color` | `#ffffff` | `#1b1c1f` |
| Overlay (popover, dialog) | `--el-bg-color-overlay` | `#ffffff` | `#232428` |
| Fill light (table head, read-only) | `--el-fill-color-light` | `#f6f7f9` | `#222327` |
| Fill (hover, segmented track) | `--el-fill-color` | `#eceef1` | `#2a2b30` |
| Border | `--el-border-color` | `#dcdfe5` | `#33353a` |
| Border light (cards, rows) | `--el-border-color-light` | `#e8eaee` | `#2a2c30` |
| Brand | `--fb-brand` | `#d9230f` | `#d9230f` |
| Sidebar / phone app bar | `--fb-sidebar-bg` | `#1b1c1f` | `#0e0f10` |
| Sidebar text | `--fb-sidebar-text` | `#a1a3aa` | `#9a9ca3` |
| Sidebar active item | `--fb-sidebar-active-bg` | `#2b2c31` | `#1e1f22` |

**Contrast floor.** Every text token reaches 4.5:1 on every surface it sits on in its theme: the surface, the
page, the overlay, fill and fill light, and the status soft colours. Muted text is 4.6:1 at its lowest in light
(on fill) and 4.8:1 in dark (on fill dark). Placeholder text is meant for inputs, so it reaches 4.5:1 on the
surface and the overlay only. Disabled text is exempt and stays lighter than placeholder text. Never fade text
with `opacity`: a faded card or row drops its text below the floor, so show the state with a tag or a fill instead.

**Status colours in dark mode.** Filled controls (buttons, badges, the filled critical tag) keep the base colour with
white text. Anything that draws a status colour as text on a dark surface uses the lighter `--fb-status-*-text`
shade: soft tags, alerts and their descriptions, messages, links, and plain, text and link buttons. This covers
primary as well as success, warning, danger and info, and `el-text` of every type. Element Plus parts that
draw primary as text (checked radio and checkbox labels, the selected option, hovered dropdown items, the current
page) use `--fb-primary-text` in dark mode. Element Plus names red `danger` on tags, buttons and links
but `error` on alerts and messages, so `dark.scss` loops over the two name sets separately. Element Plus's
automatic `--el-color-*-light-*` mixes stay untouched and only drive backgrounds and borders.

**Status soft colours** (`--fb-status-{ok,warn,danger,info,primary}-{text,soft,border}`) back `status-tag`,
alerts, graph nodes and selected cards.

**Domain colours** (`--fb-domain-*`) mirror the wall display and appear only as a tinted icon tile beside a domain
name, never as status:

| Domain | Light | Light soft | Dark | Dark soft |
| --- | --- | --- | --- | --- |
| Lights | `#a35600` | `#fdf1e2` | `#f0a742` | `#33261a` |
| Climate | `#0277a8` | `#e3f2fa` | `#4fb3e8` | `#16293a` |
| Covers | `#00796b` | `#e0f2f1` | `#4db6ac` | `#14302d` |
| Media | `#c2185b` | `#fce4ec` | `#f06292` | `#3a1a28` |
| Sensors | `#00838f` | `#e0f7fa` | `#4dd0e1` | `#133236` |
| Energy | `#2e7d32` | `#e8f3e9` | `#6cc070` | `#1d2e1f` |
| Cameras | `#3949ab` | `#e8eaf6` | `#7986cb` | `#1f2340` |

**Camera stage.** The frame around a camera's picture is dark in both themes and has tokens of its own:
`--fb-stage-bg`, `--fb-stage-bar`, `--fb-stage-fill`, `--fb-stage-fill-strong`, `--fb-stage-text-muted`,
`--fb-stage-live`, `--fb-stage-pill` (a label over the picture) and `--fb-stage-scrim` (behind the live view dialog).

**Notification severity** maps to info, warning and danger tags. Critical is the only filled tag (danger fill,
white text).

**Shape and type.** Radius 4 small, 6 base, 8 card, 12 dialog. 4 px spacing grid, system font, 14 px body.

| Style | Size / line height | Weight | Uno shortcut |
| --- | --- | --- | --- |
| Page title | 20 / 28 | 600 | `text-title` |
| Section title | 16 / 24 | 600 | `text-section` |
| Card title | 14 / 22 | 600 | `text-card-title` |
| Row title (the name in a list row) | 14 / 22 | 500 | `text-row-title` |
| Body | 14 / 22 | 400 | `text-body` |
| Label | 13 / 20 | 500 | `text-label` |
| Help, secondary | 13 / 20 | 400 | `text-help` |
| Caption | 12 / 16 | 400 | `text-caption` |
| Mono | 13 / 20 | 400 | `text-mono` |
| Stat value | 28 / 34 | 600, tabular numbers | `text-stat` |

## 3. UnoCSS and lint

UnoCSS has no palette of its own: `apps/admin/uno.theme.ts` points every theme colour at an Element Plus or `--fb-*` variable
and adds shortcuts for the semantic tokens, so utilities follow dark mode. The main text colour is `text-default`;
`text-primary` stays the blue primary utility. The status text utilities (`text-primary`, `text-success`,
`text-warning`, `text-danger`, `text-info`) resolve to the readable text shades (`--fb-primary-text`,
`--fb-status-*-text`), because the base colours are for filled controls and fall below 4.5:1 as text in dark mode.

| Replace | With |
| --- | --- |
| `text-gray-900`, `text-gray-700` | `text-default`, `text-regular` |
| `text-gray-500`, `text-gray-400` | `text-secondary`, `text-muted` |
| `bg-gray-50`, `bg-gray-100` | `bg-fill-light`, `bg-fill` |
| `border-gray-200`, `border-gray-300` | `border-light`, `border-default` |
| `#67c23a`, `#469408` | `var(--el-color-success)` |
| `#e6a23c`, `#d9831f` | `var(--el-color-warning)` |
| `#f56c6c`, `#db2828` | `var(--el-color-danger)` |
| `#409eff`, `#029acf` | `var(--el-color-primary)` |
| `#909399` | `var(--el-color-info)` |
| `text-large font-600`, `text-3xl font-bold` (headings) | `text-title`, `text-section`, `text-card-title` |
| `px-4!` on buttons | remove |
| `bg-brand-primary`, `fill-brand-primary`, `bg-menu-background` | `bg-brand`, `fill-brand`, `bg-[var(--fb-sidebar-bg)]` |
| `shadow-top` (sticky footers) | keep; it now resolves to `var(--fb-shadow-sticky)` |
| `bg-primary/5`, `bg-primary/10`, `border-primary/20` | `bg-primary-soft`, `border-primary-soft` |
| `md:`, `lg:`, `xl:` in layout rules | `tp:`, `tl:`, `dt:`, `wd:` (section 6) |

`DEPRECATED_CLASSES` in the extension SDK
([`deprecated-classes.ts`](../packages/extension-sdk/src/eslint/deprecated-classes.ts)) is the full migration map.
The old classes have no aliases any more, so they render nothing. Opacity modifiers on theme colours
(`bg-primary/10`) do not work, because the colours are CSS variables: UnoCSS renders them solid. Use the `*-soft`
shortcuts.

Enforced in CI by the ESLint plugin in the extension SDK
([`design-system.ts`](../packages/extension-sdk/src/eslint/design-system.ts), exported as
`@fastybird/smart-panel-extension-sdk/eslint`; rule names in brackets). They are errors for every `.vue` file in
`apps/admin/src`, with no exceptions.

1. No hex colours (`no-hex-colors`, anywhere in a `.vue` file) and no `gray-*` utilities (`no-gray-utilities`) in `src/**/*.vue`.
2. No opacity modifiers on theme colours (`no-theme-opacity`):
   `/\b(bg|text|border|fill)-(primary|success|warning|danger|info|brand)\/\d+/`.
3. No `text-primary` for body text (`no-primary-body-text`; checked on `<p>` elements, the case lint can recognise).
4. No `shadow="hover"` or `shadow="always"` on `el-card` (`no-card-shadow`); `shadow="never"` is the global default.
5. No keys of `DEPRECATED_CLASSES` (`no-deprecated-classes`, which names the replacement), and no `md:`, `lg:` or
   `xl:` in class names (`no-legacy-breakpoints`).
6. The same checks for third-party plugins: they add `designSystemConfigs()` from
   `@fastybird/smart-panel-extension-sdk/eslint` to their ESLint config, so they inherit every rule at error level.

## 4. Shared components

Twelve wrappers in `src/common/components` carry the system. Screens and plugins compose them and never restyle
Element Plus directly. Props are the minimum the designs need.

| Component | Props · slots | Replaces |
| --- | --- | --- |
| `view-header` (update) | `icon`, `title`, `subtitle`, `back?: RouteLocation` · slots `actions`, `tags`, `subtitle` (tags beside the text; the phone app bar shows the `subtitle` prop) | current `view-header.vue`; also the phone app-bar teleport (one source for both) |
| `app-bar` (update) | `title`, `subtitle`, `left: 'menu' \| 'back' \| 'close'`, `actions: {icon, label, handler}[]` (max 2) or `primaryLabel` · dark sidebar colour, sentence case · `variant: 'drawer'` (used by `app-bar-scope`) is the light 64 px header of a drawer or docked form: `icon` on a 36 px circle, title, subtitle, Close | red app bar with uppercase buttons |
| `list-filter-bar` | `search`, `quickFilters`, `activeCount` · slots `filters` (drawer body), `bulk`, `end` (a list-wide control such as a view toggle) · emits `reset` | per-module filter cards and bulk toolbars |
| `state-view` | `kind: 'empty' \| 'loading' \| 'error' \| 'not-found'`, `icon`, `title`, `description`, `headingLevel: 1 \| 2` (default 2; 1 only where the state is the whole page, such as the 404) · slots `action`, and `icon` and `description` for content that is already markup | `el-result`, `empty-state`, `entity-not-found` (all removed) and ad-hoc grey text |
| `status-tag` | `status: 'ok' \| 'warn' \| 'danger' \| 'info' \| 'critical' \| 'primary'`, `label` · always a dot plus text | coloured text and raw `el-tag` types |
| `kv-grid` | `items: {label, value, mono?, href?}[]`, `cols` (2–4) · default slot takes `kv-grid-row` (`label`, `mono?`, value in its slot) for values that need markup: tags, links, test ids | `el-descriptions`, hand-made info grids |
| `copy-field` | `value`, `mono = true`, `label` · copy button with tooltip and toast | URL, token and ID boxes in MCP, remote access, devices |
| `secret-input` | `modelValue`, `savedHint` (for example "ends in …k3Fq") · Replace button reveals an empty input | masked inputs that echo secrets |
| `form-footer` | `dirty`, `saving`, `canSave`, `showSaved?` · emits `save`, `discard`, `close` · 56 px sticky, 20 px side padding, sticky shadow · status on the left ("Unsaved changes" in warning text while dirty; "All changes saved" in muted text while clean when `showSaved`), then Close (clean) or Discard as a text button (dirty), Save primary rightmost · slot `before-save` for one more button between them ("Test scene") | drawer footers in each module |
| `type-picker` | `options: {id, icon, name, description, badge?, disabled?}[]`, `modelValue` · dialog, skipped when there is one option | the six plugin-type pickers |
| `wizard-shell` | `steps: {id, label}[]`, `current`, `canContinue`, `selectedCount?`, `skippable?` · default slot = step body · emits `back`, `next`, `cancel` | per-wizard steppers and footers |
| `domain-icon` | `domain: 'lights' \| 'climate' \| 'covers' \| 'media' \| 'sensors' \| 'energy' \| 'cameras'`, `size` | ad-hoc domain icons in spaces, scenes, automations |
| `list-pagination` | `page`, `size` (both `v-model`), `total`, `pageCount?`, `countOnly?` · "1–10 of 48" on the left, pages and page size on the right; phone keeps the pages only, and past five of them the arrows with "3 / 67" between | `el-pagination` at the foot of each list card |
| `table-selection-column` | `itemName: (row) => string`, `selectable?` · checkboxes named "Select all" and "Select <name>" | `el-table-column type="selection"` (its checkboxes all read "Select this row") |

Plugins also get `plugin-form-section` and `test-connection` (section 7).

Forms: the drawer title is the action ("Edit device") and its subtitle the record and its type ("Living room lamp ·
Shelly"). Labels are 13 px medium above the field, the required mark follows the text, and help and error text sit under
the field. Short pairs share a row (`grid tp:grid-cols-2`), rows are 20 px apart and sections 32 px, without a rule
between them. A field that is only a switch (`label-position="left"`) shows the switch first, then its name with the
explanation under it. IDs are `copy-field`s in an Identifiers section at the end. What a field means is `text-help`
under it, not an alert. On phone the body (`form-body`) turns each section into a card and moves switches to the end of
their row.

Rules: one primary button per region, rightmost. Icon-only buttons only for edit, delete, refresh, copy and more,
always with `aria-label` (naming the row's item: "Edit Attic") and a tooltip. Destructive actions live in the ⋯ menu
and confirm in a dialog whose button repeats the verb and object ("Delete 3 devices"). Every control has a name: list
tables select rows with `table-selection-column`, and an `el-pagination` outside `list-pagination` takes `v-pagination-sizes-label`.

List tables: the icon sits in the name column on a 32 px square (`icon-tile`), the head is grey at 12.5 px, sort carets
show on the sorted column and on hover, and the actions column is `fixed="right"`, 104 px for Edit and ⋯ (wide enough
for the 40 px touch size). Cells show values; filtering belongs to the filter bar and its drawer.

## 5. Page templates

Every screen is one of ten templates; a new module picks one and fills its slots. Template 5 is built from
`settings-layout` (banner slot, anchor nav, scroll container) and one `settings-section` card per anchor.

| Template | Desktop composition | Phone (< 720 px) | Used by |
| --- | --- | --- | --- |
| 1 List page | header · one card with filter bar, table and pagination | app bar with search and add, row list | Devices, Displays, Users, Scenes, Weather, Pages, Automations |
| 2 Catalogue | header · filter card · grid `minmax(280px, 1fr)` | single column of cards | Extensions, remote-access providers, templates |
| 3 Detail | header · summary card · `el-tabs` with icons · cards per tab | summary and scrolling tabs | Device, Display, Weather location, Extension |
| 4 Edit / create | tablet landscape and up: 640 px drawer over the list; wide: the drawer docks beside the list; tablet portrait: full-width drawer | own route: full page, app bar with close and Save | every add and edit; Scenes use a page of their own, and so do the settings of modules and plugins (below) |
| 5 Settings / status | header · one health banner · anchor nav 168 px (desktop and up) · section cards | banner and stacked cards | Remote access, MCP, Configuration, Spaces configure |
| 6 Dashboard | stat tiles `minmax(150px, 1fr)` · panels 2:1 | tiles 2 per row | Overview |
| 7 Two-pane | list 320 px and content, independent scroll (tablet landscape and up) | list, then content as its own route (also tablet portrait) | Buddy, Notifications |
| 8 Full-height editor | header with toolbar actions · palette 240 · canvas · inspector 340 (360 at wide) · bottom panel | read-only step list | Automation flow, Tiles page configure |
| 9 Wizard | header · stepper card · centred step card (max 720 px for form steps, 960 px for steps with a table: Select, Confirm) · sticky footer | progress bar and one column | device wizards, Buddy setup, Onboarding (no shell) |
| 10 Standalone | centred card 400–480 px, brand mark, large buttons | same | Sign in, Lock, OAuth consent, Rebooting |

**Notifications (template 7).** The rows are grouped under Today, Yesterday, Last 7 days and Older by the day they were
raised. A row has a round icon of its source tinted by severity (critical is filled), the title, the number of
occurrences, the time (the weekday in the last 7 days, the date before that), the message under it and a dot while it is
unread. The filter bar has All / Unread; status, severity and source are in the filters drawer. There is no search field,
as the backend filters the list and has no text search. Bulk actions start with the select button, which turns the icons
into checkboxes. The detail has Mark as unread and Delete as icon buttons in its header, then the message, the data as
a table and the lifecycle as a timeline; the notification's own actions and Dismiss come last. A repeat has a count but
no time, as the backend keeps only the time it was raised. On phone every row is a card, All / Unread are chips, and the
detail has its icon buttons in the app bar and the others at full width at the bottom.

**Device detail (template 3).** The header has the device's name with "Device detail" under it. The summary card names
the product under the device's name ("Shelly Plus 1PM · firmware 1.4.4") and has category, integration, room (a link)
and serial number next to it. The Overview tab has two columns, 2:1: the live state (or what a category adds, such as
a camera's picture, with the live state moved to the side column), then where the device is used and its last three log
entries. For a category with content of its own (a camera) the side card is called Channels and has one row per channel
with its main value ("Person detection: Clear"), and the header gets a button to the page of the module that adds it
("Open in Cameras"). An on/off value is switched right there. Other writable values (a child lock too) and everything of
locks, doors, valves and alarms only show their value, so a stray click cannot change them, and are controlled from
the Control form. A value the device has not reported is a dash, never "off".

**Weather location detail (template 3).** The header has the provider under the name of the location. First the current
conditions with the feels-like temperature, humidity, wind, pressure and the sun. Under it two columns from tablet
landscape: the daily forecast, a row per day whose bar spans its low to its high on the scale of the whole forecast,
beside the next hours and the location itself (provider, coordinates, how many displays use it). The rain of a day is in
millimetres; providers give no chance of rain. The location stays on the page when its weather does not load.

**Display detail (template 3).** The Overview tab shows the device information, the peripherals and the display
settings. The settings there apply at once ("Applied live"): one change is saved at a time and only the newest waiting
value is sent, and a failed save puts the control back and says so. The controls are locked while the edit form is
open, so the two never save against each other. The Access tokens tab counts its tokens.

**Configuration.** Two tabs, Modules and Plugins, each with its count. Modules is a table of the modules that have
settings (template 1): what each one does, whether it is on ("Always on" for the core ones, a switch for the others that
applies at once), and a gear to its settings. A module's settings are a page of their own under the same tabs, in a card
of at most 760 px. Its form is made of `plugin-form-section`s, as a plugin's is. When there are more than two, a 180 px list of
them stands at the left of the card from tablet landscape up: a click brings the section into view, and the mark follows
what is read or edited. A module that runs something can show how it is doing in a banner over the card (Cameras: the video
relay); the page is then up to 1200 px wide, and the fields keep their 760 px. A module with a page of its own has a button
to it in the header ("Open Cameras"). Plugins has its list at the left, 260 px (300 px at wide), grouped by family with a search field and a
dot per plugin: green runs, or is on without a service of its own; amber does not respond; red has an error; grey is off
or stopped. The settings open beside it. On tablet portrait the list is a picker above the settings; on phone the settings
replace the list and have an app bar with Close and Save. After Save the settings stay open and say "All changes saved";
on phone they close and the list comes back. Discard puts the saved values back. Anything that would replace changed settings asks first.

**Space configuration (template 5).** The header says "Configure <space>", with the kind of the space and what the page
decides under it. The cards follow one another: the parent zone (rooms only, saved as soon as it is chosen), the
domains, the media activities, then devices, displays and scenes side by side, and the modes. There are six domain cards
in three columns (two on tablet): lighting, climate, covers and sensors list the devices of each role, up to three rows
filled with the roles nobody has ("Not assigned"), and a row for the devices without a role; cameras and media list
what the space has. The tag says whether the wall display shows the domain, by the display's own rule, and "Needs roles"
comes first; the nav then marks Domains with a dot. A domain without devices says so and has no action. The media
activities are fixed, so each only has an edit button. The devices, displays and scenes cards show four rows, or three
and how many more there are; reassigning and removing are in the menu of the row. On a phone the tag, the switch and the
button of a mode go below its text.

The modes are in the order of the wall display: a mode is moved by its handle, by dragging or with the arrow keys. A mode
with domains that cannot run in the space says how many. Edit opens one mode in a 520 px drawer (the whole screen on a
phone), with arrows to the modes beside it in the drawer's bar. Each domain is a row with Unchanged / Set, and Off for
lights or Stop for media; its fields show only under Set, and under them whether it can run, or why not. Only what is
saved can be checked, so a changed domain says "Checked once you save". A domain without devices has nothing to set and
says so, and neither has security, which modes cannot change yet. Climate has no Off for the same reason. The switch and
the order are not repeated in the drawer. "Reset to defaults" fills the form in and saves nothing. A missing value is told
about under its field once Save was tried. Save keeps the drawer open, so the answer to the check is seen there.

**Profile.** Two tabs, on phones too. General saves from the page's footer: the avatar with where it comes from, the names,
the read-only username, the email, then Preferences with the language (kept with the account) and the theme (System, Light
or Dark, kept in the browser and shared with the switch in the top bar). The canvas also draws a time format and the first
day of the week. Neither exists per user, the time format being a system setting, so they are left out. Security has no
footer: the password card has its own button and tells how strong the new password is, as a hint and not a rule, and the
personal access tokens are a list beside it.

**System.** Info, Backups and Logs are tabs under one header, each a route of its own. *Info* shows cards in two columns from
tablet landscape: About (the version and the system it runs on) and Power and temperature beside Software update, Hardware
and Network, then Manage system over the whole width, a row per action that says what it does. A banner stands over the
cards only when the board reports a power or temperature problem. *Logs* is a table (time to the millisecond, level,
source, message) with the open entry in a 320 px card beside it on desktop, in a drawer on tablet and on a page of its own
on phone, where the list has a row of two lines per entry. The filter bar has the live tail and Download, which saves the entries
shown as a text file. After a failed read the entries read before stay, under a warning. The Logs tab of a device has the same table for the lines that name the device.

**Overview (template 6).** A stat tile has four rows of a fixed height (label, figure, note, meter), so the figures line up
whether a tile has a note and a meter or not. The meter turns to warning from 75 % and to danger from 90 %. The tile
links the screen behind its figure. An old figure gets a warning icon with the time it was measured. Under the tiles are
the snapshots of up to four cameras, then two columns, 2:1: the Smart Panel version and the five newest log lines, beside
the system facts and the quick actions. "Review update" opens the System page, which starts the update after a
confirmation. Only admins and owners get the links, the quick actions and the time of the last backup. The
devices tile counts the devices that are not online: offline ones and ones that have not reported their state. A log line
names its source and its tag; lines kept after a failed read get a warning above them. Refresh reads everything the
page shows, the cameras too, and says so when any part of it fails.

**Scene editor (template 4 exception).** Adding and editing a scene is a full page at every size, not a drawer: a
General card (about a third of the width) and an Actions card beside it, stacked below tablet landscape. An action is
added and edited in place, in a bordered panel in the list; only one is open at a time, and the scene cannot be saved
until it is applied or cancelled. Leaving in any way (Back, Discard, a breadcrumb, the menu, the browser) asks first
while there are unsaved changes. The footer has "Test scene", which runs the saved scene and is off while there are
unsaved changes; the phone app bar only has Save. A run in which some actions failed ends with a warning that counts
them, not with the success message.

**List page rows (template 1).** Activating a row opens the record's primary view (its detail page or its
configuration page) when it has one, and the Edit drawer otherwise; Edit stays in the row actions either way. A
click, a tap on a phone row and Enter on a focused table row all follow this rule. Tables bind
`useListRowActivation` (`primary` and `edit` resolvers per row) to `@row-click` and the phone row button, and set
`v-table-row-activation="tableRowActivation(rows)"` on `el-table` so each row that opens something is in the Tab
order, Enter opens it, and screen readers hear what Enter does (`aria-keyshortcuts` and an `aria-describedby` hint:
"Press Enter to open" or "Press Enter to edit"). A row with neither view opens nothing and is not a Tab stop. A click
on a control inside a row (switch, checkbox, link, popover trigger, action button) never opens the row:
`onRowActivate` ignores it even when the control does not stop the click.

| List | Row opens |
| --- | --- |
| Devices, Channels, Displays, Pages, Weather locations, Extensions | detail page |
| Spaces | configure page when the space type has one, otherwise Edit |
| Automations | flow editor |
| Scenes, Users, MCP clients | Edit (no detail page; a scene opens its editor page, and one that cannot be edited opens nothing) |

Page padding is 12 px on phone, 16 px from tablet portrait, 24 px from desktop (`page-pad`); card gap 16 px. Long
lists keep pagination; only chronological feeds (notifications, run history, chat) use "Load more". The body's top
padding is 12 px on every size, under a `view-header` padded `16px 16px 8px` on tablets and `20px 24px 8px` from
desktop, so the title and the content share one left edge.

The top bar (tablet and desktop) is 56 px high, padded `0 16px` with 8 px gaps: menu button, breadcrumbs, then the
notification bell, language, the theme switch, and the account chip (28 px initials avatar plus the name) that opens
the user menu. When space runs short, only the chip gives way: the name truncates at 240 px and hides below tablet
landscape, leaving the initials. The sidebar's Notifications item shows the same unread count as the bell: a red count badge, or an
8 px dot on the 64 px rail.

**Channels list (template 1).** The subtitle counts the channels and the devices they are on ("662 channels on 105
devices"). It filters by one device and one category at a time. The table shows the channel, its device (a link), the
category in words rather than its code, and the number of properties; there is no selection column, as nothing can be
done to several channels at once. Channels belong to Devices: the breadcrumb goes through it, and the sidebar keeps
Devices marked. A detail route whose list is another sidebar item names it in `meta.menuItem`.

**Automation editor (template 8).** The header has the status next to the name, and "Unsaved changes", the mode, the
room and the number of blocks under it. On the right are the Enabled switch, undo, redo and remove, the number of
problems (only when there are any), Test, Save, and ⋯ with Name and settings, Export YAML, View as YAML and Remove.
Blocks are white cards 220 px wide with their kind (When, And, Then, Flow) as a small caption; colour is left for what
matters: the selection, a problem, the result of a run. Connections have no arrowheads: they leave a block on its right
side and enter the next one on its left. The palette can be searched, and And and Flow are folded until they are
needed. The bottom panel floats over the canvas with two tabs, Problems and Runs; it opens by itself when a problem
turns up. The inspector ends with the ID of the block, what the block did in the run on the canvas, and Remove block.
On tablet portrait the canvas beside the inspector is not dimmed, so another block can be picked straight away. On
phone the flow is a timeline of steps in a card, with a line only between two steps that follow each other, under a
card with the Enabled switch and the last run; Test and ⋯ are in the app bar.

## 6. Screen sizes, touch and keyboard

The main target is a large desktop monitor; tablets come second (people configure the house while walking around
it); phones are for checking and quick fixes. Five size classes are the only widths any layout rule may use. The
Bootstrap breakpoints (`sm` 576 … `xxl` 1400) stay in code for existing utilities during the migration, but no
design rule refers to 768, 992 or 1200.

| Size class | Width | Uno prefix | Shell | Notes |
| --- | --- | --- | --- | --- |
| Phone | 0–719 px | none | dark app bar, menu drawer | one column; automations read-only |
| Tablet portrait | 720–1023 px | `tp` | no sidebar; "Open menu" opens a 280 px modal drawer | drawers full width; two-pane layouts become list, then detail |
| Tablet landscape | 1024–1279 px | `tl` | 64 px icon rail; "Expand menu" opens the same drawer | drawers 640 px |
| Desktop | 1280–1599 px | `dt` | sidebar 220 px, collapsible to 64 | reference size for every screen (1440 px boards) |
| Wide | 1600 px and up | `wd` | sidebar 220 px | the 640 px edit drawer docks beside the list (no scrim); no separate preview pane |

- **iPad mini.** Tablet starts at 720 px, so an iPad mini held upright (744 px) gets the tablet layout.
- **Home Assistant panel and zoom.** The Home Assistant iframe (about 1024 px) lands in tablet landscape without
  touch. A 1440 px screen at 200 % browser zoom gets tablet portrait. Nothing relies on fixed pixel heights; text
  wraps, never clips.
- **Touch.** When `(pointer: coarse)` matches, `ElConfigProvider` sets `size="large"` for the whole app: controls
  and icon buttons 40 × 40 px, table rows 52 px, row actions 40 px. Nothing depends on hover; row actions stay
  visible and information tooltips become tap popovers.
- **On-screen keyboard.** The sticky form footer rides above the keyboard (positioned from `visualViewport`); the
  focused field scrolls into view inside the drawer body. Number fields use `inputmode="decimal"`, host fields
  `inputmode="url"` without autocorrect.
- **Wide screens.** Tables may grow; forms stay at most 720 px, settings pages 1200 px with the anchor nav. The
  Overview and Cameras grid add columns instead of growing tiles. Detail pages put secondary cards side by side.
- **Wide tables** scroll inside their card with the name column pinned (`position: sticky; left: 0` plus a 1 px
  shadow). On tablet portrait the Devices list drops Integration and Last seen, and the wizard Confirm table
  becomes one card per device.
- **Automation editor** is editable on tablets. Landscape narrows the palette to 208 px and keeps the inspector at
  340 px. Portrait hides the palette behind an "Add block" button (bottom sheet) and opens the inspector as a
  drawer over the canvas. Drag and drop uses a 400 ms long press on touch.
- **Keyboard.** Every screen works without a pointer.
  - *Skip link.* The first Tab stop on every page of the app layout is "Skip to main content"
    (`application.a11y.skipToContent`). It sits off screen until it has the focus, then shows as a pill in the
    top-left corner, and moves the focus to `main#main-content`, so the next Tab is the page's first control.
  - *Focus ring.* Every control shows the same ring on keyboard focus: `--fb-focus-ring-width` (2 px) solid
    `--fb-focus-ring-color` (the primary token), offset `--fb-focus-ring-offset` (1 px). Element Plus draws it on
    buttons, links and switches; `base.scss` adds it to checkboxes, radios, inputs, textareas and selects. Text
    fields show it after a click as well, as browsers treat them. Text fields and selects draw it inside their own
    box, over the border (offset minus the width), because a full-width field sits flush with a scrolling container
    that would cut a ring drawn outside. Custom controls use the same tokens on
    `:focus-visible`, never `outline: none` without a replacement.
  - *Drawers and dialogs.* Opening one moves the focus inside, Tab stays inside, Escape closes it and the focus goes
    back to the control that opened it. `el-drawer` and `el-dialog` trap and restore the focus;
    `edit-drawer-layout` puts the focus on the form's first tabbable control (usually its first field; a form that
    starts with a button, such as a copy button above the fields, starts there) rather than on the drawer's bar, and
    gives the docked form on wide screens (no trap, as the list beside it stays usable) Escape and the focus return.
    Two kinds of dialog keep Escape on purpose (`close-on-press-escape` false): one that shows a secret only once,
    such as a new token, and one that is busy with an operation that must not be abandoned halfway. They close from
    their own button instead.
    Element Plus selects swallow Escape even with their list closed, so an app-wide relay
    (`common/utils/escape-relay.utils.ts`) passes it on to the drawer or dialog; a field with an open popup or a
    typed filter keeps its Escape.
  - *Scroll regions.* A region that scrolls with nothing focusable inside is a Tab stop of its own, with
    `role="region"` and a name, so arrow keys scroll it. `main` is the exception: it is a landmark already, so it
    gets only the Tab stop, without a role or name of its own. The app watches `main`, table bodies and scrollbars in
    `main` and drawers (`common/utils/scroll-region.utils.ts`) and adds the Tab stop only while it is needed; a list
    with no controls of its own, such as the Overview logs, sets `role="region"`, `aria-label` and
    `data-scroll-region`, and the watcher gives it the Tab stop while it overflows.

## 7. Plugin slot contract

The host owns chrome, status and saving in every slot; the plugin returns content and a few flags. Plugin authors
get `plugin-form-section` (`title`, `description`, collapsible `advanced`), `test-connection`
(`run: () => Promise<{ok, message}>`, result shown inline in status colour) and `secret-input`. The admin registers them
(and `status-tag`) globally, so an extension built outside the admin uses them by name; the extension SDK types their
props and the `pluginConfigEditForm` props and events (`Admin*` types, see [`extensions.md`](extensions.md)).

| Slot | Host renders | Plugin renders | Plugin must not |
| --- | --- | --- | --- |
| `pluginConfigEditForm` | identity row (icon, name, type · version, connection `status-tag`, Enabled switch), `form-footer` | `plugin-form-section`s, `test-connection` at the end of the section it tests | render Save, toasts, its own header or cards |
| `deviceAddForm` / `deviceEditForm` | General section (name, category, space, enabled) first, Identifiers last, footer | one section headed "&lt;Integration&gt; connection" with the integration tag | add tabs; multi-step forms become a `wizard-shell` |
| `channelPropertyAddForm`, `spaceAddForm`, `pageAddForm`, `tileAddForm`, `dataSourceAddForm`, `locationAddForm` | same frame | same as above | same as above |
| `deviceWizard` | `type-picker` tile from `{icon, name, description, order, badge}`, `wizard-shell` (Discover → Select → Confirm → Results), selection count | each step body and `canContinue` | own stepper or footer |
| `deviceCategorySection` (module slot: a module registers it, not a plugin; see [`admin-devices-architecture.md`](admin-devices-architecture.md)) | the device page, the Overview tab and the section order (`order`) | the registering module renders its content for the listed device categories, as cards above the channel list | render chrome, a tab or a save footer |
| `deviceDetailTabs` | tab with icon and label (≤ 16 characters) | cards only inside the tab | bare tables or full-width forms |
| `providerCard` | card frame, equal heights, active = 2 px primary border | icon, name, `status-tag`, one line, up to 2 endpoints (mono), one action | extra buttons; the action opens the plugin's `wizard-shell` |
| `sceneActionCard` | list, bordered row with edit and remove buttons, panel for the add and edit form | value summary chip, add and edit form with the device → channel → property picker | colour the row; the host adds `domain-icon` |
| `tilePreview` | grid cell, selection ring (2 px primary), resize handles | the tile drawn in the wall display's tokens (Roboto, radius 6, display surfaces) for the target display's theme | use admin tokens inside the tile |

Setup wizards outside Devices (HomeKit, Cloudflare Tunnel, Tailscale, Buddy) use `wizard-shell` with their own step
names; skippable steps show Skip as a tertiary button left of Back.

## 8. Cameras and UniFi Protect

Cameras is a core module in the sidebar under Home, after Spaces, with icon `mdi:cctv`. UniFi Protect is its first
provider plugin. A camera is any device of category `camera` or `doorbell`, whatever its plugin; one that cannot
stream is listed with live view off. Backend reference: [`cameras-architecture.md`](cameras-architecture.md).

| Screen | Route or place | Content |
| --- | --- | --- |
| Cameras grid | Cameras | tiles `minmax(320px, 1fr)` (300 px on tablet), space filter chips, relay chip; snapshots refresh every 10 s |
| Live view | dialog over the grid, `/cameras?camera=<device id>` opens it; full screen on tablet landscape | the camera stage; under it a button per camera to switch to, and "Open device" |
| Device detail camera section | device detail of any camera or doorbell | the camera stage; a Stream profiles card with resolution, fps, video and audio codec (a column nothing is known for is left out), the state, and the unavailable reason as a sentence |
| Cameras module settings | Configuration › Modules › Cameras | the relay status banner; relay mode as three cards (Managed / External / Disabled), then the binary path in managed mode or the URL in external mode; sessions 1–32 (default 8), per camera 1–16 (default 4); "Open Cameras" in the header |
| Protect settings | Configuration › Plugins › UniFi Protect | discovered consoles, host and port, write-only API key, certificate trust, collapsed Advanced section, Test connection, connection status panel |
| Protect adoption wizard | Devices › Adopt from UniFi Protect | space and stream quality per device, non-blocking warnings, partial success with retry |
| Elsewhere | Notifications, Automations, Overview, Onboarding | notification rows with an "Open camera" link; "Front door: person detected" block summary; Overview panel with snapshots and relay state (no live streams); Protect pre-ticked in onboarding when discovered |

**Camera stage.** One frame around the large player: a title bar with the name, the room and either "LIVE" with the
running time or the age of the snapshot; the picture; a control bar with play and pause, mute, the profile switch, the
transport line ("MSE · H.264 · AAC · 1280×720 · 25 fps"; latency is not measured), download snapshot and full screen,
which shows the whole stage. Pause ends the session and goes back to the snapshot.

**Live view states.** One player component with the same nine states in the tile and the large player: snapshot
(with its age), connecting (dimmed snapshot and spinner), playing (LIVE pill), codec unsupported (names the
browsers that can play it), offline (last seen), relay unavailable (links to the relay status), limit reached per
camera (`max_sessions_per_camera`), limit reached in total (`max_sessions`), and error. On error the player retries
5 times with backoff (2, 4, 8, 16, 30 s), then stops and shows Retry. Video is MSE over a websocket (fMP4 from the
go2rtc relay); WebRTC is off.

**Relay status.** The status API returns `mode`, `state`, `reason`, `version`, `active`, `max` and
`max_per_camera`, nothing else: no uptime, restart, crash count or log link. The banner title is the state; the
line under it comes from `reason`, or is the mode and version when there is none. At the right a running relay shows its
live sessions with a meter, a problem its reason code. Green is running; amber starting, or external mode without a URL;
red unavailable or error; grey disabled, or a status that could not be refreshed, which claims no state:

| Reason code | Banner text |
| --- | --- |
| `mode_disabled` | Live view is turned off. Snapshots still work. |
| `module_disabled` | The Cameras module is turned off. |
| `binary_path_invalid` | The go2rtc path must be an absolute path to a file named go2rtc. |
| `binary_missing` | go2rtc was not found at this path. |
| `binary_not_executable` | go2rtc was found but cannot be run. Check its permissions. |
| `external_url_missing` | External mode needs the go2rtc URL. |
| `external_unreachable` | The external go2rtc does not answer. |
| `start_timeout` | go2rtc did not start in time. |
| `port_in_use` | Another program is using the relay port. |
| `crashed` | go2rtc stopped unexpectedly. It restarts automatically. |

**UniFi Protect settings.** Fields: host, port, API key (write-only), certificate trust mode (verify with
`server_name`, or pin with `fingerprint_sha256`), and a collapsed Advanced section with `stream_host_override`,
`default_stream_quality` (high / medium / low), `snapshot_min_interval_ms` and `poll_interval_ms`. In verify mode,
Test connection's `suggested_server_name` and the console's `direct_connect_domain` are offered as one-click fills.

**Test connection** returns success, console name and model, Protect version, minimum version and whether it is
supported, NVR name, an error category and message, and the certificate (subject, issuer, alternative names,
validity, self-signed, trusted, SHA-256). It returns no timing or device counts. An untrusted certificate shows its
details and a "Trust this certificate" button, which switches to pin mode.

**Connection status** shows only `connection_state`, `service_state`, enabled, configured, healthy, TLS mode,
Protect and minimum version, NVR id and name, `last_connected_at`, last error, `reconnect_attempt`,
`next_retry_at`, `realtime_state` (stopped, connecting, priming, streaming, polling) and `ignored_event_count`. The
real-time line reads "Streaming" or "Polling every N s" from the configured `poll_interval_ms` (default 30 s). The
version check uses the API's `minimum_version`; never hard-code it.

**Detection channels.** `object_detection` and `sound_detection` render through the generic channel list and
property form, with no camera-specific code. Each has exactly four properties: `detected`, `object_type` or
`sound_type`, `active` and `tampered`. There is no confidence, type list or last-event property.

### Later features

Drawn and badged "Later" on the canvas. They need backend work; implementation does not wait for them. Today's
version is drawn next to each.

| Feature | Needs | Build today |
| --- | --- | --- |
| Duration and choice of doorbells for the doorbell overlay on a display | more display settings | the "Show doorbell rings" on/off switch on display edit; the overlay itself comes with the panel part of UP-14 |
| "Attach snapshot" and "Hold for" on a camera trigger | trigger options | generic device property trigger, for example Smart detection › `object_type` = person |
| Snapshot thumbnail and "Save snapshot" on notifications | an image or camera reference on notifications | notification row with an "Open camera" link, no thumbnail |

The Cameras page needs no new API and stays in scope: ship the device detail camera section first, the Cameras
page right after.

## 9. Product decisions

| Topic | Decision |
| --- | --- |
| Primary colour across apps | Admin moves primary to blue; the wall display keeps red until its own redesign |
| Media domain colour | Rose `#c2185b` in the admin so it never reads as an error; the display is revisited in its redesign |
| Two-factor sign-in | Out of scope; no screen shows 2FA |
| Notifications layout | Two-pane inbox from tablet landscape; list, then detail route below. "Mark all as read" and "Mark as unread" are new UI on the existing API. No search and no linked device card: the API has neither |
| Sidebar | Groups Home, Wall displays, Integrations, System; Cameras after Spaces |
| Icons | MDI outline variants wherever the set has one (`mdi:pencil-outline`, not `mdi:pencil`). Automations `mdi:sitemap-outline`, MCP clients `mdi:power-plug-outline`, Weather `mdi:weather-partly-cloudy`, System `mdi:wrench-outline`, Cameras `mdi:cctv` |
| Tile preview font | Roboto, to match the display; DIN 1451 is not bundled in the admin |

## 10. Migration plan

Four phases, each visible on its own, none breaking plugins mid-way. Progress is tracked in
[`EPIC-ADMIN-UI-REDESIGN`](../tasks/epics/EPIC-ADMIN-UI-REDESIGN.md).

1. **Theme and lint.** The approved theme is in `apps/admin` (`src/assets/styles/base.scss`,
   `src/assets/styles/dark.scss`, and `uno.theme.ts` used by `uno.config.ts`); the 50 px button override and `px-4!`
   on buttons are gone; cards are flat (`shadow="never"`); the 11 `bg-primary/5` and `border-primary/20` uses are
   replaced. Then turn on the lint rules in warn mode.
2. **Shell and shared components.** Build the twelve wrappers and the two plugin wrappers; regroup the sidebar; add
   the size-class shell (rail, tablet drawer); switch the phone app bar to the dark style; put `view-header` on
   every routed screen; global `size="large"` on touch.
3. **Reference modules.** Rebuild Devices (list, detail, edit drawer, wizard) as the reference; then Automations,
   Remote access, MCP, Notifications and the new Cameras screens. Turn lint to error for these folders.
4. **Everything else and plugins.** Move the remaining modules onto templates; migrate the plugin settings forms to
   `plugin-form-section`; publish the slot contract in the plugin docs; turn lint to error everywhere.

## Related documents

- [`admin-ui-screens-and-plugins.md`](admin-ui-screens-and-plugins.md): what every screen and plugin shows today.
- [`admin-devices-architecture.md`](admin-devices-architecture.md): device wizard and detail-tab registration.
- [`extensions.md`](extensions.md): how admin plugins register their elements.
- [`cameras-architecture.md`](cameras-architecture.md): cameras module, relay and live view protocol.
- [`display-app-design-spec.md`](display-app-design-spec.md): the wall display app (tile previews use its tokens).
