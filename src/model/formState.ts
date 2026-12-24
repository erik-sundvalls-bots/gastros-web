import type { OptNode, ParsedOpt } from "../opt/parser";
import { hasDirective, getDirective } from "../opt/parser";

export type ExamKind = "UpperGIS" | "LowerGIS" | "ERCP";
export type ExamLang = "en" | "tr";

export interface PatientExamMeta {
  patientName: string;
  patientId: string;
  dateOfBirth: string;
  sex: string;
  examDate: string;
  endoscopist: string;
  department: string;
  instrument: string;
}

export interface ElementValue {
  /** Single coded option code (DV_CODED_TEXT) */
  code?: string;
  /** Multiple coded option codes (for occurrences.upper !== 1, e.g. Site(s) splash or multi-choice) */
  codes?: string[];
  /** Free text (DV_TEXT) or date string (DV_DATE_TIME) */
  text?: string;
  /** Numeric magnitude (DV_COUNT / DV_QUANTITY) */
  magnitude?: number;
  /** Units for DV_QUANTITY */
  units?: string;
  /** Boolean for DV_BOOLEAN */
  bool?: boolean;
}

export type GridRow = Record<string, string>;

export class FormStore {
  meta: PatientExamMeta;
  values = new Map<string, ElementValue>();
  gridRows = new Map<string, GridRow[]>();
  instanceCounts = new Map<string, number>();

  constructor() {
    this.meta = defaultMeta();
  }

  reset(): void {
    this.values.clear();
    this.gridRows.clear();
    this.instanceCounts.clear();
    this.meta = defaultMeta();
  }

  key(path: string, instancePrefix = ""): string {
    return instancePrefix ? instancePrefix + "|" + path : path;
  }

  getValue(path: string, instancePrefix = ""): ElementValue | undefined {
    return this.values.get(this.key(path, instancePrefix));
  }

  setValue(path: string, val: ElementValue | undefined, instancePrefix = ""): void {
    const k = this.key(path, instancePrefix);
    if (!val || isEmptyValue(val)) {
      this.values.delete(k);
    } else {
      this.values.set(k, val);
    }
  }

  getInstanceCount(node: OptNode): number {
    const existing = this.instanceCounts.get(node.path);
    if (existing !== undefined) return existing;
    const d = getDirective(node, "showInstances");
    return d?.instances ?? 1;
  }

  setInstanceCount(path: string, count: number): void {
    this.instanceCounts.set(path, Math.max(1, count));
  }

  getGridRows(sectionPath: string): GridRow[] {
    let rows = this.gridRows.get(sectionPath);
    if (!rows) {
      rows = [];
      this.gridRows.set(sectionPath, rows);
    }
    return rows;
  }

  addGridRow(sectionPath: string, row: GridRow = {}): void {
    const rows = this.getGridRows(sectionPath);
    rows.push(row);
  }

  removeGridRow(sectionPath: string, index: number): void {
    const rows = this.getGridRows(sectionPath);
    rows.splice(index, 1);
  }

  /** Find the Present? gate ELEMENT child of a core concept CLUSTER */
  findPresenceChild(coreNode: OptNode): OptNode | undefined {
    return coreNode.children.find(
      (c) => !c.disabled && c.rmType === "ELEMENT" && c.valueConstraint?.isPresenceGate
    );
  }

  isCoreConceptPresent(coreNode: OptNode, instancePrefix = ""): boolean {
    const pChild = this.findPresenceChild(coreNode);
    if (!pChild) return false;
    const val = this.getValue(pChild.path, instancePrefix);
    if (!val?.code) return false;
    const opt = pChild.valueConstraint?.codedOptions?.find((o) => o.code === val.code);
    return opt?.presenceKind === "present";
  }

  getCoreConceptPresenceKind(
    coreNode: OptNode,
    instancePrefix = ""
  ): "null" | "present" | "absent" | "unknown" {
    const pChild = this.findPresenceChild(coreNode);
    if (!pChild) return "null";
    const val = this.getValue(pChild.path, instancePrefix);
    if (!val?.code) return "null";
    const opt = pChild.valueConstraint?.codedOptions?.find((o) => o.code === val.code);
    return opt?.presenceKind ?? "null";
  }

  setCoreConceptPresent(coreNode: OptNode, present: boolean, instancePrefix = ""): void {
    const pChild = this.findPresenceChild(coreNode);
    if (!pChild || !pChild.valueConstraint?.codedOptions) return;
    const targetKind = present ? "present" : "null";
    const opt = pChild.valueConstraint.codedOptions.find((o) => o.presenceKind === targetKind);
    if (present && opt) {
      this.setValue(pChild.path, { code: opt.code }, instancePrefix);
    } else {
      this.setValue(pChild.path, undefined, instancePrefix);
    }
  }

  countPopulatedInSubtree(node: OptNode, instancePrefix = ""): number {
    if (node.disabled) return 0;
    if (getDirective(node, "grid")) {
      return this.getGridRows(node.path).filter((r) =>
        Object.values(r).some((v) => v.trim() !== "")
      ).length;
    }
    if (hasDirective(node, "isCoreConcept")) {
      return this.isCoreConceptPresent(node, instancePrefix) ? 1 : 0;
    }
    if (node.rmType === "ELEMENT") {
      const val = this.getValue(node.path, instancePrefix);
      return val && !isEmptyValue(val) ? 1 : 0;
    }
    const instDir = getDirective(node, "showInstances");
    if (instDir) {
      const count = this.getInstanceCount(node);
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const pref = instancePrefix + "#" + node.path + "[" + i + "]";
        for (const c of node.children) sum += this.countPopulatedInSubtree(c, pref);
      }
      return sum;
    }
    let total = 0;
    for (const c of node.children) total += this.countPopulatedInSubtree(c, instancePrefix);
    return total;
  }
}

