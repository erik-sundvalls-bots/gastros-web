import { parseOptXml, type ParsedOpt, type OptNode } from "./opt/parser";
import { FormStore, loadDemoCase, type ExamKind, type ExamLang } from "./model/formState";
import {
  extractNavSections,
  renderSectionInto,
  renderSplashModal,
  renderReportExportView,
  type NavSection,
} from "./ui/renderer";
import { renderInspectorHtml } from "./ui/inspector";

const OPT_FILES: Record<ExamKind, Record<ExamLang, string>> = {
  UpperGIS: {
    en: "opts/MST_v2-UpperGIS.opt",
    tr: "opts/MST_v2-UpperGIS.tr-TR.opt",
  },
  LowerGIS: {
    en: "opts/MST_v2-LowerGIS.opt",
    tr: "opts/MST_v2-LowerGIS.tr-TR.opt",
  },
  ERCP: {
    en: "opts/MST_v2-ERCP.opt",
    tr: "opts/MST_v2-ERCP.tr-TR.opt",
  },
};

export interface AppState {
  exam: ExamKind;
  lang: ExamLang;
  viewMode: "entry" | "report";
  exportFormat: "canonical" | "flat";
  showInspector: boolean;
  opt: ParsedOpt | null;
  sections: NavSection[];
  activeSectionId: string | null;
  selectedNode: OptNode | null;
  splashTarget: { node: OptNode; instancePrefix: string } | null;
  store: FormStore;
  loading: boolean;
  error: string | null;
}

const optCache = new Map<string, ParsedOpt>();

export async function loadOptFromUrl(url: string): Promise<ParsedOpt> {
  const cached = optCache.get(url);
  if (cached) return cached;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error("Failed to load OPT (" + resp.status + "): " + url);
  const xml = await resp.text();
  const parsed = parseOptXml(xml);
  optCache.set(url, parsed);
  return parsed;
}

