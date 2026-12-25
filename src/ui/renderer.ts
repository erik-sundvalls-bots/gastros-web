import type { OptNode, ParsedOpt } from "../opt/parser";
import { hasDirective, getDirective } from "../opt/parser";
import type { FormStore } from "../model/formState";
import { buildReportData, formatReportPlainText } from "../export/report";
import { buildCanonicalComposition, buildFlatComposition } from "../export/composition";

export interface NavSection {
  id: string;
  label: string;
  group: string;
  node: OptNode;
}

export interface RenderCallbacks {
  onSelectNode: (node: OptNode) => void;
  onChange: () => void;
  onOpenSplash: (node: OptNode, instancePrefix: string, anchorRect?: DOMRect | null) => void;
  devMode?: boolean;
}

/**
 * Extracts clinical navigation sections from any GastrOS OPT (UpperGIS, LowerGIS, ERCP, EN/TR).
 */
export function extractNavSections(opt: ParsedOpt): NavSection[] {
  const sections: NavSection[] = [];

  function findByArchetype(node: OptNode, match: (aid: string) => boolean, out: OptNode[]) {
    if (node.disabled) return;
    if (node.archetypeId && match(node.archetypeId)) {
      out.push(node);
      return;
    }
    for (const c of node.children) findByArchetype(c, match, out);
  }

  // 1. Examination sub-clusters (Exam characteristics, Reasons, Complications)
  const examClusters: OptNode[] = [];
  findByArchetype(
    opt.root,
    (id) =>
      id.includes("mst_exam_characteristics") ||
      id.includes("mst_reasons_for_endoscopy") ||
      id.includes("mst_complications"),
    examClusters
  );
  for (const n of examClusters) {
    sections.push({ id: n.path, label: n.label, group: "Examination", node: n });
  }

  // 2. Endoscopic Findings (per organ)
  const findingsOrgans: OptNode[] = [];
  findByArchetype(opt.root, (id) => id.includes("mst_findings_"), findingsOrgans);
  for (const n of findingsOrgans) {
    sections.push({ id: n.path, label: n.label, group: "Findings (MST)", node: n });
  }

  // 3. Procedures
  const procClusters: OptNode[] = [];
  findByArchetype(opt.root, (id) => id.includes("mst_procedures"), procClusters);
  for (const n of procClusters) {
    sections.push({ id: n.path, label: n.label, group: "Procedures", node: n });
  }

  // 4. Diagnoses
  const diagClusters: OptNode[] = [];
  findByArchetype(opt.root, (id) => id.includes("mst_diagnoses"), diagClusters);
  for (const n of diagClusters) {
    sections.push({ id: n.path, label: n.label, group: "Diagnoses", node: n });
  }

  // 5. Grid sections (Vital Signs, Adverse Reactions)
  const gridSections: OptNode[] = [];
  function findGrids(n: OptNode) {
    if (n.disabled) return;
    if (getDirective(n, "grid")) {
      gridSections.push(n);
      return;
    }
    for (const c of n.children) findGrids(c);
  }
  findGrids(opt.root);
  for (const n of gridSections) {
    sections.push({ id: n.path, label: n.label, group: "Monitoring (Grid)", node: n });
  }

  return sections;
}

function makeInspectBadge(node: OptNode, cb: RenderCallbacks): HTMLElement | null {
  if (!cb.devMode || node.directives.length === 0) return null;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dir-chip";
  btn.title = "Inspect directives: " + (node.rawAnnotation || "");
  btn.textContent = node.directives.map((d) => d.name).join(" · ");
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    cb.onSelectNode(node);
  });
  return btn;
}

export function renderSectionInto(
  container: HTMLElement,
  sectionNode: OptNode,
  store: FormStore,
  cb: RenderCallbacks,
  selectedPath: string | null
): void {
  container.innerHTML = "";

  const header = document.createElement("div");
  header.className = "section-header";
  const h2 = document.createElement("h2");
  h2.textContent = sectionNode.label;
  header.appendChild(h2);

  if (cb.devMode && sectionNode.archetypeId) {
    const arch = document.createElement("span");
    arch.className = "arch-tag";
    arch.textContent = sectionNode.archetypeId;
    header.appendChild(arch);
  }
  const chip = makeInspectBadge(sectionNode, cb);
  if (chip) header.appendChild(chip);

  header.addEventListener("click", () => cb.onSelectNode(sectionNode));
  container.appendChild(header);

  if (getDirective(sectionNode, "grid")) {
    container.appendChild(renderGridSection(sectionNode, store, cb));
    return;
  }

  const body = document.createElement("div");
  body.className = "section-body";
  renderNodeChildren(body, sectionNode, store, cb, "", selectedPath);
  container.appendChild(body);
}

