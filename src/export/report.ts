import type { OptNode, ParsedOpt } from "../opt/parser";
import { hasDirective, getDirective } from "../opt/parser";
import type { FormStore } from "../model/formState";
import { isEmptyValue } from "../model/formState";

export interface ReportFinding {
  organ: string;
  organiser: string;
  term: string;
  sites: string[];
  attributes: { label: string; value: string }[];
}

export interface ReportData {
  templateId: string;
  language: string;
  examFindings: ReportFinding[];
  otherEntries: { section: string; items: { label: string; value: string }[] }[];
  gridTables: { title: string; columns: string[]; rows: Record<string, string>[] }[];
}

export function formatElementValue(node: OptNode, store: FormStore, instancePrefix = ""): string {
  const val = store.getValue(node.path, instancePrefix);
  if (!val || isEmptyValue(val)) return "";
  const vc = node.valueConstraint;
  if (!vc) return val.text ?? "";

  if (vc.valueRmType === "DV_CODED_TEXT") {
    const opts = vc.codedOptions ?? [];
    if (val.codes && val.codes.length > 0) {
      return val.codes
        .map((c) => opts.find((o) => o.code === c)?.text ?? c)
        .join(", ");
    }
    if (val.code) {
      return opts.find((o) => o.code === val.code)?.text ?? val.code;
    }
    return "";
  }
  if (vc.valueRmType === "DV_QUANTITY") {
    if (val.magnitude === undefined) return "";
    return String(val.magnitude) + (val.units ? " " + val.units : "");
  }
  if (vc.valueRmType === "DV_COUNT") {
    return val.magnitude !== undefined ? String(val.magnitude) : "";
  }
  if (vc.valueRmType === "DV_BOOLEAN") {
    return val.bool === undefined ? "" : val.bool ? "Yes" : "No";
  }
  return val.text ?? "";
}

export function buildReportData(opt: ParsedOpt, store: FormStore): ReportData {
  const examFindings: ReportFinding[] = [];
  const otherMap = new Map<string, { label: string; value: string }[]>();
  const gridTables: { title: string; columns: string[]; rows: Record<string, string>[] }[] = [];

  function addOther(section: string, label: string, value: string) {
    if (!value) return;
    let list = otherMap.get(section);
    if (!list) {
      list = [];
      otherMap.set(section, list);
    }
    list.push({ label, value });
  }

  function walk(
    node: OptNode,
    currentSection: string,
    currentOrganiser: string,
    instancePrefix: string
  ) {
    if (node.disabled) return;

    const gridDir = getDirective(node, "grid");
    if (gridDir?.grid) {
      const rows = store
        .getGridRows(node.path)
        .filter((r) => Object.values(r).some((v) => v.trim() !== ""));
      if (rows.length > 0) {
        const columns = gridDir.grid.columns.map((c) => c.name);
        gridTables.push({ title: node.label, columns, rows });
      }
      return;
    }

    if (hasDirective(node, "isCoreConcept")) {
      if (!store.isCoreConceptPresent(node, instancePrefix)) return;
      const sites: string[] = [];
      const attributes: { label: string; value: string }[] = [];
      for (const child of node.children) {
        if (child.disabled || child.rmType !== "ELEMENT") continue;
        if (child.valueConstraint?.isPresenceGate) continue;
        const formatted = formatElementValue(child, store, instancePrefix);
        if (!formatted) continue;
        if (hasDirective(child, "showAs") || hasDirective(child, "showWithParent")) {
          sites.push(formatted);
        } else {
          attributes.push({ label: child.label, value: formatted });
        }
      }
      examFindings.push({
        organ: currentSection,
        organiser: currentOrganiser || "Findings",
        term: node.label,
        sites,
        attributes,
      });
      return;
    }

    const instDir = getDirective(node, "showInstances");
    if (instDir) {
      const count = store.getInstanceCount(node);
      for (let i = 0; i < count; i++) {
        const pref = instancePrefix + "#" + node.path + "[" + i + "]";
        const parts: string[] = [];
        for (const c of node.children) {
          if (c.disabled || c.rmType !== "ELEMENT") continue;
          const v = formatElementValue(c, store, pref);
          if (v) parts.push(c.label + ": " + v);
        }
        if (parts.length > 0) {
          addOther(currentSection, node.label + " #" + (i + 1), parts.join(" — "));
        }
      }
      return;
    }

    if (node.rmType === "ELEMENT") {
      const v = formatElementValue(node, store, instancePrefix);
      if (v) {
        const lbl = currentOrganiser ? currentOrganiser + " — " + node.label : node.label;
        addOther(currentSection, lbl, v);
      }
      return;
    }

    const nextSection =
      node.archetypeId &&
      (node.archetypeId.includes("mst_findings_") ||
        node.archetypeId.includes("mst_procedures") ||
        node.archetypeId.includes("mst_diagnoses") ||
        node.archetypeId.includes("mst_exam_characteristics") ||
        node.archetypeId.includes("mst_reasons_") ||
        node.archetypeId.includes("mst_complications"))
        ? node.label
        : currentSection;

    const nextOrganiser = hasDirective(node, "isOrganiser") ? node.label : currentOrganiser;

    for (const child of node.children) {
      walk(child, nextSection, nextOrganiser, instancePrefix);
    }
  }

  walk(opt.root, opt.concept || "Endoscopy Report", "", "");

  const otherEntries = Array.from(otherMap.entries()).map(([section, items]) => ({
    section,
    items,
  }));

  return {
    templateId: opt.templateId,
    language: opt.language,
    examFindings,
    otherEntries,
    gridTables,
  };
}

