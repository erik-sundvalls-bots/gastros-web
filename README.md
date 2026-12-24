# GastrOS Web

A browser-based HTML/TypeScript recreation of **GastrOS** — Koray Atalag's openEHR + Minimal Standard Terminology (MST v2) gastrointestinal endoscopy reporting application — driven directly by the original operational templates (`.opt`) and their embedded GUI directives.

- **Live demo (GitHub Pages):** https://erik-sundvalls-bots.github.io/gastros-web/
- **Upstream source:** https://github.com/atalagk/GastrOS (GPL-3.0, commit `628f39e`)
- **Credits:** Original GastrOS application, archetypes, templates, and GUI directive engine by **Koray Atalag** and the **University of Auckland** (with earlier PhD work at METU).

## Copyright & Licensing

- **Code & Operational Templates:** Licensed under **GNU GPL v3.0** (see `LICENSE`), matching upstream `atalagk/GastrOS`. Only files from the public GPL-3.0 GitHub repository are bundled here; no privately shared or unlicensed documents are included.
- **MST v2 Terminology Notice:** *Minimal Standard Terminology for Gastrointestinal Endoscopy (MST v2) © European Society of Gastrointestinal Endoscopy (ESGE) 1995 / World Endoscopy Organization (WEO / OMED) 2008.*

## What It Does

GastrOS Web loads the unmodified upstream openEHR operational templates (`public/opts/MST_v2-*.opt`) in the browser and generates the data-entry UI at runtime by interpreting the template annotations (`<annotations><items id="default">...`).

- **Exam Picker & Language Toggle:** Switch between **Upper GIS**, **Lower GIS**, and **ERCP** in **English (EN)** or **Turkish (TR)** using all 6 exam operational templates.
- **Directive-Driven Rendering:**
  - `isOrganiser` — Framed MST heading groups (e.g. NORMAL, LUMEN, MUCOSA, FLAT LESIONS); clusters without `isOrganiser` are transparently flattened.
  - `isCoreConcept` — MST terms rendered with a **Present?** checkbox gate that writes the corresponding `Presence=present` code and reveals child attributes on demand.
  - `showAs(splash,smart)` & `showWithParent(simple)` — Inline `Site(s)` trigger buttons placed on the core-concept header row that open a multi-select splash popup.
  - `showValueContext(organise|append)` — Groups coded dropdown options into `<optgroup>` headers by ontology description (or prefixes `[description]`).
  - `alternateStyle(align,label,border)` — Renders coded elements as horizontal/vertical radio buttons or multi-choice checkboxes with optional borders and labels.
  - `break(next|tab|parent)` — Column breaks, tab-level sections, and split organiser columns.
  - `showInstances(n)` — Pre-allocates repeatable cluster rows (e.g. 4 Diagnosis slots) with an option to add more.
  - `grid(...)` — Editable clinical tables for Vital Signs (including composite `BP = Systolic/Diastolic`) and Adverse Reactions.
  - `showText(multi)`, `showDescription`, `formAspects(width,height)`, plus `hideOnGUI` / `hideChildren` (supported if present).
- **GUI Directive Inspector:** Click any organiser, core concept, field, or `Site(s)` button to inspect its openEHR path, RM type, raw annotation, parsed directives, and mapping onto the `ui.*` UI-annotation vocabulary.
- **Patient/Exam Wrapper, Report Preview & openEHR Export:** Edit patient/exam metadata, preview a structured endoscopy report, and export populated data as **Canonical openEHR RM JSON** (`COMPOSITION`) or **Flat JSON**.

## Deviations from Original C# WinForms GastrOS

1. **Multi-state Presence checkbox:** Upstream `MultiStateCheck` cycles through `null / present / absent / unknown`. GastrOS Web uses a standard two-state Present? checkbox (`present` vs unset/`null`) for clarity and speed in the browser.
2. **`showAs(splash,smart)` positioning:** Upstream `AutoHideForm` opens a borderless floating WinForms popup anchored near the button that auto-hides on focus loss. The web version renders a centered accessible modal dialog with Done/Clear controls.
3. **`showValueContext(organise)`:** Upstream inserts separator rows (`"------ description ------"`) into a WinForms ComboBox. The web version uses native HTML `<optgroup label="...">` elements.
4. **`grid(detailedEditor, ...)`:** Upstream Vital Signs opens a separate WinForms sub-editor dialog per row, whereas Adverse Reactions uses inline `cellEditable`. The web version provides inline cell editing for both grids while computing the `BP` composite column live.
5. **`formAspects(width,height)`:** Pixel window dimensions are recorded and shown in the Directive Inspector rather than constraining the responsive browser viewport to fixed pixels.
6. **Composition export:** Upstream serialises via Ocean's `OpenEHR.dll` (`EhrSerialiser`) to openEHR XML. GastrOS Web exports pruned **Canonical openEHR RM JSON** and **Flat JSON** directly in the browser.
7. **Turkish template upstream quirk:** `MST_v2-LowerGIS.tr-TR.opt` leaves 35 `Present?` labels untranslated (`*Present?(en)`) in the upstream OPT; these are rendered verbatim from the template.

## Development & Tests

```bash
npm install
npm test        # Parses all 7 OPTs, verifies 1,002 EN directives & 200 core concepts, smoke-renders UI
npm run dev     # Start local Vite dev server
npm run build   # Type-check and build static bundle into dist/
```