export function isEmptyValue(val: ElementValue): boolean {
  if (val.code && val.code.trim() !== "") return false;
  if (val.codes && val.codes.length > 0) return false;
  if (val.text && val.text.trim() !== "") return false;
  if (val.magnitude !== undefined && !Number.isNaN(val.magnitude)) return false;
  if (val.bool !== undefined) return false;
  return true;
}

export function defaultMeta(): PatientExamMeta {
  return {
    patientName: "Demo Patient",
    patientId: "PAT-2026-0042",
    dateOfBirth: "1968-05-14",
    sex: "Male",
    examDate: "2026-12-24T09:30",
    endoscopist: "Dr. A. Endoscopist",
    department: "GI Endoscopy Unit",
    instrument: "Olympus GIF-H190",
  };
}

/**
 * Populates a realistic sample case for the loaded OPT so reviewers can immediately
 * explore populated core concepts, splash Site(s), grids, reports, and openEHR JSON.
 */
export function loadDemoCase(opt: ParsedOpt, store: FormStore, exam: ExamKind): void {
  store.reset();
  store.meta = {
    patientName: exam === "ERCP" ? "K. Lindqvist" : exam === "LowerGIS" ? "M. Holm" : "E. Bergstrom",
    patientId: exam === "ERCP" ? "PAT-2026-0198" : exam === "LowerGIS" ? "PAT-2026-0114" : "PAT-2026-0042",
    dateOfBirth: exam === "ERCP" ? "1957-11-03" : "1968-05-14",
    sex: exam === "LowerGIS" ? "Female" : "Male",
    examDate: "2026-12-24T09:30",
    endoscopist: "Dr. A. Endoscopist",
    department: "GI Endoscopy Unit",
    instrument: exam === "ERCP" ? "Olympus TJF-Q190V" : exam === "LowerGIS" ? "Olympus CF-HQ190L" : "Olympus GIF-H190",
  };

  const coreNodes: OptNode[] = [];
  const gridSections: OptNode[] = [];
  const diagnosisClusters: OptNode[] = [];

  function walk(n: OptNode) {
    if (n.disabled) return;
    if (hasDirective(n, "isCoreConcept")) coreNodes.push(n);
    if (getDirective(n, "grid")) gridSections.push(n);
    if (getDirective(n, "showInstances")) diagnosisClusters.push(n);
    for (const c of n.children) walk(c);
  }
  walk(opt.root);

  const pickedArchetypes = new Set<string>();
  const picked: OptNode[] = [];
  for (const cn of coreNodes) {
    const hasSplash = cn.children.some((c) => !c.disabled && hasDirective(c, "showAs"));
    const attrs = cn.children.filter(
      (c) => !c.disabled && c.rmType === "ELEMENT" && !c.valueConstraint?.isPresenceGate && !hasDirective(c, "showAs")
    );
    if (hasSplash && attrs.length > 0 && !pickedArchetypes.has(cn.enclosingArchetypeId)) {
      picked.push(cn);
      pickedArchetypes.add(cn.enclosingArchetypeId);
      if (picked.length >= 3) break;
    }
  }
  if (picked.length < 2) {
    for (const cn of coreNodes) {
      if (picked.includes(cn)) continue;
      const hasSplash = cn.children.some((c) => !c.disabled && hasDirective(c, "showAs"));
      if (hasSplash) {
        picked.push(cn);
        if (picked.length >= 3) break;
      }
    }
  }

  for (const cn of picked) {
    store.setCoreConceptPresent(cn, true);
    for (const child of cn.children) {
      if (child.disabled || child.rmType !== "ELEMENT" || child.valueConstraint?.isPresenceGate) continue;
      const vc = child.valueConstraint;
      if (!vc) continue;
      if (hasDirective(child, "showAs") && vc.codedOptions && vc.codedOptions.length > 0) {
        const chosen = vc.codedOptions.slice(0, Math.min(2, vc.codedOptions.length)).map((o) => o.code);
        store.setValue(child.path, { codes: chosen });
      } else if (vc.valueRmType === "DV_CODED_TEXT" && vc.codedOptions && vc.codedOptions.length > 0) {
        const firstReal = vc.codedOptions.find((o) => o.code !== "") ?? vc.codedOptions[0];
        if (firstReal) store.setValue(child.path, { code: firstReal.code });
      } else if (vc.valueRmType === "DV_QUANTITY" && vc.quantityUnits && vc.quantityUnits.length > 0) {
        store.setValue(child.path, { magnitude: 12, units: vc.quantityUnits[0].units });
      } else if (vc.valueRmType === "DV_COUNT") {
        store.setValue(child.path, { magnitude: 2 });
      } else if (vc.valueRmType === "DV_TEXT") {
        store.setValue(child.path, { text: "Well-demarcated mucosal lesion" });
      }
    }
  }

  if (diagnosisClusters.length > 0) {
    const diagCluster = diagnosisClusters[0];
    const pref = "#" + diagCluster.path + "[0]";
    for (const child of diagCluster.children) {
      if (child.disabled || child.rmType !== "ELEMENT") continue;
      const vc = child.valueConstraint;
      if (vc?.valueRmType === "DV_CODED_TEXT" && vc.codedOptions && vc.codedOptions.length > 0) {
        store.setValue(child.path, { code: vc.codedOptions[0].code }, pref);
      }
    }
  }

  const vitalSection = gridSections.find((s) => s.archetypeId?.includes("vital_signs"));
  if (vitalSection) {
    store.addGridRow(vitalSection.path, {
      Systolic: "128",
      Diastolic: "78",
      Pulse: "72",
      Position: "Left lateral",
      Description: "Baseline pre-sedation",
    });
  }
}
