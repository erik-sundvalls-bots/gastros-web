export type DirectiveName =
  | "isCoreConcept"
  | "isOrganiser"
  | "showAs"
  | "showWithParent"
  | "showValueContext"
  | "alternateStyle"
  | "break"
  | "showInstances"
  | "formAspects"
  | "showText"
  | "grid"
  | "showDescription"
  | "hideOnGUI"
  | "hideChildren";

export const KNOWN_DIRECTIVES: ReadonlySet<string> = new Set<DirectiveName>([
  "isCoreConcept",
  "isOrganiser",
  "showAs",
  "showWithParent",
  "showValueContext",
  "alternateStyle",
  "break",
  "showInstances",
  "formAspects",
  "showText",
  "grid",
  "showDescription",
  "hideOnGUI",
  "hideChildren",
]);

export interface GridColumnSpec {
  kind: "column" | "composite";
  name: string;
  path?: string;
  showCell: boolean;
  separator?: string;
  components?: string[];
}

export interface GridConfig {
  cellEditable: boolean;
  detailedEditor: boolean;
  columns: GridColumnSpec[];
}

export interface AlternateStyleConfig {
  align: "horizontal" | "vertical";
  label: boolean;
  border: boolean;
}

export interface ParsedDirective {
  name: DirectiveName;
  args: string[];
  raw: string;
  showAsMode?: "splash" | "form";
  showAsBehavior?: "smart" | "modal" | "modeless";
  showWithParentMode?: "simple" | "merged";
  showValueContextMode?: "organise" | "append";
  breakStyle?: "next" | "tab" | "parent";
  instances?: number;
  showTextMode?: "multi" | "smart";
  formAspects?: { width?: number; height?: number };
  alternateStyle?: AlternateStyleConfig;
  grid?: GridConfig;
}

export interface UiAnnotationMapping {
  directive: DirectiveName;
  uiKey: string;
  category: "core" | "projection-profile" | "unused";
  fit: string;
  summary: string;
}

export const DIRECTIVE_UI_MAPPINGS: Record<DirectiveName, UiAnnotationMapping> = {
  isCoreConcept: {
    directive: "isCoreConcept",
    uiKey: "ui.core_concept",
    category: "core",
    fit: "Direct — encodes MST term level with a Present? checkbox gate",
    summary: "Renders an MST term as a presence-gated section; checking Present? reveals its attributes.",
  },
  isOrganiser: {
    directive: "isOrganiser",
    uiKey: "ui.organiser",
    category: "core",
    fit: "Direct — framed MST heading container; clusters without it are flattened",
    summary: "Renders a CLUSTER as a visible framed heading group (e.g. NORMAL, LUMEN, MUCOSA).",
  },
  showAs: {
    directive: "showAs",
    uiKey: "ui.disclosure (on_demand)",
    category: "core",
    fit: "Good — secondary interaction space; splash/smart is a CUI projection detail",
    summary: "Turns an element (typically Site(s)) into a compact button opening a popup picker.",
  },
  showWithParent: {
    directive: "showWithParent",
    uiKey: "ui.inline_with_parent",
    category: "core",
    fit: "Direct — places child on the same header row as its parent core concept",
    summary: "Renders a child control (e.g. Site(s) splash button) inline next to its parent's Present? checkbox.",
  },
  showValueContext: {
    directive: "showValueContext",
    uiKey: "ui.value_context",
    category: "core",
    fit: "Direct — organises or prefixes coded options using ontology descriptions",
    summary: "Groups dropdown options by their ontology description (organise) or prefixes [description] (append).",
  },
  showInstances: {
    directive: "showInstances",
    uiKey: "ui.initial_instances",
    category: "core",
    fit: "Direct — pre-allocates N repeatable slots (e.g. 4 Diagnosis rows)",
    summary: "Displays N initial repeatable instances of a cluster (e.g. 4 Diagnosis rows).",
  },
  showDescription: {
    directive: "showDescription",
    uiKey: "ui.description_role",
    category: "core",
    fit: "Direct — shows ontology description alongside the label",
    summary: "Displays the node's ontology description alongside its term label.",
  },
  hideOnGUI: {
    directive: "hideOnGUI",
    uiKey: "ui.hide_structural",
    category: "unused",
    fit: "Direct in intent (implemented in C# SDE, never used in any GastrOS OPT)",
    summary: "Hides the node from the generated GUI.",
  },
  hideChildren: {
    directive: "hideChildren",
    uiKey: "ui.hide_structural (children)",
    category: "unused",
    fit: "Partial (implemented in C# SDE, never used in any GastrOS OPT)",
    summary: "Hides child controls of a container.",
  },
  alternateStyle: {
    directive: "alternateStyle",
    uiKey: "none (projection profile)",
    category: "projection-profile",
    fit: "Widget skin / alignment — belongs in a CUI projection profile",
    summary: "Renders coded text as radio buttons or multi-choice checkboxes instead of a dropdown.",
  },
  break: {
    directive: "break",
    uiKey: "none (projection profile)",
    category: "projection-profile",
    fit: "Layout / tab chrome — belongs in a projection profile",
    summary: "Inserts a layout break: next column/group (next), new tab (tab), or splits parent container (parent).",
  },
  formAspects: {
    directive: "formAspects",
    uiKey: "none (projection profile)",
    category: "projection-profile",
    fit: "Pixel dimensions — belongs in a projection profile",
    summary: "Specifies preferred form width and height in pixels.",
  },
  showText: {
    directive: "showText",
    uiKey: "none (projection profile)",
    category: "projection-profile",
    fit: "Widget hint — belongs in a projection profile",
    summary: "Renders a text field as a multi-line textarea (multi).",
  },
  grid: {
    directive: "grid",
    uiKey: "none (projection profile)",
    category: "projection-profile",
    fit: "Tabular layout — belongs in a projection profile",
    summary: "Renders a repeating section (Vital Signs, Adverse Reactions) as a multi-column data grid.",
  },
};

