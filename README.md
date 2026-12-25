# GastrOS Web

A browser-based HTML/TypeScript recreation of **GastrOS** — Koray Atalag's openEHR + Minimal Standard Terminology (MST v2) gastrointestinal endoscopy reporting application — driven directly by the original operational templates (`.opt`) and their embedded GUI directives.

- **Live demo (GitHub Pages):** https://erik-sundvalls-bots.github.io/gastros-web/
- **Original C# GastrOS (Linux / Mono fork & release):** https://github.com/erik-sundvalls-bots/GastrOS (see [`BUILD-LINUX.md`](https://github.com/erik-sundvalls-bots/GastrOS/blob/main/BUILD-LINUX.md) and [`v0.1-linux-mono`](https://github.com/erik-sundvalls-bots/GastrOS/releases/tag/v0.1-linux-mono))
- **Upstream source:** https://github.com/atalagk/GastrOS (GPL-3.0, commit `628f39e`)
- **Credits:** Original GastrOS application, archetypes, templates, and GUI directive engine by **Koray Atalag** and the **University of Auckland** (with earlier PhD work at METU).

## Copyright & Licensing

- **Code & Operational Templates:** Licensed under **GNU GPL v3.0** (see `LICENSE`), matching upstream `atalagk/GastrOS`. Only files from the public GPL-3.0 GitHub repository are bundled here; no privately shared or unlicensed documents are included.
- **MST v2 Terminology Notice:** *Minimal Standard Terminology for Gastrointestinal Endoscopy (MST v2) © European Society of Gastrointestinal Endoscopy (ESGE) 1995 / World Endoscopy Organization (WEO / OMED) 2008.*

## What It Does

GastrOS Web loads the unmodified upstream openEHR operational templates (`public/opts/MST_v2-*.opt`) in the browser and generates a clean clinical data-entry UI at runtime by interpreting the template annotations (`<annotations><items id="default">...`).