export function formatReportPlainText(opt: ParsedOpt, store: FormStore): string {
  const data = buildReportData(opt, store);
  const m = store.meta;
  const lines: string[] = [];
  lines.push("ENDOSCOPY REPORT (" + data.templateId + ")");
  lines.push("=".repeat(56));
  lines.push("Patient: " + m.patientName + " (" + m.patientId + ") | DOB: " + m.dateOfBirth + " | Sex: " + m.sex);
  lines.push("Exam Date: " + m.examDate + " | Endoscopist: " + m.endoscopist);
  lines.push("Department: " + m.department + " | Instrument: " + m.instrument);
  lines.push("");

  if (data.otherEntries.length > 0) {
    for (const sec of data.otherEntries) {
      lines.push("[" + sec.section + "]");
      for (const item of sec.items) {
        lines.push("  - " + item.label + ": " + item.value);
      }
      lines.push("");
    }
  }

  if (data.examFindings.length > 0) {
    lines.push("[ENDOSCOPIC FINDINGS & PROCEDURES]");
    let lastOrgan = "";
    for (const f of data.examFindings) {
      if (f.organ !== lastOrgan) {
        lines.push("  " + f.organ.toUpperCase());
        lastOrgan = f.organ;
      }
      const siteStr = f.sites.length > 0 ? " [Site: " + f.sites.join("; ") + "]" : "";
      const attrStr =
        f.attributes.length > 0
          ? " — " + f.attributes.map((a) => a.label + ": " + a.value).join("; ")
          : "";
      lines.push("    • (" + f.organiser + ") " + f.term + siteStr + attrStr);
    }
    lines.push("");
  } else {
    lines.push("[ENDOSCOPIC FINDINGS]");
    lines.push("  No findings marked as Present.");
    lines.push("");
  }

  for (const tbl of data.gridTables) {
    lines.push("[" + tbl.title + "]");
    for (const r of tbl.rows) {
      const cells = tbl.columns
        .map((c) => (r[c] ? c + "=" + r[c] : ""))
        .filter(Boolean)
        .join(", ");
      if (cells) lines.push("  - " + cells);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("Minimal Standard Terminology for Gastrointestinal Endoscopy (MST v2) © ESGE 1995 / WEO 2008.");
  return lines.join("\n");
}