function canonicalDirectiveName(rawName: string): DirectiveName | null {
  for (const name of KNOWN_DIRECTIVES) {
    if (name.toLowerCase() === rawName.toLowerCase()) {
      return name as DirectiveName;
    }
  }
  return null;
}

function splitTopLevelArgs(argStr: string): string[] {
  const args: string[] = [];
  let current = "";
  let braceDepth = 0;
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    if (ch === "{") braceDepth++;
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
    if (ch === "," && braceDepth === 0) {
      const trimmed = current.trim();
      if (trimmed) args.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }
  const trimmed = current.trim();
  if (trimmed) args.push(trimmed);
  return args;
}

function parseGrid(args: string[]): GridConfig {
  let cellEditable = false;
  let detailedEditor = false;
  const columns: GridColumnSpec[] = [];

  for (const arg of args) {
    const lower = arg.toLowerCase();
    if (lower === "celleditable") {
      cellEditable = true;
      continue;
    }
    if (lower === "detailededitor") {
      detailedEditor = true;
      continue;
    }
    const colMatch = arg.match(/^column\{(.+)\}$/i);
    if (colMatch) {
      const parts = colMatch[1].split(";").map((p) => p.trim()).filter(Boolean);
      let name = "";
      let path = "";
      let showCell = false;
      for (const p of parts) {
        if (p.toLowerCase().startsWith("name=")) name = p.slice(5).trim();
        else if (p.toLowerCase().startsWith("path=")) path = p.slice(5).trim();
        else if (p.toLowerCase() === "showcell") showCell = true;
      }
      columns.push({ kind: "column", name, path, showCell });
      continue;
    }
    const compMatch = arg.match(/^composite\{(.+)\}$/i);
    if (compMatch) {
      const parts = compMatch[1].split(";").map((p) => p.trim()).filter(Boolean);
      let name = "";
      let separator = "/";
      const components: string[] = [];
      for (const p of parts) {
        if (p.toLowerCase().startsWith("name=")) name = p.slice(5).trim();
        else if (p.toLowerCase().startsWith("separator=")) separator = p.slice(10).trim();
        else if (p.toLowerCase().startsWith("component=")) components.push(p.slice(10).trim());
      }
      columns.push({ kind: "composite", name, separator, components, showCell: true });
    }
  }

  return { cellEditable, detailedEditor, columns };
}