- **Clean Clinical Default:** By default, technical openEHR details (GUI Directive Inspector, node paths, RM types, inline directive badges, `ui.*` mappings, template statistics, and raw openEHR JSON) are hidden so the app looks and feels like a clinical endoscopy workstation, matching the original C# application.
- **On-Demand Developer / Model View:** Open **`☰ Menu → Developer / Model View`** to reveal the GUI Directive Inspector, inline directive chips, archetype IDs, `ui.*` mapping notes, template directive counts, and the Canonical/Flat openEHR JSON export panel.
- **Exam Picker & Language Toggle:** Switch between **Upper GIS**, **Lower GIS**, and **ERCP** in **English (EN)** or **Turkish (TR)** using all 6 exam operational templates.
- **Directive-Driven Rendering:**
  - `isOrganiser` — Framed MST heading groups (e.g. NORMAL, LUMEN, CONTENTS, MUCOSA) arranged in a multi-column layout.
  - `isCoreConcept` — MST terms with a **Present?** checkbox gate that reveals child attributes and the inline `Site(s)` button only once checked (matching original C# `CoreConceptWidget`).
  - `showAs(splash,smart)` & `showWithParent(simple)` — Inline `Site(s)` button on present core concepts that opens an anchored multi-select popover right beside the button (with a red corner flag when populated, matching original `SplasherWidget` / `AutoHideForm`).
  - `showValueContext(organise|append)` — Groups coded dropdown options into `<optgroup>` headers by ontology description (or prefixes `[description]`).
  - `alternateStyle(align,label,border)`, `break(next|tab|parent)`, `showInstances(n)`, `grid(...)`, `showText(multi)`, `showDescription`, `formAspects(width,height)`, plus `hideOnGUI` / `hideChildren`.
- **Endoscopy Report & openEHR Export:** Preview a structured clinical endoscopy report, copy it as plain text, and (in Developer / Model View) export populated data as **Canonical openEHR RM JSON** (`COMPOSITION`) or **Flat JSON**.

## Side-by-Side Comparison with Original C# GastrOS

We compiled and ran the original C#/.NET 3.5 WinForms GastrOS natively on Linux under Mono (see [`BUILD-LINUX.md`](https://github.com/erik-sundvalls-bots/GastrOS/blob/main/BUILD-LINUX.md)) and compared the two side by side:

| Aspect | Original C# WinForms GastrOS | GastrOS Web (v2) |
| --- | --- | --- |
| **Workflow & Navigation** | `EntryScreen` → `OverviewForm` → `Examination` wrapper → `Procedure` modal (organ buttons) → `LockEditForm` SDE window | Persistent left sidebar (Patient & Examination wrapper + grouped organ/section navigation) with immediate switching |
| **Organisers & Layout** | 2-column framed WinForms `GroupBox` containers (`NORMAL`, `LUMEN`, `CONTENTS`, `MUCOSA`) on warm neutral canvas | 2-column framed `<fieldset>` organiser boxes on warm neutral canvas, responsive on narrower viewports |
| **Core Concepts & `Present?`** | `MultiStateCheck` (4-state: unset / present ✓ / unknown ? / absent ✗); child attributes & `Site(s)` hidden until Present; vertical space pre-reserved | 2-state green checkmark `Present?` checkbox; child attributes & inline `Site(s)` button appear cleanly on demand without empty vertical gaps |
| **`Site(s)` Splash Popup** | `SplasherWidget` button (with red corner flag when set) opens anchored `AutoHideForm` checklist right beside the button | Inline `Site(s)` button (with red corner flag when set) opens anchored vertical checklist popover beside the button (auto-closes on outside click or `Esc`) |
| **Report View** | `Signoff & Print` → `ReportForm` clinical text report (patient metadata, findings, diagnoses, sign-out) | Full-width clinical `Endoscopy Report` by default; openEHR Canonical/Flat JSON export hidden until **Developer / Model View** is toggled |
| **Technical / Model Details** | Not shown in the clinical UI | Hidden by default; available on demand via **`☰ Menu → Developer / Model View`** |

## Deviations from Original C# WinForms GastrOS

1. **Multi-state Presence checkbox:** Upstream `MultiStateCheck` cycles through 4 states (`null / present / unknown / absent`). GastrOS Web uses a 2-state Present? checkbox (`present` vs unset/`null`) for speed and standard HTML accessibility.
2. **Wrapper & persistence:** Upstream stores patients and examinations in a local SQLite database via NHibernate (`OverviewForm` → `Examination`). GastrOS Web runs statelessly in the browser with an editable in-memory Patient & Examination panel and a one-click Demo Case.
3. **`showValueContext(organise)`:** Upstream inserts dashed separator rows (`"------ description ------"`) into a WinForms ComboBox. The web version uses native HTML `<optgroup label="...">` elements.
4. **`grid(detailedEditor, ...)`:** Upstream Vital Signs opens a separate WinForms sub-editor dialog per row, whereas Adverse Reactions uses inline `cellEditable`. The web version provides inline cell editing for both grids while computing the `BP` composite column live.
5. **`formAspects(width,height)`:** Pixel window dimensions are recorded in Developer / Model View rather than constraining the responsive browser viewport to fixed pixels.
6. **Composition export:** Upstream serialises via Ocean's `OpenEHR.dll` (`EhrSerialiser`) to openEHR XML. GastrOS Web exports pruned **Canonical openEHR RM JSON** and **Flat JSON** (visible in Developer / Model View).
7. **Turkish template upstream quirk:** `MST_v2-LowerGIS.tr-TR.opt` leaves 35 `Present?` labels untranslated (`*Present?(en)`) in the upstream OPT; these are rendered verbatim from the template.

## Development & Tests

```bash
npm install
npm test        # Parses all 7 OPTs, verifies 1,002 EN directives & 200 core concepts, verifies inspector hidden by default
npm run dev     # Start local Vite dev server
npm run build   # Type-check and build static bundle into dist/
```