function renderGridSection(sectionNode: OptNode, store: FormStore, cb: RenderCallbacks): HTMLElement {
  const gridDir = getDirective(sectionNode, "grid");
  const cols = gridDir?.grid?.columns ?? [];
  const wrap = document.createElement("div");
  wrap.className = "grid-wrap";

  if (cb.devMode) {
    const info = document.createElement("div");
    info.className = "grid-meta";
    info.textContent =
      "Driven by grid(" +
      (gridDir?.grid?.cellEditable ? "cellEditable" : gridDir?.grid?.detailedEditor ? "detailedEditor" : "table") +
      ") directive — " +
      cols.length +
      " configured columns.";
    wrap.appendChild(info);
  }

  const table = document.createElement("table");
  table.className = "gastros-grid-table";

  const thead = document.createElement("thead");
  const trHead = document.createElement("tr");
  for (const col of cols) {
    const th = document.createElement("th");
    th.textContent = col.name;
    trHead.appendChild(th);
  }
  const thAct = document.createElement("th");
  thAct.textContent = "";
  trHead.appendChild(thAct);
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  const rows = store.getGridRows(sectionNode.path);
  if (rows.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = cols.length + 1;
    td.className = "grid-empty";
    td.textContent = "No entries recorded yet. Click '+ Add Row' to record an entry.";
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    rows.forEach((row, rIdx) => {
      const tr = document.createElement("tr");
      for (const col of cols) {
        const td = document.createElement("td");
        if (col.kind === "composite" && col.components && col.components.length >= 2) {
          // Composite display (e.g. BP = Systolic / Diastolic)
          const sys = row["Systolic"] || "";
          const dia = row["Diastolic"] || "";
          const span = document.createElement("span");
          span.className = "composite-cell";
          span.textContent = sys || dia ? sys + (col.separator || "/") + dia : "—";
          td.appendChild(span);
        } else {
          const inp = document.createElement("input");
          inp.type = "text";
          inp.className = "grid-input";
          inp.placeholder = col.name;
          inp.value = row[col.name] || "";
          inp.addEventListener("input", () => {
            row[col.name] = inp.value;
            // Refresh composite cell if BP
            const compCell = tr.querySelector(".composite-cell");
            if (compCell) {
              const s = row["Systolic"] || "";
              const d = row["Diastolic"] || "";
              compCell.textContent = s || d ? s + "/" + d : "—";
            }
          });
          td.appendChild(inp);
        }
        tr.appendChild(td);
      }
      const tdDel = document.createElement("td");
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-icon-del";
      delBtn.textContent = "×";
      delBtn.title = "Remove row";
      delBtn.addEventListener("click", () => {
        store.removeGridRow(sectionNode.path, rIdx);
        cb.onChange();
      });
      tdDel.appendChild(delBtn);
      tr.appendChild(tdDel);
      tbody.appendChild(tr);
    });
  }
  table.appendChild(tbody);
  wrap.appendChild(table);

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "btn btn-secondary btn-sm";
  addBtn.textContent = "+ Add Row";
  addBtn.addEventListener("click", () => {
    store.addGridRow(sectionNode.path, {});
    cb.onChange();
  });
  wrap.appendChild(addBtn);

  return wrap;
}

/**
 * Renders children of a container node, honouring break(next) column breaks,
 * break(parent) splitting, isOrganiser framing, isCoreConcept gating, and showInstances(n).
 */
function renderNodeChildren(
  parentEl: HTMLElement,
  containerNode: OptNode,
  store: FormStore,
  cb: RenderCallbacks,
  instancePrefix: string,
  selectedPath: string | null
): void {
  if (hasDirective(containerNode, "hideChildren")) return;

  const visibleChildren = containerNode.children.filter(
    (c) => !c.disabled && !hasDirective(c, "hideOnGUI")
  );
  if (visibleChildren.length === 0) return;

  // Check if children use break(next) to create multi-column flow
  const hasBreakNext = visibleChildren.some(
    (c) => getDirective(c, "break")?.breakStyle === "next"
  );

  if (hasBreakNext) {
    const columnsWrap = document.createElement("div");
    columnsWrap.className = "break-columns";
    let currentCol = document.createElement("div");
    currentCol.className = "break-col";
    columnsWrap.appendChild(currentCol);

    for (const child of visibleChildren) {
      const brk = getDirective(child, "break");
      if (brk?.breakStyle === "next" && currentCol.childElementCount > 0) {
        currentCol = document.createElement("div");
        currentCol.className = "break-col";
        columnsWrap.appendChild(currentCol);
      }
      renderSingleNode(currentCol, child, store, cb, instancePrefix, selectedPath);
    }
    parentEl.appendChild(columnsWrap);
    return;
  }

  for (const child of visibleChildren) {
    renderSingleNode(parentEl, child, store, cb, instancePrefix, selectedPath);
  }
}

