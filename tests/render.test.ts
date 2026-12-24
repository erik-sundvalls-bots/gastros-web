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
  it("renders UpperGIS findings, gates core concepts with Present?, opens splash popup, and exports report + openEHR JSON", () => {
    const opt = parseOptXml(UPPER_OPT);
    const root = document.createElement("div");
    document.body.appendChild(root);

    const app = mountApp(root, opt);

    // 1. Organiser frames and core concepts render
    const organisers = root.querySelectorAll(".organiser-box");
    expect(organisers.length).toBeGreaterThan(0);

    const coreCheckboxes = root.querySelectorAll<HTMLInputElement>(".core-checkbox");
    expect(coreCheckboxes.length).toBeGreaterThan(10);

    // 2. Initially attributes are hidden until Present? is checked
    expect(root.querySelectorAll(".core-attrs").length).toBe(0);

    // 3. Check a core concept Present? gate
    const targetCheckbox = coreCheckboxes[1];
    targetCheckbox.checked = true;
    targetCheckbox.dispatchEvent(new Event("change", { bubbles: true }));

    // Attributes should now be revealed or concept marked present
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

    // 6. Switch to report view and verify DOM
    app.state.viewMode = "report";
    app.render();
    expect(root.querySelector(".report-card")).not.toBeNull();
    expect(root.querySelector(".json-pre")?.textContent).toContain("COMPOSITION");

    root.remove();
  });
});
