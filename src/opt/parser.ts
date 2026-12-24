import { parseDirectives, type ParsedDirective, type DirectiveName } from "./directives";

export interface TermDefinition {
  code: string;
  text: string;
  description: string;
}

export interface CodedOption {
  code: string;
  text: string;
  description: string;
  terminologyId: string;
  presenceKind?: "null" | "present" | "absent" | "unknown";
}

export interface QuantityUnitOption {
  units: string;
  min?: number;
  max?: number;
  precision?: number;
}

export interface ElementConstraint {
  valueRmType:
    | "DV_CODED_TEXT"
    | "DV_TEXT"
    | "DV_COUNT"
    | "DV_QUANTITY"
    | "DV_DATE_TIME"
    | "DV_BOOLEAN"
    | string;
  codedOptions?: CodedOption[];
  isPresenceGate?: boolean;
  quantityUnits?: QuantityUnitOption[];
  countRange?: { min?: number; max?: number };
}

export interface OptNode {
  path: string;
  rmType: string;
  nodeId: string;
  archetypeId?: string;
  enclosingArchetypeId: string;
  rmAttributeName?: string;
  label: string;
  description: string;
  occurrences: { lower: number; upper: number | null };
  disabled: boolean;
  directives: ParsedDirective[];
  rawAnnotation?: string;
  valueConstraint?: ElementConstraint;
  children: OptNode[];
}

export interface RawAnnotation {
  path: string;
  id: string;
  raw: string;
  directives: ParsedDirective[];
}

export interface ParsedOpt {
  templateId: string;
  concept: string;
  language: string;
  purpose: string;
  uid: string;
  root: OptNode;
  nodesByPath: Map<string, OptNode>;
  annotations: RawAnnotation[];
}

function directChildren(el: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (child.localName === localName) out.push(child);
  }
  return out;
}

function firstChild(el: Element, localName: string): Element | null {
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (child.localName === localName) return child;
  }
  return null;
}

function childText(el: Element, localName: string): string {
  const c = firstChild(el, localName);
  return c?.textContent?.trim() ?? "";
}

function parseOccurrences(el: Element): { lower: number; upper: number | null } {
  const occ = firstChild(el, "occurrences");
  if (!occ) return { lower: 0, upper: 1 };
  const lower = parseInt(childText(occ, "lower") || "0", 10);
  const upperUnbounded = childText(occ, "upper_unbounded") === "true";
  if (upperUnbounded) return { lower, upper: null };
  const upperStr = childText(occ, "upper");
  const upper = upperStr !== "" ? parseInt(upperStr, 10) : 1;
  return { lower: Number.isFinite(lower) ? lower : 0, upper: Number.isFinite(upper) ? upper : 1 };
}

function parseTermDefinitions(archetypeRootEl: Element): Map<string, TermDefinition> {
  const map = new Map<string, TermDefinition>();
  for (const td of directChildren(archetypeRootEl, "term_definitions")) {
    const code = td.getAttribute("code") || "";
    if (!code) continue;
    let text = "";
    let description = "";
    for (const item of directChildren(td, "items")) {
      const id = item.getAttribute("id");
      if (id === "text") text = item.textContent?.trim() ?? "";
      else if (id === "description") description = item.textContent?.trim() ?? "";
    }
    map.set(code, { code, text, description });
  }
  return map;
}

function detectPresenceKind(description: string): "null" | "present" | "absent" | "unknown" | undefined {
  const m = description.match(/Presences*=s*(null|present|absent|unknown)/i);
  if (!m) return undefined;
  return m[1].toLowerCase() as "null" | "present" | "absent" | "unknown";
}