function renderSingleNode(
  parentEl: HTMLElement,
  node: OptNode,
  store: FormStore,
  cb: RenderCallbacks,
  instancePrefix: string,
  selectedPath: string | null
): void {
  if (node.disabled || hasDirective(node, "hideOnGUI")) return;

  // Structural wrappers (HISTORY, EVENT, ITEM_TREE) are transparent
  if (
    node.rmType === "HISTORY" ||
    node.rmType === "EVENT" ||
    node.rmType === "POINT_EVENT" ||
    node.rmType === "ITEM_TREE"
  ) {
    renderNodeChildren(parentEl, node, store, cb, instancePrefix, selectedPath);
    return;
  }

  // showInstances(n) repeatable cluster (e.g. Diagnoses)
  const instDir = getDirective(node, "showInstances");
  if (instDir) {
    const count = store.getInstanceCount(node);
    const wrap = document.createElement("div");
    wrap.className = "instances-wrap" + (selectedPath === node.path ? " is-selected" : "");
    const head = document.createElement("div");
    head.className = "instances-head";
    const title = document.createElement("span");
    title.textContent = node.label + " (" + count + " slots)";
    head.appendChild(title);
    const chip = makeInspectBadge(node, cb);
    if (chip) head.appendChild(chip);
    head.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onSelectNode(node);
    });
    wrap.appendChild(head);

    for (let i = 0; i < count; i++) {
      const card = document.createElement("div");
      card.className = "instance-card";
      const idxBadge = document.createElement("div");
      idxBadge.className = "instance-num";
      idxBadge.textContent = "#" + (i + 1);
      card.appendChild(idxBadge);

      const fields = document.createElement("div");
      fields.className = "instance-fields";
      const pref = instancePrefix + "#" + node.path + "[" + i + "]";
      renderNodeChildren(fields, node, store, cb, pref, selectedPath);
      card.appendChild(fields);
      wrap.appendChild(card);
    }

    const addInst = document.createElement("button");
    addInst.type = "button";
    addInst.className = "btn btn-secondary btn-sm";
    addInst.textContent = "+ Add " + node.label;
    addInst.addEventListener("click", () => {
      store.setInstanceCount(node.path, count + 1);
      cb.onChange();
    });
    wrap.appendChild(addInst);
    parentEl.appendChild(wrap);
    return;
  }

  // isCoreConcept: MST Term with Present? checkbox gate + inline showWithParent children
  if (hasDirective(node, "isCoreConcept")) {
    parentEl.appendChild(renderCoreConcept(node, store, cb, instancePrefix, selectedPath));
    return;
  }

  // isOrganiser: framed heading group (e.g. NORMAL, LUMEN, MUCOSA)
  if (hasDirective(node, "isOrganiser")) {
    const org = document.createElement("fieldset");
    org.className = "organiser-box" + (selectedPath === node.path ? " is-selected" : "");
    const legend = document.createElement("legend");
    legend.className = "organiser-legend";
    const span = document.createElement("span");
    span.textContent = node.label;
    legend.appendChild(span);
    const chip = makeInspectBadge(node, cb);
    if (chip) legend.appendChild(chip);
    legend.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onSelectNode(node);
    });
    org.appendChild(legend);

    // Check for break(parent) children to split into side-by-side columns inside organiser
    const visible = node.children.filter((c) => !c.disabled && !hasDirective(c, "hideOnGUI"));
    const hasBreakParent = visible.some((c) => getDirective(c, "break")?.breakStyle === "parent");
    if (hasBreakParent) {
      const splitWrap = document.createElement("div");
      splitWrap.className = "organiser-split";
      let col = document.createElement("div");
      col.className = "organiser-col";
      splitWrap.appendChild(col);
      for (const c of visible) {
        if (getDirective(c, "break")?.breakStyle === "parent" && col.childElementCount > 0) {
          col = document.createElement("div");
          col.className = "organiser-col";
          splitWrap.appendChild(col);
        }
        renderSingleNode(col, c, store, cb, instancePrefix, selectedPath);
      }
      org.appendChild(splitWrap);
    } else {
      renderNodeChildren(org, node, store, cb, instancePrefix, selectedPath);
    }
    parentEl.appendChild(org);
    return;
  }

  // Transparent CLUSTER (no isOrganiser, no isCoreConcept) — flattened per GastrOS rules
  if (node.rmType === "CLUSTER" || node.rmType === "OBSERVATION" || node.rmType === "EVALUATION" || node.rmType === "ACTION" || node.rmType === "SECTION") {
    renderNodeChildren(parentEl, node, store, cb, instancePrefix, selectedPath);
    return;
  }

  // Leaf ELEMENT
  if (node.rmType === "ELEMENT") {
    parentEl.appendChild(renderElement(node, store, cb, instancePrefix, selectedPath, false));
  }
}

