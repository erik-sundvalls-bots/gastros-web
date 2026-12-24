import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseOptXml, computeDirectiveStats, type ParsedOpt } from "../src/opt/parser";

const OPTS_DIR = path.resolve(__dirname, "../public/opts");

const ALL_OPT_FILES = [
  "MST_v2-UpperGIS.opt",
  "MST_v2-UpperGIS.tr-TR.opt",
  "MST_v2-LowerGIS.opt",
  "MST_v2-LowerGIS.tr-TR.opt",
  "MST_v2-ERCP.opt",
  "MST_v2-ERCP.tr-TR.opt",
  "MST_v2.opt",
];

const parsedCache = new Map<string, ParsedOpt>();
function loadOpt(filename: string): ParsedOpt {
  let cached = parsedCache.get(filename);
  if (!cached) {
    const xml = fs.readFileSync(path.join(OPTS_DIR, filename), "utf8");
    cached = parseOptXml(xml);
    parsedCache.set(filename, cached);
  }
  return cached;
}

describe("GastrOS OPT parser and directive counts", () => {
  it("parses all 7 operational templates cleanly", () => {
    for (const file of ALL_OPT_FILES) {
      const opt = loadOpt(file);
      expect(opt.templateId).toBeTruthy();
      expect(opt.root.rmType).toBe("COMPOSITION");
      expect(opt.root.children.length).toBeGreaterThan(0);
      expect(opt.annotations.length).toBeGreaterThan(100);
    }
  });

  it("matches the exact 1,002 directive counts across the 3 English exam templates", () => {
    const upper = computeDirectiveStats(loadOpt("MST_v2-UpperGIS.opt"));
    const lower = computeDirectiveStats(loadOpt("MST_v2-LowerGIS.opt"));
    const ercp = computeDirectiveStats(loadOpt("MST_v2-ERCP.opt"));

    expect(upper.totalDirectives).toBe(439);
    expect(lower.totalDirectives).toBe(230);
    expect(ercp.totalDirectives).toBe(333);
    expect(upper.totalDirectives + lower.totalDirectives + ercp.totalDirectives).toBe(1002);

    // Per-directive sums across the 3 EN exam templates
    const sum = (k: keyof typeof upper.byDirective) =>
      upper.byDirective[k] + lower.byDirective[k] + ercp.byDirective[k];

    expect(sum("isCoreConcept")).toBe(274);
    expect(sum("showAs")).toBe(218);
    expect(sum("showWithParent")).toBe(218);
    expect(sum("alternateStyle")).toBe(81);
    expect(sum("showValueContext")).toBe(72);
    expect(sum("isOrganiser")).toBe(68);
    expect(sum("break")).toBe(46);
    expect(sum("showInstances")).toBe(6);
    expect(sum("formAspects")).toBe(6);
    expect(sum("showText")).toBe(6);
    expect(sum("grid")).toBe(6);
    expect(sum("showDescription")).toBe(1);
    expect(sum("hideOnGUI")).toBe(0);
    expect(sum("hideChildren")).toBe(0);
  });

  it("identifies exactly 200 distinct MST core concepts across the 3 English exam templates", () => {
    const union = new Set<string>();
    for (const file of ["MST_v2-UpperGIS.opt", "MST_v2-LowerGIS.opt", "MST_v2-ERCP.opt"]) {
      const stats = computeDirectiveStats(loadOpt(file));
      for (const k of stats.coreConceptKeys) union.add(k);
    }
    expect(union.size).toBe(200);
  });

  it("resolves every English annotation path to a real OPT node", () => {
    for (const file of ["MST_v2-UpperGIS.opt", "MST_v2-LowerGIS.opt", "MST_v2-ERCP.opt"]) {
      const opt = loadOpt(file);
      let unresolved = 0;
      for (const ann of opt.annotations) {
        if (!opt.nodesByPath.has(ann.path)) unresolved++;
      }
      expect(unresolved).toBe(0);
    }
  });
});