export function mountApp(rootEl: HTMLElement, initialOpt?: ParsedOpt): {
  state: AppState;
  render: () => void;
  selectExam: (exam: ExamKind, lang: ExamLang) => Promise<void>;
} {
  const state: AppState = {
    exam: "UpperGIS",
    lang: "en",
    viewMode: "entry",
    exportFormat: "canonical",
    showInspector: true,
    opt: initialOpt ?? null,
    sections: initialOpt ? extractNavSections(initialOpt) : [],
    activeSectionId: null,
    selectedNode: null,
    splashTarget: null,
    store: new FormStore(),
    loading: !initialOpt,
    error: null,
  };

  if (state.sections.length > 0) {
    // Default to first Findings organ so the user immediately sees MST core concepts
    const firstFinding = state.sections.find((s) => s.group.startsWith("Findings")) ?? state.sections[0];
    state.activeSectionId = firstFinding.id;
    state.selectedNode = firstFinding.node;
  }

  async function selectExam(exam: ExamKind, lang: ExamLang): Promise<void> {
    state.exam = exam;
    state.lang = lang;
    state.loading = true;
    state.error = null;
    state.splashTarget = null;
    render();

    try {
      const opt = await loadOptFromUrl(OPT_FILES[exam][lang]);
      state.opt = opt;
      state.store.reset();
      state.sections = extractNavSections(opt);
      const firstFinding =
        state.sections.find((s) => s.group.startsWith("Findings")) ?? state.sections[0] ?? null;
      state.activeSectionId = firstFinding?.id ?? null;
      state.selectedNode = firstFinding?.node ?? null;
      state.loading = false;
    } catch (err) {
      state.loading = false;
      state.error = err instanceof Error ? err.message : String(err);
    }
    render();
  }

  function render(): void {
    rootEl.innerHTML = "";

    // 1. Topbar
    const topbar = document.createElement("header");
    topbar.className = "topbar";

    const brand = document.createElement("div");
    brand.className = "brand";
    brand.innerHTML =
      '<h1>GastrOS Web</h1><span class="subtitle">openEHR + MST v2 Directive-Driven GUI</span>';
    topbar.appendChild(brand);

    const controls = document.createElement("div");
    controls.className = "topbar-controls";

    // Exam picker
    const examSeg = document.createElement("div");
    examSeg.className = "segmented";
    examSeg.setAttribute("role", "group");
    examSeg.setAttribute("aria-label", "Exam template");
    (["UpperGIS", "LowerGIS", "ERCP"] as ExamKind[]).forEach((ex) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = ex === "UpperGIS" ? "Upper GIS" : ex === "LowerGIS" ? "Lower GIS" : "ERCP";
      if (state.exam === ex) btn.className = "active";
      btn.addEventListener("click", () => selectExam(ex, state.lang));
      examSeg.appendChild(btn);
    });
    controls.appendChild(examSeg);

    // Language toggle
    const langSeg = document.createElement("div");
    langSeg.className = "segmented";
    langSeg.setAttribute("role", "group");
    langSeg.setAttribute("aria-label", "Template language");
    (["en", "tr"] as ExamLang[]).forEach((lg) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = lg === "en" ? "EN" : "TR";
      if (state.lang === lg) btn.className = "active";
      btn.addEventListener("click", () => selectExam(state.exam, lg));
      langSeg.appendChild(btn);
    });
    controls.appendChild(langSeg);

    // View mode toggle
    const modeSeg = document.createElement("div");
    modeSeg.className = "segmented";
    const entryBtn = document.createElement("button");
    entryBtn.type = "button";
    entryBtn.textContent = "Data Entry";
    if (state.viewMode === "entry") entryBtn.className = "active";
    entryBtn.addEventListener("click", () => {
      state.viewMode = "entry";
      render();
    });
    const reportBtn = document.createElement("button");
    reportBtn.type = "button";
    reportBtn.textContent = "Report & Export";
    if (state.viewMode === "report") reportBtn.className = "active";
    reportBtn.addEventListener("click", () => {
      state.viewMode = "report";
      render();
    });
    modeSeg.appendChild(entryBtn);
    modeSeg.appendChild(reportBtn);
    controls.appendChild(modeSeg);

    topbar.appendChild(controls);

    // Right actions
    const right = document.createElement("div");
    right.className = "topbar-right";

    const demoBtn = document.createElement("button");
    demoBtn.type = "button";
    demoBtn.className = "btn btn-top btn-sm";
    demoBtn.textContent = "Load Demo Case";
    demoBtn.addEventListener("click", () => {
      if (!state.opt) return;
      loadDemoCase(state.opt, state.store, state.exam);
      render();
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "btn btn-top btn-sm";
    clearBtn.textContent = "Clear";
    clearBtn.addEventListener("click", () => {
      state.store.reset();
      render();
    });

    const inspBtn = document.createElement("button");
    inspBtn.type = "button";
    inspBtn.className = "btn btn-top btn-sm" + (state.showInspector ? " active" : "");
    inspBtn.textContent = state.showInspector ? "Inspector: On" : "Inspector: Off";
    inspBtn.addEventListener("click", () => {
      state.showInspector = !state.showInspector;
      render();
    });

    right.appendChild(demoBtn);
    right.appendChild(clearBtn);
    right.appendChild(inspBtn);
    topbar.appendChild(right);
    rootEl.appendChild(topbar);

    // 2. Main content
    if (state.loading) {
      const loadDiv = document.createElement("div");
      loadDiv.className = "loading-box";
      loadDiv.textContent = "Loading operational template (" + state.exam + " " + state.lang.toUpperCase() + ")…";
      rootEl.appendChild(loadDiv);
    } else if (state.error || !state.opt) {
      const errDiv = document.createElement("div");
      errDiv.className = "loading-box";
      errDiv.textContent = "Error: " + (state.error || "No template loaded");
      rootEl.appendChild(errDiv);
    } else if (state.viewMode === "report") {
      const ws = document.createElement("main");
      ws.className = "workspace report-mode";
      renderReportExportView(ws, state.opt, state.store, state.exportFormat, (fmt) => {
        state.exportFormat = fmt;
        render();
      });
      rootEl.appendChild(ws);
    } else {
      const ws = document.createElement("main");
      ws.className = "workspace" + (state.showInspector ? "" : " inspector-hidden");

      // Sidebar
      const sidebar = document.createElement("aside");
      sidebar.className = "sidebar";

      // Patient/Exam Wrapper
      const patDetails = document.createElement("details");
      patDetails.className = "patient-card";
      patDetails.open = true;
      const patSum = document.createElement("summary");
      patSum.textContent = "Patient & Exam Wrapper";
      patDetails.appendChild(patSum);

      const patBody = document.createElement("div");
      patBody.className = "patient-fields";
      const metaFields: [keyof typeof state.store.meta, string][] = [
        ["patientName", "Patient Name"],
        ["patientId", "Patient ID"],
        ["examDate", "Exam Date/Time"],
        ["endoscopist", "Endoscopist"],
        ["instrument", "Instrument"],
      ];
      for (const [key, label] of metaFields) {
        const lbl = document.createElement("label");
        lbl.textContent = label;
        const inp = document.createElement("input");
        inp.type = key === "examDate" ? "datetime-local" : "text";
        inp.value = state.store.meta[key];
        inp.addEventListener("input", () => {
          state.store.meta[key] = inp.value;
        });
        lbl.appendChild(inp);
        patBody.appendChild(lbl);
      }
      patDetails.appendChild(patBody);
      sidebar.appendChild(patDetails);

      // Section navigation
      const navCard = document.createElement("nav");
      navCard.className = "nav-card";
      navCard.setAttribute("aria-label", "Exam sections");

      const grouped = new Map<string, NavSection[]>();
      for (const s of state.sections) {
        let arr = grouped.get(s.group);
        if (!arr) {
          arr = [];
          grouped.set(s.group, arr);
        }
        arr.push(s);
      }

      for (const [groupName, items] of grouped.entries()) {
        const gTitle = document.createElement("div");
        gTitle.className = "nav-group-title";
        gTitle.textContent = groupName;
        navCard.appendChild(gTitle);

        const ul = document.createElement("ul");
        ul.className = "nav-list";
        for (const sec of items) {
          const li = document.createElement("li");
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "nav-btn" + (state.activeSectionId === sec.id ? " active" : "");
          const lblSpan = document.createElement("span");
          lblSpan.textContent = sec.label;
          btn.appendChild(lblSpan);

          const count = state.store.countPopulatedInSubtree(sec.node);
          if (count > 0) {
            const badge = document.createElement("span");
            badge.className = "nav-count";
            badge.textContent = String(count);
            btn.appendChild(badge);
          }
          btn.addEventListener("click", () => {
            state.activeSectionId = sec.id;
            state.selectedNode = sec.node;
            render();
          });
          li.appendChild(btn);
          ul.appendChild(li);
        }
        navCard.appendChild(ul);
      }
      sidebar.appendChild(navCard);
      ws.appendChild(sidebar);

      // Main form pane
      const mainPane = document.createElement("section");
      mainPane.className = "main-pane";
      const activeSec =
        state.sections.find((s) => s.id === state.activeSectionId) ?? state.sections[0];
      if (activeSec) {
        renderSectionInto(
          mainPane,
          activeSec.node,
          state.store,
          {
            onSelectNode: (node) => {
              state.selectedNode = node;
              const insp = rootEl.querySelector(".inspector-pane");
              if (insp && state.opt) {
                insp.innerHTML = renderInspectorHtml(state.opt, state.selectedNode);
              }
            },
            onChange: () => render(),
            onOpenSplash: (node, instancePrefix) => {
              state.splashTarget = { node, instancePrefix };
              render();
            },
          },
          state.selectedNode?.path ?? null
        );
      }
      ws.appendChild(mainPane);

      // Right inspector pane
      if (state.showInspector) {
        const insp = document.createElement("aside");
        insp.className = "inspector-pane";
        insp.innerHTML = renderInspectorHtml(state.opt, state.selectedNode);
        ws.appendChild(insp);
      }

      rootEl.appendChild(ws);
    }

    // 3. Splash modal if open
    if (state.splashTarget) {
      const modal = renderSplashModal(
        state.splashTarget.node,
        state.store,
        state.splashTarget.instancePrefix,
        () => {
          state.splashTarget = null;
          render();
        },
        () => {
          // Live update behind modal without closing
        }
      );
      rootEl.appendChild(modal);
    }

    // 4. Footer with upstream credit & MST copyright notice
    const footer = document.createElement("footer");
    footer.className = "app-footer";
    footer.innerHTML =
      '<div>Derived from <a href="https://github.com/atalagk/GastrOS" target="_blank" rel="noopener">atalagk/GastrOS</a> (GPL-3.0) by Koray Atalag &amp; University of Auckland.</div>' +
      "<div><strong>MST v2 Copyright:</strong> Minimal Standard Terminology for Gastrointestinal Endoscopy &copy; ESGE 1995 / WEO (OMED) 2008.</div>";
    rootEl.appendChild(footer);
  }

  render();
  if (!initialOpt) {
    void selectExam(state.exam, state.lang);
  }

  return { state, render, selectExam };
}

// Browser auto-mount
const appEl = document.getElementById("app");
if (appEl) {
  mountApp(appEl);
}