function renderCoreConcept(
  node: OptNode,
  store: FormStore,
  cb: RenderCallbacks,
  instancePrefix: string,
  selectedPath: string | null
): HTMLElement {
  const isPresent = store.isCoreConceptPresent(node, instancePrefix);

  const card = document.createElement("div");
  card.className =
    "core-concept" +
    (isPresent ? " is-present" : "") +
    (selectedPath === node.path ? " is-selected" : "");
  card.dataset.nodePath = node.path;

  const header = document.createElement("div");
  header.className = "core-header";

  const left = document.createElement("label");
  left.className = "core-check-label";

  const chk = document.createElement("input");
  chk.type = "checkbox";
  chk.className = "core-checkbox";
  chk.checked = isPresent;
  chk.addEventListener("change", () => {
    store.setCoreConceptPresent(node, chk.checked, instancePrefix);
    cb.onSelectNode(node);
    cb.onChange();
  });

  const termSpan = document.createElement("span");
  termSpan.className = "core-term";
  termSpan.textContent = node.label;

  left.appendChild(chk);
  left.appendChild(termSpan);
  header.appendChild(left);

  // Inline children marked showWithParent (e.g. Site(s) splash button)
  const inlineChildren = node.children.filter(
    (c) =>
      !c.disabled &&
      !hasDirective(c, "hideOnGUI") &&
      !c.valueConstraint?.isPresenceGate &&
      hasDirective(c, "showWithParent")
  );
  const bodyChildren = node.children.filter(
    (c) =>
      !c.disabled &&
      !hasDirective(c, "hideOnGUI") &&
      !c.valueConstraint?.isPresenceGate &&
      !hasDirective(c, "showWithParent")
  );

  const right = document.createElement("div");
  right.className = "core-inline-side";

  if (isPresent) {
    for (const ic of inlineChildren) {
      right.appendChild(renderElement(ic, store, cb, instancePrefix, selectedPath, true, false));
    }
  }

  const chip = makeInspectBadge(node, cb);
  if (chip) right.appendChild(chip);

  header.appendChild(right);
  header.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).tagName !== "INPUT" && (e.target as HTMLElement).tagName !== "BUTTON") {
      cb.onSelectNode(node);
    }
  });
  card.appendChild(header);

  // Attributes revealed when Present? is checked
  if (isPresent && bodyChildren.length > 0) {
    const body = document.createElement("div");
    body.className = "core-attrs";
    for (const child of bodyChildren) {
      renderSingleNode(body, child, store, cb, instancePrefix, selectedPath);
    }
    card.appendChild(body);
  }

  return card;
}