/**
 * Parses a GastrOS annotation string (e.g. "showAs(splash,smart));showWithParent (simple)").
 * Tolerates the upstream double-parenthesis typo and nested braces in grid(...).
 */
export function parseDirectives(rawAnnotation: string): ParsedDirective[] {
  const results: ParsedDirective[] = [];
  if (!rawAnnotation || !rawAnnotation.trim()) return results;

  const len = rawAnnotation.length;
  let i = 0;

  while (i < len) {
    while (i < len && /[\s;)]/.test(rawAnnotation[i])) i++;
    if (i >= len) break;

    const start = i;
    const nameMatch = rawAnnotation.slice(i).match(/^([A-Za-z_][A-Za-z0-9_]*)/);
    if (!nameMatch) {
      i++;
      continue;
    }
    const rawName = nameMatch[1];
    i += rawName.length;

    while (i < len && /\s/.test(rawAnnotation[i])) i++;

    let args: string[] = [];
    if (i < len && rawAnnotation[i] === "(") {
      i++;
      const argStart = i;
      let parenDepth = 1;
      let braceDepth = 0;
      while (i < len && parenDepth > 0) {
        const ch = rawAnnotation[i];
        if (ch === "{") braceDepth++;
        else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
        else if (ch === "(" && braceDepth === 0) parenDepth++;
        else if (ch === ")" && braceDepth === 0) parenDepth--;
        if (parenDepth > 0) i++;
      }
      const argContent = rawAnnotation.slice(argStart, i);
      if (i < len && rawAnnotation[i] === ")") i++;
      args = splitTopLevelArgs(argContent);
    }

    const name = canonicalDirectiveName(rawName);
    if (!name) continue;

    const raw = rawAnnotation.slice(start, i).trim();
    const d: ParsedDirective = { name, args, raw };

    switch (name) {
      case "showAs": {
        const m = (args[0] || "splash").toLowerCase();
        d.showAsMode = m === "form" ? "form" : "splash";
        const b = (args[1] || "smart").toLowerCase();
        d.showAsBehavior = b === "modal" || b === "modeless" ? b : "smart";
        break;
      }
      case "showWithParent": {
        const m = (args[0] || "simple").toLowerCase();
        d.showWithParentMode = m === "merged" ? "merged" : "simple";
        break;
      }
      case "showValueContext": {
        const m = (args[0] || "organise").toLowerCase();
        d.showValueContextMode = m === "append" ? "append" : "organise";
        break;
      }
      case "break": {
        const b = (args[0] || "next").toLowerCase();
        d.breakStyle = b === "tab" || b === "parent" ? b : "next";
        break;
      }
      case "showInstances": {
        const n = parseInt(args[0] || "1", 10);
        d.instances = Number.isFinite(n) && n > 0 ? n : 1;
        break;
      }
      case "showText": {
        const m = (args[0] || "multi").toLowerCase();
        d.showTextMode = m === "smart" ? "smart" : "multi";
        break;
      }
      case "formAspects": {
        const fa: { width?: number; height?: number } = {};
        for (const a of args) {
          const wm = a.match(/width\s*=\s*(\d+)/i);
          if (wm) fa.width = parseInt(wm[1], 10);
          const hm = a.match(/height\s*=\s*(\d+)/i);
          if (hm) fa.height = parseInt(hm[1], 10);
        }
        d.formAspects = fa;
        break;
      }
      case "alternateStyle": {
        const cfg: AlternateStyleConfig = { align: "vertical", label: true, border: false };
        for (const a of args) {
          const am = a.match(/align\s*=\s*(horizontal|vertical)/i);
          if (am) cfg.align = am[1].toLowerCase() as "horizontal" | "vertical";
          const lm = a.match(/label\s*=\s*(true|false)/i);
          if (lm) cfg.label = lm[1].toLowerCase() === "true";
          const bm = a.match(/border\s*=\s*(true|false)/i);
          if (bm) cfg.border = bm[1].toLowerCase() === "true";
        }
        d.alternateStyle = cfg;
        break;
      }
      case "grid": {
        d.grid = parseGrid(args);
        break;
      }
    }

    results.push(d);
  }

  return results;
}
