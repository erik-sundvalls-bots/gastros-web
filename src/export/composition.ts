import type { OptNode, ParsedOpt } from "../opt/parser";
import { hasDirective, getDirective } from "../opt/parser";
import type { FormStore, ElementValue } from "../model/formState";
import { isEmptyValue } from "../model/formState";

function dvText(value: string) {
  return { _type: "DV_TEXT", value };
}

function buildElementDv(node: OptNode, val: ElementValue): Record<string, unknown>[] {
  const vc = node.valueConstraint;
  if (!vc) {
    return val.text ? [dvText(val.text)] : [];
  }

  if (vc.valueRmType === "DV_CODED_TEXT") {
    const opts = vc.codedOptions ?? [];
    const codes = val.codes && val.codes.length > 0 ? val.codes : val.code ? [val.code] : [];
    return codes.map((code) => {
      const found = opts.find((o) => o.code === code);
      return {
        _type: "DV_CODED_TEXT",
        value: found?.text ?? code,
        defining_code: {
          _type: "CODE_PHRASE",
          terminology_id: { _type: "TERMINOLOGY_ID", value: found?.terminologyId || "local" },
          code_string: code,
        },
      };
    });
  }

  if (vc.valueRmType === "DV_QUANTITY" && val.magnitude !== undefined) {
    return [
      {
        _type: "DV_QUANTITY",
        magnitude: val.magnitude,
        units: val.units || vc.quantityUnits?.[0]?.units || "",
      },
    ];
  }

  if (vc.valueRmType === "DV_COUNT" && val.magnitude !== undefined) {
    return [{ _type: "DV_COUNT", magnitude: Math.round(val.magnitude) }];
  }

  if (vc.valueRmType === "DV_DATE_TIME" && val.text) {
    return [{ _type: "DV_DATE_TIME", value: val.text }];
  }

  if (vc.valueRmType === "DV_BOOLEAN" && val.bool !== undefined) {
    return [{ _type: "DV_BOOLEAN", value: val.bool }];
  }

  if (val.text) {
    return [dvText(val.text)];
  }

  return [];
}

/**
 * Generates a canonical openEHR RM JSON COMPOSITION pruned to populated branches,
 * matching the structure of the loaded Operational Template.
 */
