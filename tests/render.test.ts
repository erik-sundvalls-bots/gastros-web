import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseOptXml } from "../src/opt/parser";
import { mountApp } from "../src/main";
import { buildCanonicalComposition, buildFlatComposition } from "../src/export/composition";
import { formatReportPlainText } from "../src/export/report";
import { loadDemoCase } from "../src/model/formState";

const UPPER_OPT = fs.readFileSync(
  path.resolve(__dirname, "../public/opts/MST_v2-UpperGIS.opt"),
  "utf8"
);

describe("GastrOS Web UI smoke render & workflow", () => {
  it("hides Directive Inspector, technical badges, and openEHR JSON by default and reveals them via Menu -> Developer / Model View", () => {
    const opt = parseOptXml(UPPER_OPT);
    const root = document.createElement("div");
    document.body.appendChild(root);

    const app = mountApp(root, opt);

    // Default clinical view hides all technical model/directive UI
    expect(app.state.showInspector).toBe(false);
    expect(root.querySelector(".inspector-pane")).toBeNull();
    expect(root.querySelectorAll(".dir-chip").length).toBe(0);
    expect(root.querySelector(".arch-tag")).toBeNull();

    // Report view also hides openEHR JSON panel by default
    app.state.viewMode = "report";
    app.render();
    expect(root.querySelector(".report-card")).not.toBeNull();
    expect(root.querySelector(".export-card")).toBeNull();

    // Switch back to Data Entry and enable Developer / Model View via hamburger menu
    app.state.viewMode = "entry";
    app.render();
    const menuBtn = root.querySelector<HTMLButtonElement>(".btn-menu");
    expect(menuBtn).not.toBeNull();
    menuBtn!.click();

    const devToggle = root.querySelector<HTMLButtonElement>('[data-action="toggle-dev-mode"]');
    expect(devToggle).not.toBeNull();
    devToggle!.click();

    expect(app.state.showInspector).toBe(true);
    expect(root.querySelector(".inspector-pane")).not.toBeNull();
    expect(root.querySelectorAll(".dir-chip").length).toBeGreaterThan(0);
    expect(root.querySelector(".arch-tag")).not.toBeNull();

    // In Developer / Model View, Report view includes openEHR JSON export
    app.state.viewMode = "report";
    app.render();
    expect(root.querySelector(".export-card")).not.toBeNull();
    expect(root.querySelector(".json-pre")?.textContent).toContain("COMPOSITION");

    root.remove();
  });

  it("renders UpperGIS findings, gates core concepts with Present?, shows Site(s) on demand, opens splash popup, and exports report + openEHR JSON", () => {
    const opt = parseOptXml(UPPER_OPT);
    const root = document.createElement("div");
    document.body.appendChild(root);

    const app = mountApp(root, opt);

    // 1. Organiser frames and core concepts render
    const organisers = root.querySelectorAll(".organiser-box");
    expect(organisers.length).toBeGreaterThan(0);

    const coreCheckboxes = root.querySelectorAll<HTMLInputElement>(".core-checkbox");
    expect(coreCheckboxes.length).toBeGreaterThan(10);

    // 2. Initially attributes and Site(s) triggers are hidden until Present? is checked (matching original C#)
    expect(root.querySelectorAll(".core-attrs").length).toBe(0);
    expect(root.querySelectorAll(".btn-splash").length).toBe(0);

    // 3. Check a core concept Present? gate (e.g. Dilated / Stenosis)
    const targetCheckbox = coreCheckboxes[1];
    targetCheckbox.checked = true;
    targetCheckbox.dispatchEvent(new Event("change", { bubbles: true }));

    // Concept should be marked present and Site(s) trigger revealed if present on that concept
    expect(root.querySelectorAll(".core-concept.is-present").length).toBe(1);

    // 4. Open a showAs(splash,smart) popup on the present core concept
    const splashBtn = root.querySelector<HTMLButtonElement>(".core-concept.is-present .btn-splash");
    if (splashBtn) {
      splashBtn.click();
      const modal = root.querySelector(".splash-modal");
      expect(modal).not.toBeNull();
      const firstSite = modal!.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (firstSite) {
        firstSite.checked = true;
        firstSite.dispatchEvent(new Event("change", { bubbles: true }));
      }
      modal!.querySelector<HTMLButtonElement>(".btn-primary")?.click();
    }

    // 5. Load demo case & verify canonical + flat openEHR composition + report
    loadDemoCase(opt, app.state.store, "UpperGIS");
    const canonical = buildCanonicalComposition(opt, app.state.store);
    expect(canonical._type).toBe("COMPOSITION");
    expect(Array.isArray(canonical.content)).toBe(true);
    expect((canonical.content as unknown[]).length).toBeGreaterThan(0);

    const flat = buildFlatComposition(opt, app.state.store);
    expect(flat["ctx/template_id"]).toBe("MST_v2-UpperGIS");
    expect(Object.keys(flat).length).toBeGreaterThan(10);

    const reportTxt = formatReportPlainText(opt, app.state.store);
    expect(reportTxt).toContain("ENDOSCOPY REPORT");
    expect(reportTxt).toContain("ESGE 1995 / WEO 2008");

    // 6. Switch to report view and verify clean clinical report DOM
    app.state.viewMode = "report";
    app.render();
    expect(root.querySelector(".report-card")).not.toBeNull();

    root.remove();
  });
});