function renderElement(
  node: OptNode,
  store: FormStore,
  cb: RenderCallbacks,
  instancePrefix: string,
  selectedPath: string | null,
  inline: boolean,
  disabledByParent = false
): HTMLElement {
  const showAsDir = getDirective(node, "showAs");
  const showValCtx = getDirective(node, "showValueContext");
  const altStyle = getDirective(node, "alternateStyle");
  const showTextDir = getDirective(node, "showText");
  const showDesc = hasDirective(node, "showDescription");

  const val = store.getValue(node.path, instancePrefix);
  const vc = node.valueConstraint;

  // showAs(splash,smart) -> SplasherWidget button
  if (showAsDir && vc?.valueRmType === "DV_CODED_TEXT") {
    const wrap = document.createElement("span");
    wrap.className = "splash-trigger-wrap" + (selectedPath === node.path ? " is-selected" : "");

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-splash" + (val?.codes && val.codes.length > 0 ? " has-value" : "");
    btn.disabled = disabledByParent;

    const selectedTexts = (val?.codes ?? []).map(
      (c) => vc.codedOptions?.find((o) => o.code === c)?.text ?? c
    );
    if (selectedTexts.length > 0) {
      const preview =
        selectedTexts.length <= 2
          ? selectedTexts.join(", ")
          : selectedTexts.slice(0, 2).join(", ") + " +" + (selectedTexts.length - 2);
      btn.textContent = node.label + ": " + preview;
      btn.title = selectedTexts.join(", ");
    } else {
      btn.textContent = node.label;
    }

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onSelectNode(node);
      const rect = typeof btn.getBoundingClientRect === "function" ? btn.getBoundingClientRect() : null;
      cb.onOpenSplash(node, instancePrefix, rect && rect.width > 0 ? rect : null);
    });

    wrap.appendChild(btn);
    return wrap;
  }

  const row = document.createElement("div");
  row.className =
    "field-row" +
    (inline ? " field-inline" : "") +
    (altStyle?.alternateStyle?.border ? " field-bordered" : "") +
    (selectedPath === node.path ? " is-selected" : "");

  row.addEventListener("click", (e) => {
    e.stopPropagation();
    cb.onSelectNode(node);
  });

  const showLabel = altStyle?.alternateStyle ? altStyle.alternateStyle.label : true;
  if (showLabel) {
    const labelEl = document.createElement("label");
    labelEl.className = "field-label";
    labelEl.textContent =
      showDesc && node.description ? node.label + " — " + node.description : node.label;
    row.appendChild(labelEl);
  }

  const controlWrap = document.createElement("div");
  controlWrap.className = "field-control";

  if (vc?.valueRmType === "DV_CODED_TEXT") {
    const opts = vc.codedOptions ?? [];
    const isMulti = node.occurrences.upper === null || node.occurrences.upper > 1;

    if (altStyle?.alternateStyle) {
      // alternateStyle -> horizontal or vertical checkboxes (multi) or radios (single)
      const group = document.createElement("div");
      group.className =
        "alt-choice-group " +
        (altStyle.alternateStyle.align === "horizontal" ? "alt-horiz" : "alt-vert");

      const currentCodes = new Set(val?.codes ?? (val?.code ? [val.code] : []));
      const radioName = "r_" + instancePrefix + "_" + node.path;

      for (const o of opts) {
        const lbl = document.createElement("label");
        lbl.className = "alt-choice-item";
        const inp = document.createElement("input");
        inp.type = isMulti ? "checkbox" : "radio";
        if (!isMulti) inp.name = radioName;
        inp.checked = currentCodes.has(o.code);
        inp.addEventListener("change", () => {
          if (isMulti) {
            if (inp.checked) currentCodes.add(o.code);
            else currentCodes.delete(o.code);
            const arr = Array.from(currentCodes);
            store.setValue(node.path, arr.length > 0 ? { codes: arr } : undefined, instancePrefix);
          } else {
            store.setValue(node.path, { code: o.code }, instancePrefix);
          }
          cb.onChange();
        });
        lbl.appendChild(inp);
        const span = document.createElement("span");
        span.textContent = o.text;
        lbl.appendChild(span);
        group.appendChild(lbl);
      }
      controlWrap.appendChild(group);
    } else {
      // Default ComboBox (<select>) with optional showValueContext(organise|append)
      const sel = document.createElement("select");
      sel.className = "field-select";
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "— Select —";
      sel.appendChild(emptyOpt);

      if (showValCtx?.showValueContextMode === "organise") {
        // Group by ontology description using <optgroup>
        const groups = new Map<string, typeof opts>();
        for (const o of opts) {
          const gKey = o.description || "Other";
          let list = groups.get(gKey);
          if (!list) {
            list = [];
            groups.set(gKey, list);
          }
          list.push(o);
        }
        for (const [gLabel, gOpts] of groups.entries()) {
          const og = document.createElement("optgroup");
          og.label = gLabel;
          for (const o of gOpts) {
            const optEl = document.createElement("option");
            optEl.value = o.code;
            optEl.textContent = o.text;
            if (val?.code === o.code) optEl.selected = true;
            og.appendChild(optEl);
          }
          sel.appendChild(og);
        }
      } else {
        for (const o of opts) {
          const optEl = document.createElement("option");
          optEl.value = o.code;
          optEl.textContent =
            showValCtx?.showValueContextMode === "append" && o.description
              ? "[" + o.description + "] " + o.text
              : o.text;
          if (val?.code === o.code) optEl.selected = true;
          sel.appendChild(optEl);
        }
      }

      sel.addEventListener("change", () => {
        store.setValue(node.path, sel.value ? { code: sel.value } : undefined, instancePrefix);
        cb.onChange();
      });
      controlWrap.appendChild(sel);
    }
  } else if (vc?.valueRmType === "DV_QUANTITY") {
    const qWrap = document.createElement("div");
    qWrap.className = "qty-wrap";
    const num = document.createElement("input");
    num.type = "number";
    num.step = "any";
    num.className = "field-input qty-num";
    num.value = val?.magnitude !== undefined ? String(val.magnitude) : "";

    const units = vc.quantityUnits ?? [];
    const uSel = document.createElement("select");
    uSel.className = "field-select qty-unit";
    if (units.length === 0) {
      const o = document.createElement("option");
      o.value = "";
      o.textContent = "unit";
      uSel.appendChild(o);
    } else {
      for (const u of units) {
        const o = document.createElement("option");
        o.value = u.units;
        o.textContent = u.units;
        if ((val?.units || units[0].units) === u.units) o.selected = true;
        uSel.appendChild(o);
      }
    }

    const syncQty = () => {
      const parsed = num.value.trim() === "" ? undefined : parseFloat(num.value);
      if (parsed === undefined || Number.isNaN(parsed)) {
        store.setValue(node.path, undefined, instancePrefix);
      } else {
        store.setValue(node.path, { magnitude: parsed, units: uSel.value }, instancePrefix);
      }
    };
    num.addEventListener("input", syncQty);
    uSel.addEventListener("change", syncQty);

    qWrap.appendChild(num);
    qWrap.appendChild(uSel);
    controlWrap.appendChild(qWrap);
  } else if (vc?.valueRmType === "DV_COUNT") {
    const num = document.createElement("input");
    num.type = "number";
    num.step = "1";
    num.className = "field-input";
    if (vc.countRange?.min !== undefined) num.min = String(vc.countRange.min);
    if (vc.countRange?.max !== undefined) num.max = String(vc.countRange.max);
    num.value = val?.magnitude !== undefined ? String(val.magnitude) : "";
    num.addEventListener("input", () => {
      const parsed = num.value.trim() === "" ? undefined : parseInt(num.value, 10);
      store.setValue(
        node.path,
        parsed !== undefined && !Number.isNaN(parsed) ? { magnitude: parsed } : undefined,
        instancePrefix
      );
    });
    controlWrap.appendChild(num);
  } else if (vc?.valueRmType === "DV_DATE_TIME") {
    const inp = document.createElement("input");
    inp.type = "datetime-local";
    inp.className = "field-input";
    inp.value = val?.text || "";
    inp.addEventListener("input", () => {
      store.setValue(node.path, inp.value ? { text: inp.value } : undefined, instancePrefix);
    });
    controlWrap.appendChild(inp);
  } else if (vc?.valueRmType === "DV_BOOLEAN") {
    const inp = document.createElement("input");
    inp.type = "checkbox";
    inp.checked = Boolean(val?.bool);
    inp.addEventListener("change", () => {
      store.setValue(node.path, { bool: inp.checked }, instancePrefix);
      cb.onChange();
    });
    controlWrap.appendChild(inp);
  } else if (showTextDir?.showTextMode === "multi") {
    const ta = document.createElement("textarea");
    ta.className = "field-textarea";
    ta.rows = 3;
    ta.value = val?.text || "";
    ta.addEventListener("input", () => {
      store.setValue(node.path, ta.value ? { text: ta.value } : undefined, instancePrefix);
    });
    controlWrap.appendChild(ta);
  } else {
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "field-input";
    inp.value = val?.text || "";
    inp.addEventListener("input", () => {
      store.setValue(node.path, inp.value ? { text: inp.value } : undefined, instancePrefix);
    });
    controlWrap.appendChild(inp);
  }

  row.appendChild(controlWrap);

  const chip = makeInspectBadge(node, cb);
  if (chip) row.appendChild(chip);

  return row;
}