export function buildCanonicalComposition(
  opt: ParsedOpt,
  store: FormStore
): Record<string, unknown> {
  const m = store.meta;
  const isoTime = m.examDate
    ? m.examDate.length === 16
      ? m.examDate + ":00Z"
      : m.examDate
    : new Date().toISOString();

  function buildNode(node: OptNode, instancePrefix: string): Record<string, unknown>[] {
    if (node.disabled) return [];

    const gridDir = getDirective(node, "grid");
    if (gridDir?.grid) {
      const rows = store
        .getGridRows(node.path)
        .filter((r) => Object.values(r).some((v) => v.trim() !== ""));
      if (rows.length === 0) return [];
      return [
        {
          _type: "SECTION",
          name: dvText(node.label),
          archetype_node_id: node.archetypeId || node.nodeId,
          items: rows.map((row, idx) => ({
            _type: "GENERIC_ENTRY",
            name: dvText(node.label + " #" + (idx + 1)),
            archetype_node_id: node.nodeId || "at0000",
            data: {
              _type: "ITEM_TREE",
              name: dvText("Row"),
              archetype_node_id: "at0001",
              items: Object.entries(row)
                .filter(([, v]) => v.trim() !== "")
                .map(([k, v]) => ({
                  _type: "ELEMENT",
                  name: dvText(k),
                  archetype_node_id: "at0002",
                  value: dvText(v),
                })),
            },
          })),
        },
      ];
    }

    if (hasDirective(node, "isCoreConcept") && !store.isCoreConceptPresent(node, instancePrefix)) {
      return [];
    }

    if (getDirective(node, "showInstances")) {
      const count = store.getInstanceCount(node);
      const out: Record<string, unknown>[] = [];
      for (let i = 0; i < count; i++) {
        const pref = instancePrefix + "#" + node.path + "[" + i + "]";
        const childItems: Record<string, unknown>[] = [];
        for (const c of node.children) childItems.push(...buildNode(c, pref));
        if (childItems.length > 0) {
          out.push({
            _type: "CLUSTER",
            name: dvText(node.label),
            archetype_node_id: node.archetypeId || node.nodeId,
            items: childItems,
          });
        }
      }
      return out;
    }

    if (node.rmType === "ELEMENT") {
      const val = store.getValue(node.path, instancePrefix);
      if (!val || isEmptyValue(val)) return [];
      const dvs = buildElementDv(node, val);
      return dvs.map((dv) => ({
        _type: "ELEMENT",
        name: dvText(node.label),
        archetype_node_id: node.nodeId,
        value: dv,
      }));
    }

    const childBuilt: Record<string, unknown>[] = [];
    for (const c of node.children) {
      childBuilt.push(...buildNode(c, instancePrefix));
    }
    if (childBuilt.length === 0) return [];

    if (node.rmType === "CLUSTER") {
      return [
        {
          _type: "CLUSTER",
          name: dvText(node.label),
          archetype_node_id: node.archetypeId || node.nodeId,
          items: childBuilt,
        },
      ];
    }

    if (node.rmType === "ITEM_TREE") {
      return [
        {
          _type: "ITEM_TREE",
          name: dvText(node.label),
          archetype_node_id: node.nodeId || "at0001",
          items: childBuilt,
        },
      ];
    }

    if (node.rmType === "POINT_EVENT" || node.rmType === "EVENT") {
      return [
        {
          _type: "POINT_EVENT",
          name: dvText(node.label),
          archetype_node_id: node.nodeId || "at0002",
          time: { _type: "DV_DATE_TIME", value: isoTime },
          data: childBuilt[0],
        },
      ];
    }

    if (node.rmType === "HISTORY") {
      return [
        {
          _type: "HISTORY",
          name: dvText(node.label),
          archetype_node_id: node.nodeId || "at0001",
          origin: { _type: "DV_DATE_TIME", value: isoTime },
          events: childBuilt,
        },
      ];
    }

    if (node.rmType === "OBSERVATION") {
      return [
        {
          _type: "OBSERVATION",
          name: dvText(node.label),
          archetype_node_id: node.archetypeId || node.nodeId,
          language: { _type: "CODE_PHRASE", terminology_id: { _type: "TERMINOLOGY_ID", value: "ISO_639-1" }, code_string: opt.language },
          encoding: { _type: "CODE_PHRASE", terminology_id: { _type: "TERMINOLOGY_ID", value: "IANA_character-sets" }, code_string: "UTF-8" },
          subject: { _type: "PARTY_SELF" },
          data: childBuilt[0],
        },
      ];
    }

    if (node.rmType === "EVALUATION") {
      return [
        {
          _type: "EVALUATION",
          name: dvText(node.label),
          archetype_node_id: node.archetypeId || node.nodeId,
          language: { _type: "CODE_PHRASE", terminology_id: { _type: "TERMINOLOGY_ID", value: "ISO_639-1" }, code_string: opt.language },
          encoding: { _type: "CODE_PHRASE", terminology_id: { _type: "TERMINOLOGY_ID", value: "IANA_character-sets" }, code_string: "UTF-8" },
          subject: { _type: "PARTY_SELF" },
          data: childBuilt[0],
        },
      ];
    }

    if (node.rmType === "ACTION") {
      return [
        {
          _type: "ACTION",
          name: dvText(node.label),
          archetype_node_id: node.archetypeId || node.nodeId,
          language: { _type: "CODE_PHRASE", terminology_id: { _type: "TERMINOLOGY_ID", value: "ISO_639-1" }, code_string: opt.language },
          encoding: { _type: "CODE_PHRASE", terminology_id: { _type: "TERMINOLOGY_ID", value: "IANA_character-sets" }, code_string: "UTF-8" },
          subject: { _type: "PARTY_SELF" },
          time: { _type: "DV_DATE_TIME", value: isoTime },
          ism_transition: {
            _type: "ISM_TRANSITION",
            current_state: {
              _type: "DV_CODED_TEXT",
              value: "completed",
              defining_code: { _type: "CODE_PHRASE", terminology_id: { _type: "TERMINOLOGY_ID", value: "openehr" }, code_string: "532" },
            },
          },
          description: childBuilt[0],
        },
      ];
    }

    if (node.rmType === "SECTION") {
      return [
        {
          _type: "SECTION",
          name: dvText(node.label),
          archetype_node_id: node.archetypeId || node.nodeId,
          items: childBuilt,
        },
      ];
    }

    return childBuilt;
  }

  const content: Record<string, unknown>[] = [];
  for (const child of opt.root.children) {
    content.push(...buildNode(child, ""));
  }

  return {
    _type: "COMPOSITION",
    name: dvText(opt.root.label || opt.concept),
    archetype_node_id: opt.root.archetypeId || opt.root.nodeId,
    archetype_details: {
      _type: "ARCHETYPED",
      archetype_id: { _type: "ARCHETYPE_ID", value: opt.root.archetypeId || "" },
      template_id: { _type: "TEMPLATE_ID", value: opt.templateId },
      rm_version: "1.0.4",
    },
    language: {
      _type: "CODE_PHRASE",
      terminology_id: { _type: "TERMINOLOGY_ID", value: "ISO_639-1" },
      code_string: opt.language,
    },
    territory: {
      _type: "CODE_PHRASE",
      terminology_id: { _type: "TERMINOLOGY_ID", value: "ISO_3166-1" },
      code_string: opt.language === "tr" ? "TR" : "NZ",
    },
    category: {
      _type: "DV_CODED_TEXT",
      value: "event",
      defining_code: {
        _type: "CODE_PHRASE",
        terminology_id: { _type: "TERMINOLOGY_ID", value: "openehr" },
        code_string: "433",
      },
    },
    composer: {
      _type: "PARTY_IDENTIFIED",
      name: m.endoscopist,
    },
    context: {
      _type: "EVENT_CONTEXT",
      start_time: { _type: "DV_DATE_TIME", value: isoTime },
      setting: {
        _type: "DV_CODED_TEXT",
        value: "secondary medical care",
        defining_code: {
          _type: "CODE_PHRASE",
          terminology_id: { _type: "TERMINOLOGY_ID", value: "openehr" },
          code_string: "232",
        },
      },
      other_context: {
        _type: "ITEM_TREE",
        name: dvText("Exam Wrapper"),
        archetype_node_id: "at0001",
        items: [
          { _type: "ELEMENT", name: dvText("Patient Name"), archetype_node_id: "at0002", value: dvText(m.patientName) },
          { _type: "ELEMENT", name: dvText("Patient ID"), archetype_node_id: "at0003", value: dvText(m.patientId) },
          { _type: "ELEMENT", name: dvText("Department"), archetype_node_id: "at0004", value: dvText(m.department) },
          { _type: "ELEMENT", name: dvText("Instrument"), archetype_node_id: "at0005", value: dvText(m.instrument) },
        ],
      },
    },
    content,
  };
}

