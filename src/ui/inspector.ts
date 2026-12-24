import type { OptNode, ParsedOpt } from "../opt/parser";
import { computeDirectiveStats } from "../opt/parser";
import { DIRECTIVE_UI_MAPPINGS } from "../opt/directives";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderInspectorHtml(opt: ParsedOpt, selectedNode: OptNode | null): string {
  const stats = computeDirectiveStats(opt);

  let nodeSection = "";
  if (!selectedNode) {
    nodeSection =
      '<div class="insp-empty">' +
      "<p>Click any organiser, MST core concept, field, or <code>Site(s)</code> button in the form to inspect its openEHR path, GastrOS GUI directives, and <code>ui.*</code> paper mapping.</p>" +
      "</div>";
  } else {
    const directivesHtml =
      selectedNode.directives.length === 0
        ? '<p class="insp-muted">No GUI directives on this node (transparent/default rendering; in <code>ui.*</code>, transparent clusters correspond to implicit <code>ui.hide_structural</code> flattening).</p>'
        : selectedNode.directives
            .map((d) => {
              const map = DIRECTIVE_UI_MAPPINGS[d.name];
              const catClass =
                map.category === "core"
                  ? "badge-core"
                  : map.category === "projection-profile"
                  ? "badge-proj"
                  : "badge-unused";
              return (
                '<div class="insp-dir-card">' +
                '<div class="insp-dir-head">' +
                '<code class="insp-dir-raw">' + esc(d.raw) + "</code>" +
                '<span class="insp-badge ' + catClass + '">' + esc(map.uiKey) + "</span>" +
                "</div>" +
                '<p class="insp-dir-summary">' + esc(map.summary) + "</p>" +
                '<p class="insp-dir-fit"><strong>ui.* fit:</strong> ' + esc(map.fit) + "</p>" +
                "</div>"
              );
            })
            .join("");

    nodeSection =
      '<div class="insp-node">' +
      '<div class="insp-node-title">' + esc(selectedNode.label) + "</div>" +
      '<div class="insp-kv"><span>RM type</span><code>' + esc(selectedNode.rmType) + "</code></div>" +
      (selectedNode.valueConstraint
        ? '<div class="insp-kv"><span>Value type</span><code>' + esc(selectedNode.valueConstraint.valueRmType) + "</code></div>"
        : "") +
      '<div class="insp-kv"><span>Archetype</span><code>' + esc(selectedNode.enclosingArchetypeId) + "</code></div>" +
      '<div class="insp-kv"><span>Node ID</span><code>' + esc(selectedNode.nodeId || "(root)") + "</code></div>" +
      '<div class="insp-kv"><span>Occurrences</span><code>' +
      selectedNode.occurrences.lower +
      ".." +
      (selectedNode.occurrences.upper === null ? "*" : selectedNode.occurrences.upper) +
      "</code></div>" +
      (selectedNode.description
        ? '<div class="insp-desc"><strong>Ontology description:</strong> ' + esc(selectedNode.description) + "</div>"
        : "") +
      '<div class="insp-path-box"><span>openEHR path</span><code>' + esc(selectedNode.path || "/") + "</code></div>" +
      (selectedNode.rawAnnotation
        ? '<div class="insp-path-box"><span>Raw annotation (id="default")</span><code>' + esc(selectedNode.rawAnnotation) + "</code></div>"
        : "") +
      '<h4 class="insp-subhead">Directives &amp; ui.* Mapping</h4>' +
      directivesHtml +
      "</div>";
  }

  const statRows = Object.entries(stats.byDirective)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => {
      const m = DIRECTIVE_UI_MAPPINGS[name as keyof typeof DIRECTIVE_UI_MAPPINGS];
      const dot = m.category === "core" ? "dot-core" : "dot-proj";
      return (
        '<tr><td><span class="dot ' + dot + '"></span><code>' +
        esc(name) +
        '</code></td><td class="num">' +
        count +
        "</td><td><code>" +
        esc(m.uiKey) +
        "</code></td></tr>"
      );
    })
    .join("");

  return (
    '<div class="insp-header">' +
    "<h3>GUI Directive Inspector</h3>" +
    '<span class="insp-pill">' + esc(opt.templateId) + " (" + esc(opt.language) + ")</span>" +
    "</div>" +
    nodeSection +
    '<details class="insp-stats" open>' +
    "<summary>Template Directive Summary (" +
    stats.totalDirectives +
    " total, " +
    stats.coreConceptKeys.size +
    " core concepts)</summary>" +
    '<table class="insp-table"><thead><tr><th>Directive</th><th class="num">N</th><th>ui.* key</th></tr></thead><tbody>' +
    statRows +
    "</tbody></table>" +
    "</details>"
  );
}