function parseElementConstraint(
  elemEl: Element,
  terms: Map<string, TermDefinition>
): ElementConstraint | undefined {
  for (const attr of directChildren(elemEl, "attributes")) {
    if (childText(attr, "rm_attribute_name") !== "value") continue;
    const valObj = firstChild(attr, "children");
    if (!valObj) continue;
    const valueRmType = childText(valObj, "rm_type_name");

    if (valueRmType === "DV_CODED_TEXT") {
      const codedOptions: CodedOption[] = [];
      let isPresenceGate = false;
      for (const vAttr of directChildren(valObj, "attributes")) {
        if (childText(vAttr, "rm_attribute_name") !== "defining_code") continue;
        const codePhrase = firstChild(vAttr, "children");
        if (!codePhrase) continue;
        const termIdEl = firstChild(codePhrase, "terminology_id");
        const terminologyId = termIdEl ? childText(termIdEl, "value") : "local";
        for (const cl of directChildren(codePhrase, "code_list")) {
          const code = cl.textContent?.trim() ?? "";
          if (!code) continue;
          const term = terms.get(code);
          const text = term?.text ?? code;
          const description = term?.description ?? "";
          const presenceKind = detectPresenceKind(description);
          if (presenceKind) isPresenceGate = true;
          codedOptions.push({ code, text, description, terminologyId, presenceKind });
        }
      }
      return { valueRmType, codedOptions, isPresenceGate };
    }

    if (valueRmType === "DV_QUANTITY") {
      const quantityUnits: QuantityUnitOption[] = [];
      for (const listEl of directChildren(valObj, "list")) {
        const units = childText(listEl, "units");
        const mag = firstChild(listEl, "magnitude");
        const prec = firstChild(listEl, "precision");
        const opt: QuantityUnitOption = { units };
        if (mag) {
          const lo = childText(mag, "lower");
          const hi = childText(mag, "upper");
          if (lo !== "") opt.min = parseFloat(lo);
          if (hi !== "") opt.max = parseFloat(hi);
        }
        if (prec) {
          const lo = childText(prec, "lower");
          if (lo !== "") opt.precision = parseInt(lo, 10);
        }
        quantityUnits.push(opt);
      }
      return { valueRmType, quantityUnits };
    }

    if (valueRmType === "DV_COUNT") {
      const countRange: { min?: number; max?: number } = {};
      for (const vAttr of directChildren(valObj, "attributes")) {
        if (childText(vAttr, "rm_attribute_name") !== "magnitude") continue;
        const prim = firstChild(vAttr, "children");
        const item = prim ? firstChild(prim, "item") : null;
        const range = item ? firstChild(item, "range") : null;
        if (range) {
          const lo = childText(range, "lower");
          const hi = childText(range, "upper");
          if (lo !== "") countRange.min = parseInt(lo, 10);
          if (hi !== "") countRange.max = parseInt(hi, 10);
        }
      }
      return { valueRmType, countRange };
    }

    return { valueRmType };
  }
  return undefined;
}