/**
 * Generates a Flat JSON representation (keyed by template path) for quick inspection.
 */
export function buildFlatComposition(
  opt: ParsedOpt,
  store: FormStore
): Record<string, string | number | boolean> {
  const flat: Record<string, string | number | boolean> = {
    "ctx/template_id": opt.templateId,
    "ctx/language": opt.language,
    "ctx/time": store.meta.examDate,
    "ctx/composer_name": store.meta.endoscopist,
    "ctx/patient_id": store.meta.patientId,
    "ctx/patient_name": store.meta.patientName,
  };

  for (const [k, val] of store.values.entries()) {
    if (isEmptyValue(val)) continue;
    const [, rawPath] = k.includes("|") ? k.split("|") : ["", k];
    const node = opt.nodesByPath.get(rawPath);
    const keyBase = k;
    if (val.codes && val.codes.length > 0) {
      val.codes.forEach((c, idx) => {
        const text = node?.valueConstraint?.codedOptions?.find((o) => o.code === c)?.text ?? c;
        flat[keyBase + ":" + idx + "|code"] = c;
        flat[keyBase + ":" + idx + "|value"] = text;
      });
    } else if (val.code) {
      const text = node?.valueConstraint?.codedOptions?.find((o) => o.code === val.code)?.text ?? val.code;
      flat[keyBase + "|code"] = val.code;
      flat[keyBase + "|value"] = text;
    } else if (val.magnitude !== undefined) {
      flat[keyBase + "|magnitude"] = val.magnitude;
      if (val.units) flat[keyBase + "|unit"] = val.units;
    } else if (val.text) {
      flat[keyBase] = val.text;
    } else if (val.bool !== undefined) {
      flat[keyBase] = val.bool;
    }
  }

  for (const [secPath, rows] of store.gridRows.entries()) {
    rows.forEach((row, idx) => {
      for (const [col, val] of Object.entries(row)) {
        if (val.trim() !== "") {
          flat[secPath + "/row:" + idx + "/" + col] = val;
        }
      }
    });
  }

  return flat;
}