/**
 * Renders the SplasherWidget popup modal for showAs(splash,smart) elements (e.g. Site(s)).
 */
export function renderSplashModal(
  node: OptNode,
  store: FormStore,
  instancePrefix: string,
  onClose: () => void,
  onChange: () => void,
  options?: { devMode?: boolean; anchorRect?: DOMRect | null }
): HTMLElement {
  const devMode = Boolean(options?.devMode);
  const anchor = options?.anchorRect ?? null;
  const useAnchored =
    Boolean(anchor) &&
    typeof window !== "undefined" &&
    window.innerWidth >= 640;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop" + (useAnchored ? " is-anchored" : "");
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) onClose();
  });

  const modal = document.createElement("div");
  modal.className = "splash-modal" + (useAnchored ? " is-anchored" : "");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", node.label);

  if (useAnchored && anchor) {
    const popW = 260;
    const popH = 340;
    let left = anchor.right + 6;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, anchor.left - popW - 6);
    }
    let top = anchor.top;
    if (top + popH > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - popH - 12);
    }
    modal.style.left = Math.round(left) + "px";
    modal.style.top = Math.round(top) + "px";
  }

  const head = document.createElement("div");
  head.className = "splash-modal-head";
  const title = document.createElement("div");
  title.innerHTML =
    "<strong>" +
    node.label +
    "</strong>" +
    (devMode ? ' <span class="splash-dir-tag">showAs(splash,smart)</span>' : "");
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn-close";
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", onClose);
  head.appendChild(title);
  head.appendChild(closeBtn);
  modal.appendChild(head);

  const opts = node.valueConstraint?.codedOptions ?? [];
  const val = store.getValue(node.path, instancePrefix);
  const selected = new Set<string>(val?.codes ?? (val?.code ? [val.code] : []));

  const list = document.createElement("div");
  list.className = "splash-options";

  for (const o of opts) {
    const lbl = document.createElement("label");
    lbl.className = "splash-opt-item" + (selected.has(o.code) ? " is-checked" : "");
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = selected.has(o.code);
    chk.addEventListener("change", () => {
      if (chk.checked) {
        selected.add(o.code);
        lbl.classList.add("is-checked");
      } else {
        selected.delete(o.code);
        lbl.classList.remove("is-checked");
      }
      const arr = Array.from(selected);
      store.setValue(node.path, arr.length > 0 ? { codes: arr } : undefined, instancePrefix);
      onChange();
    });
    const textSpan = document.createElement("span");
    textSpan.textContent = o.text;
    lbl.appendChild(chk);
    lbl.appendChild(textSpan);
    list.appendChild(lbl);
  }
  modal.appendChild(list);

  const foot = document.createElement("div");
  foot.className = "splash-modal-foot";
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "btn btn-secondary btn-sm";
  clearBtn.textContent = "Clear";
  clearBtn.addEventListener("click", () => {
    store.setValue(node.path, undefined, instancePrefix);
    onChange();
    onClose();
  });
  const doneBtn = document.createElement("button");
  doneBtn.type = "button";
  doneBtn.className = "btn btn-primary btn-sm";
  doneBtn.textContent = "Done";
  doneBtn.addEventListener("click", onClose);
  foot.appendChild(clearBtn);
  foot.appendChild(doneBtn);
  modal.appendChild(foot);

  backdrop.appendChild(modal);
  return backdrop;
}