export function parseOptXml(xmlString: string): ParsedOpt {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, "application/xml");
  const parseError = doc.querySelector("parsererror");
  if (parseError) {
    throw new Error("Failed to parse OPT XML: " + (parseError.textContent || "unknown error"));
  }

  const rootEl = doc.documentElement;
  const templateId = childText(firstChild(rootEl, "template_id") ?? rootEl, "value");
  const concept = childText(rootEl, "concept");
  const uid = childText(firstChild(rootEl, "uid") ?? rootEl, "value");
  const langEl = firstChild(rootEl, "language");
  const language = langEl ? childText(langEl, "code_string") : "en";

  let purpose = "";
  const descEl = firstChild(rootEl, "description");
  if (descEl) {
    const detailsEl = firstChild(descEl, "details");
    if (detailsEl) purpose = childText(detailsEl, "purpose");
  }

  // Parse all <annotations>
  const annotations: RawAnnotation[] = [];
  const annotationsByPath = new Map<string, RawAnnotation>();
  for (const annEl of directChildren(rootEl, "annotations")) {
    const path = annEl.getAttribute("path") || "";
    for (const itemEl of directChildren(annEl, "items")) {
      const id = itemEl.getAttribute("id") || "default";
      const raw = itemEl.textContent?.trim() ?? "";
      const directives = parseDirectives(raw);
      const record: RawAnnotation = { path, id, raw, directives };
      annotations.push(record);
      if (id === "default") {
        const existing = annotationsByPath.get(path);
        if (existing) {
          existing.raw = existing.raw + "; " + raw;
          existing.directives = [...existing.directives, ...directives];
        } else {
          annotationsByPath.set(path, { ...record });
        }
      }
    }
  }

  const defEl = firstChild(rootEl, "definition");
  if (!defEl) {
    throw new Error("OPT XML missing <definition> element");
  }

  const nodesByPath = new Map<string, OptNode>();

  function walk(
    el: Element,
    path: string,
    rmAttributeName: string | undefined,
    enclosingArchId: string,
    terms: Map<string, TermDefinition>,
    parentDisabled: boolean
  ): OptNode {
    const rmType = childText(el, "rm_type_name");
    const nodeId = childText(el, "node_id");
    const xsiType =
      el.getAttribute("xsi:type") ||
      el.getAttributeNS("http://www.w3.org/2001/XMLSchema-instance", "type") ||
      "";
    const archIdEl = firstChild(el, "archetype_id");
    const archetypeId = archIdEl ? childText(archIdEl, "value") : undefined;

    let currentArchId = enclosingArchId;
    let currentTerms = terms;
    if ((xsiType === "C_ARCHETYPE_ROOT" || archetypeId) && archetypeId) {
      currentArchId = archetypeId;
      currentTerms = parseTermDefinitions(el);
    }

    const occurrences = parseOccurrences(el);
    const disabled = parentDisabled || occurrences.upper === 0;

    const termDef = nodeId ? currentTerms.get(nodeId) : undefined;
    // Also check template-level name constraint override (e.g. C_STRING on "name" attribute)
    let nameOverride = "";
    for (const attr of directChildren(el, "attributes")) {
      if (childText(attr, "rm_attribute_name") === "name") {
        const cObj = firstChild(attr, "children");
        if (cObj) {
          for (const nAttr of directChildren(cObj, "attributes")) {
            if (childText(nAttr, "rm_attribute_name") === "value") {
              const prim = firstChild(nAttr, "children");
              const item = prim ? firstChild(prim, "item") : null;
              const listVal = item ? childText(item, "list") : "";
              if (listVal) nameOverride = listVal;
            }
          }
        }
      }
    }

    const label = nameOverride || termDef?.text || archetypeId || nodeId || rmType;
    const description = termDef?.description || "";

    const ann = annotationsByPath.get(path);
    const directives = ann ? ann.directives : [];
    const rawAnnotation = ann?.raw;

    const valueConstraint =
      rmType === "ELEMENT" ? parseElementConstraint(el, currentTerms) : undefined;

    const node: OptNode = {
      path,
      rmType,
      nodeId,
      archetypeId,
      enclosingArchetypeId: currentArchId,
      rmAttributeName,
      label,
      description,
      occurrences,
      disabled,
      directives,
      rawAnnotation,
      valueConstraint,
      children: [],
    };

    if (!nodesByPath.has(path)) {
      nodesByPath.set(path, node);
    }

    // Recurse into structural attributes (skip value/name/defining_code on ELEMENT)
    if (rmType !== "ELEMENT") {
      for (const attr of directChildren(el, "attributes")) {
        const attrName = childText(attr, "rm_attribute_name");
        if (attrName === "name" || attrName === "category" || attrName === "context") continue;
        for (const childEl of directChildren(attr, "children")) {
          const cXsi =
            childEl.getAttribute("xsi:type") ||
            childEl.getAttributeNS("http://www.w3.org/2001/XMLSchema-instance", "type") ||
            "";
          const cArchEl = firstChild(childEl, "archetype_id");
          const cArchId = cArchEl ? childText(cArchEl, "value") : "";
          const cNodeId = childText(childEl, "node_id");
          const seg = cXsi === "C_ARCHETYPE_ROOT" && cArchId ? cArchId : cNodeId;
          const childPath = `${path}/${attrName}${seg ? `[${seg}]` : ""}`;
          const childNode = walk(
            childEl,
            childPath,
            attrName,
            currentArchId,
            currentTerms,
            disabled
          );
          node.children.push(childNode);
        }
      }
    }

    return node;
  }

  const rootArchEl = firstChild(defEl, "archetype_id");
  const rootArchId = rootArchEl ? childText(rootArchEl, "value") : templateId;
  const rootTerms = parseTermDefinitions(defEl);
  const root = walk(defEl, "", undefined, rootArchId, rootTerms, false);

  return {
    templateId,
    concept,
    language,
    purpose,
    uid,
    root,
    nodesByPath,
    annotations,
  };
}

export interface OptDirectiveStats {
  totalDirectives: number;
  byDirective: Record<DirectiveName, number>;
  coreConceptKeys: Set<string>;
}

export function computeDirectiveStats(opt: ParsedOpt): OptDirectiveStats {
  const byDirective: Record<DirectiveName, number> = {
    isCoreConcept: 0,
    isOrganiser: 0,
    showAs: 0,
    showWithParent: 0,
    showValueContext: 0,
    alternateStyle: 0,
    break: 0,
    showInstances: 0,
    formAspects: 0,
    showText: 0,
    grid: 0,
    showDescription: 0,
    hideOnGUI: 0,
    hideChildren: 0,
  };
  let totalDirectives = 0;
  const coreConceptKeys = new Set<string>();

  for (const ann of opt.annotations) {
    if (ann.id !== "default") continue;
    for (const d of ann.directives) {
      byDirective[d.name]++;
      totalDirectives++;
      if (d.name === "isCoreConcept") {
        const node = opt.nodesByPath.get(ann.path);
        if (node) {
          coreConceptKeys.add(`${node.enclosingArchetypeId}::${node.nodeId}`);
        } else {
          coreConceptKeys.add(ann.path);
        }
      }
    }
  }

  return { totalDirectives, byDirective, coreConceptKeys };
}

export function hasDirective(node: OptNode, name: DirectiveName): boolean {
  return node.directives.some((d) => d.name === name);
}

export function getDirective(node: OptNode, name: DirectiveName): ParsedDirective | undefined {
  return node.directives.find((d) => d.name === name);
}