/**
 * Renders the Report Preview & openEHR Composition Export view.
 */
export function renderReportExportView(
  container: HTMLElement,
  opt: ParsedOpt,
  store: FormStore,
  exportFormat: "canonical" | "flat",
  onToggleFormat: (fmt: "canonical" | "flat") => void,
  devMode = false
): void {
  container.innerHTML = "";

  const split = document.createElement("div");
  split.className = "report-export-grid" + (devMode ? "" : " report-only");

  // Left: Clinical Report Preview
  const reportPanel = document.createElement("section");
  reportPanel.className = "report-card";

  const rHead = document.createElement("div");
  rHead.className = "card-toolbar";
  const rTitle = document.createElement("h2");
  rTitle.textContent = "Endoscopy Report";
  const copyRepBtn = document.createElement("button");
  copyRepBtn.type = "button";
  copyRepBtn.className = "btn btn-secondary btn-sm";
  copyRepBtn.textContent = "Copy Text";
  copyRepBtn.addEventListener("click", () => {
    navigator.clipboard?.writeText(formatReportPlainText(opt, store));
    copyRepBtn.textContent = "Copied!";
    setTimeout(() => (copyRepBtn.textContent = "Copy Text"), 1500);
  });
  rHead.appendChild(rTitle);
  rHead.appendChild(copyRepBtn);
  reportPanel.appendChild(rHead);

  const data = buildReportData(opt, store);
  const m = store.meta;

  const metaBox = document.createElement("div");
  metaBox.className = "report-meta-grid";
  metaBox.innerHTML =
    "<div><strong>Patient:</strong> " + m.patientName + " (" + m.patientId + ")</div>" +
    "<div><strong>DOB / Sex:</strong> " + m.dateOfBirth + " / " + m.sex + "</div>" +
    "<div><strong>Exam Date:</strong> " + m.examDate + "</div>" +
    "<div><strong>Endoscopist:</strong> " + m.endoscopist + "</div>" +
    "<div><strong>Department:</strong> " + m.department + "</div>" +
    "<div><strong>Instrument:</strong> " + m.instrument + "</div>";
  reportPanel.appendChild(metaBox);

  if (data.otherEntries.length > 0) {
    for (const sec of data.otherEntries) {
      const secDiv = document.createElement("div");
      secDiv.className = "report-sec";
      const h3 = document.createElement("h3");
      h3.textContent = sec.section;
      secDiv.appendChild(h3);
      const ul = document.createElement("ul");
      for (const it of sec.items) {
        const li = document.createElement("li");
        li.innerHTML = "<strong>" + it.label + ":</strong> " + it.value;
        ul.appendChild(li);
      }
      secDiv.appendChild(ul);
      reportPanel.appendChild(secDiv);
    }
  }

  const fSec = document.createElement("div");
  fSec.className = "report-sec";
  const fh3 = document.createElement("h3");
  fh3.textContent = "Endoscopic Findings & Procedures (MST v2)";
  fSec.appendChild(fh3);

  if (data.examFindings.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "No MST core concepts marked as Present yet. Check 'Present?' on any finding or click 'Load Demo Case'.";
    fSec.appendChild(p);
  } else {
    const byOrgan = new Map<string, typeof data.examFindings>();
    for (const f of data.examFindings) {
      let arr = byOrgan.get(f.organ);
      if (!arr) {
        arr = [];
        byOrgan.set(f.organ, arr);
      }
      arr.push(f);
    }
    for (const [organ, items] of byOrgan.entries()) {
      const oh4 = document.createElement("h4");
      oh4.className = "report-organ";
      oh4.textContent = organ;
      fSec.appendChild(oh4);
      const ul = document.createElement("ul");
      for (const f of items) {
        const li = document.createElement("li");
        let text = "<strong>" + f.term + "</strong> <span class='report-org-tag'>(" + f.organiser + ")</span>";
        if (f.sites.length > 0) {
          text += " — <em>Site(s):</em> " + f.sites.join(", ");
        }
        if (f.attributes.length > 0) {
          text +=
            "<div class='report-attrs'>" +
            f.attributes.map((a) => "<span><b>" + a.label + ":</b> " + a.value + "</span>").join(" · ") +
            "</div>";
        }
        li.innerHTML = text;
        ul.appendChild(li);
      }
      fSec.appendChild(ul);
    }
  }
  reportPanel.appendChild(fSec);

  for (const tbl of data.gridTables) {
    const tSec = document.createElement("div");
    tSec.className = "report-sec";
    const th3 = document.createElement("h3");
    th3.textContent = tbl.title;
    tSec.appendChild(th3);
    const table = document.createElement("table");
    table.className = "report-table";
    table.innerHTML =
      "<thead><tr>" +
      tbl.columns.map((c) => "<th>" + c + "</th>").join("") +
      "</tr></thead><tbody>" +
      tbl.rows
        .map(
          (r) =>
            "<tr>" +
            tbl.columns.map((c) => { const v = r[c] || (c === "BP" && (r["Systolic"] || r["Diastolic"]) ? (r["Systolic"] || "") + "/" + (r["Diastolic"] || "") : ""); return "<td>" + (v || "—") + "</td>"; }).join("") +
            "</tr>"
        )
        .join("") +
      "</tbody>";
    tSec.appendChild(table);
    reportPanel.appendChild(tSec);
  }

  const mstNote = document.createElement("div");
  mstNote.className = "report-mst-note";
  mstNote.textContent =
    "Minimal Standard Terminology for Gastrointestinal Endoscopy (MST v2) © ESGE 1995 / WEO (OMED) 2008.";
  reportPanel.appendChild(mstNote);

  // Right: openEHR Composition Export
  const exportPanel = document.createElement("section");
  exportPanel.className = "export-card";

  const eHead = document.createElement("div");
  eHead.className = "card-toolbar";
  const eTitle = document.createElement("h2");
  eTitle.textContent = "openEHR Composition Export";

  const eActions = document.createElement("div");
  eActions.className = "toolbar-group";

  const fmtCanon = document.createElement("button");
  fmtCanon.type = "button";
  fmtCanon.className = "btn btn-sm " + (exportFormat === "canonical" ? "btn-primary" : "btn-secondary");
  fmtCanon.textContent = "Canonical JSON";
  fmtCanon.addEventListener("click", () => onToggleFormat("canonical"));

  const fmtFlat = document.createElement("button");
  fmtFlat.type = "button";
  fmtFlat.className = "btn btn-sm " + (exportFormat === "flat" ? "btn-primary" : "btn-secondary");
  fmtFlat.textContent = "Flat JSON";
  fmtFlat.addEventListener("click", () => onToggleFormat("flat"));

  const jsonObj =
    exportFormat === "canonical"
      ? buildCanonicalComposition(opt, store)
      : buildFlatComposition(opt, store);
  const jsonStr = JSON.stringify(jsonObj, null, 2);

  const copyJson = document.createElement("button");
  copyJson.type = "button";
  copyJson.className = "btn btn-secondary btn-sm";
  copyJson.textContent = "Copy JSON";
  copyJson.addEventListener("click", () => {
    navigator.clipboard?.writeText(jsonStr);
    copyJson.textContent = "Copied!";
    setTimeout(() => (copyJson.textContent = "Copy JSON"), 1500);
  });

  const dlJson = document.createElement("button");
  dlJson.type = "button";
  dlJson.className = "btn btn-secondary btn-sm";
  dlJson.textContent = "Download .json";
  dlJson.addEventListener("click", () => {
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = opt.templateId + "-" + exportFormat + ".json";
    a.click();
    URL.revokeObjectURL(url);
  });

  eActions.appendChild(fmtCanon);
  eActions.appendChild(fmtFlat);
  eActions.appendChild(copyJson);
  eActions.appendChild(dlJson);
  eHead.appendChild(eTitle);
  eHead.appendChild(eActions);
  exportPanel.appendChild(eHead);

  const pre = document.createElement("pre");
  pre.className = "json-pre";
  pre.textContent = jsonStr;
  exportPanel.appendChild(pre);

  split.appendChild(reportPanel);
  if (devMode) {
    split.appendChild(exportPanel);
  }
  container.appendChild(split);
}
