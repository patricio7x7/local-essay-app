(() => {
  const APP_VERSION = "0.3.1";
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const cloneData = (x) => JSON.parse(JSON.stringify(x));

  const uid = () =>
    crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now();

  const escapeHtml = (t) =>
    String(t || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  function serializeInlineNode(node) {
    if (node.nodeType === 3) return escapeHtml((node.nodeValue || "").replace(/\r?\n/g, ""));
    if (node.nodeType !== 1) return "";
    let inner = "";
    node.childNodes.forEach((c) => {
      inner += serializeInlineNode(c);
    });
    if (!inner) return "";
    const tag = node.tagName.toLowerCase();
    const st = node.style || {};
    const fw = st.fontWeight || "";
    const td = st.textDecoration || st.textDecorationLine || "";
    const isBold = tag === "b" || tag === "strong" || (tag === "span" && (fw === "bold" || Number(fw) >= 600));
    const isItalic = tag === "i" || tag === "em" || (tag === "span" && st.fontStyle === "italic");
    const isUnder = tag === "u" || (tag === "span" && td.includes("underline"));
    if (isUnder) inner = `<u>${inner}</u>`;
    if (isItalic) inner = `<i>${inner}</i>`;
    if (isBold) inner = `<b>${inner}</b>`;
    return inner;
  }

  function sanitizeInlineHtml(source) {
    let root;
    if (typeof source === "string") {
      root = document.createElement("div");
      root.innerHTML = source;
    } else if (source && source.childNodes) {
      root = source;
    } else {
      return null;
    }
    let out = "";
    root.childNodes.forEach((c) => {
      out += serializeInlineNode(c);
    });
    return /<(b|i|u)>/.test(out) ? out : null;
  }

  function inlineHtmlToMarkdown(html) {
    const root = document.createElement("div");
    root.innerHTML = html || "";
    const walkNode = (node) => {
      if (node.nodeType === 3) return node.nodeValue || "";
      if (node.nodeType !== 1) return "";
      let inner = "";
      node.childNodes.forEach((c) => {
        inner += walkNode(c);
      });
      if (!inner) return "";
      const tag = node.tagName.toLowerCase();
      if (tag === "b" || tag === "strong") return `**${inner}**`;
      if (tag === "i" || tag === "em") return `*${inner}*`;
      if (tag === "u") return `<u>${inner}</u>`;
      return inner;
    };
    let out = "";
    root.childNodes.forEach((c) => {
      out += walkNode(c);
    });
    return out;
  }

  function inlineHtmlToRtf(html, esc) {
    const root = document.createElement("div");
    root.innerHTML = html || "";
    const walkNode = (node) => {
      if (node.nodeType === 3) return esc(node.nodeValue || "");
      if (node.nodeType !== 1) return "";
      let inner = "";
      node.childNodes.forEach((c) => {
        inner += walkNode(c);
      });
      if (!inner) return "";
      const tag = node.tagName.toLowerCase();
      if (tag === "b" || tag === "strong") return `{\\b ${inner}}`;
      if (tag === "i" || tag === "em") return `{\\i ${inner}}`;
      if (tag === "u") return `{\\ul ${inner}}`;
      return inner;
    };
    let out = "";
    root.childNodes.forEach((c) => {
      out += walkNode(c);
    });
    return out;
  }

  const emptySentence = (text = "", html = null) => {
    const vid = uid();
    const v = { id: vid, text };
    if (html) v.html = html;
    return { id: uid(), versions: [v], activeVersionId: vid };
  };
  const emptyParagraph = (style = "body") => ({ id: uid(), style, sentences: [emptySentence()] });
  const emptySection = (heading = "") => ({ id: uid(), heading, paragraphs: [emptyParagraph()] });
  const emptyDoc = () => ({ title: "Untitled", sections: [emptySection()], notes: [], references: [] });

  const activeVersion = (s) => s.versions.find((x) => x.id === s.activeVersionId) || s.versions[0] || null;
  const activeText = (s) => {
    const v = activeVersion(s);
    return (v && v.text) || "";
  };
  const activeHtml = (s) => {
    const v = activeVersion(s);
    if (v && v.html) return v.html;
    return escapeHtml(activeText(s));
  };
  const setActiveContent = (s, text, html = null) => {
    let v = s.versions.find((x) => x.id === s.activeVersionId);
    if (!v) {
      v = { id: uid(), text };
      s.versions.push(v);
      s.activeVersionId = v.id;
    } else {
      v.text = text;
    }
    if (html) v.html = html;
    else delete v.html;
  };
  const setActiveText = (s, text) => setActiveContent(s, text, null);

  const walk = (doc, fn) => {
    doc.sections.forEach((sec, si) => {
      sec.paragraphs.forEach((p, pi) => {
        p.sentences.forEach((s, xi) => fn(s, { sec, si, p, pi, xi }));
      });
    });
  };
  const findSentence = (doc, id) => {
    let found = null;
    walk(doc, (s, loc) => {
      if (s.id === id) found = { s, ...loc };
    });
    return found;
  };

  const toMarkdown = (doc) => {
    const parts = [];
    if (doc.title) parts.push("# " + doc.title.trim(), "");
    doc.sections.forEach((sec, si) => {
      if (si > 0 && !sec.heading) parts.push("");
      if (sec.heading) parts.push("## " + sec.heading.trim(), "");
      sec.paragraphs.forEach((p) => {
        const style = p.style || "body";
        const bits = p.sentences
          .map((s) => {
            const v = activeVersion(s);
            const raw = v && v.html ? inlineHtmlToMarkdown(v.html) : activeText(s);
            return raw.trim();
          })
          .filter(Boolean);
        if (!bits.length) return;
        if (style === "h1") parts.push("# " + bits.join(" "), "");
        else if (style === "h2") parts.push("## " + bits.join(" "), "");
        else if (style === "h3") parts.push("### " + bits.join(" "), "");
        else if (style === "h4") parts.push("#### " + bits.join(" "), "");
        else if (style === "ul") {
          bits.forEach((b) => parts.push("- " + b.replace(/\r?\n/g, "  \n")));
          parts.push("");
        } else if (style === "ol") {
          bits.forEach((b, i) => parts.push(i + 1 + ". " + b.replace(/\r?\n/g, "  \n")));
          parts.push("");
        } else {
          bits.forEach((b) => parts.push(b.replace(/\r?\n/g, "  \n"), ""));
        }
      });
    });
    return parts.join("\n").trim() + "\n";
  };
  const toPlain = (doc) => {
    const parts = [];
    if (doc.title) parts.push(doc.title.trim(), "");
    doc.sections.forEach((sec, si) => {
      if (si > 0) parts.push("");
      if (sec.heading) parts.push(sec.heading.trim(), "");
      sec.paragraphs.forEach((p) => {
        const style = p.style || "body";
        const bits = p.sentences.map(activeText).map((x) => x.trim()).filter(Boolean);
        if (!bits.length) return;
        if (style === "ul") {
          bits.forEach((b) => parts.push("- " + b.replace(/\r?\n/g, "\r\n")));
          parts.push("");
        } else if (style === "ol") {
          bits.forEach((b, i) => parts.push(i + 1 + ". " + b.replace(/\r?\n/g, "\r\n")));
          parts.push("");
        } else {
          bits.forEach((b) => parts.push(b.replace(/\r?\n/g, "\r\n"), ""));
        }
      });
    });
    return parts.join("\r\n").trim() + "\r\n";
  };
  const toHtmlArticle = (doc) => {
    const esc = escapeHtml;
    let body = `<h1>${esc(doc.title || "Untitled")}</h1>\n`;
    doc.sections.forEach((sec) => {
      if (sec.heading) body += `<h2>${esc(sec.heading)}</h2>\n`;
      sec.paragraphs.forEach((p) => {
        const style = p.style || "body";
        const bits = p.sentences
          .filter((s) => activeText(s).trim())
          .map((s) => activeHtml(s).trim());
        if (!bits.length) return;
        if (style === "h1" || style === "h2" || style === "h3" || style === "h4") {
          body += `<${style}>${bits.join(" ")}</${style}>\n`;
        } else if (style === "ul") {
          body += "<ul>" + bits.map((b) => `<li>${b.replace(/\r?\n/g, "<br>")}</li>`).join("") + "</ul>\n";
        } else if (style === "ol") {
          body += "<ol>" + bits.map((b) => `<li>${b.replace(/\r?\n/g, "<br>")}</li>`).join("") + "</ol>\n";
        } else {
          bits.forEach((b) => {
            body += `<p>${b.replace(/\r?\n/g, "<br>")}</p>\n`;
          });
        }
      });
    });
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(
      doc.title || "Untitled"
    )}</title><style>body{font:18px/1.6 Georgia,serif;max-width:680px;margin:48px auto;padding:0 20px;color:#222}</style></head><body>${body}</body></html>`;
  };

  const toRtf = (doc) => {
    const esc = (s) =>
      String(s || "")
        .replace(/\\/g, "\\\\")
        .replace(/{/g, "\\{")
        .replace(/}/g, "\\}")
        .replace(/[^\x00-\x7F]/g, (ch) => {
          const code = ch.charCodeAt(0);
          return "\\u" + (code > 32767 ? code - 65536 : code) + "?";
        })
        .replace(/\r?\n/g, "\\line ");
    const rtfBit = (s) => {
      const v = activeVersion(s);
      return v && v.html ? inlineHtmlToRtf(v.html, esc) : esc(activeText(s).trim());
    };
    const out = [
      "{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Times New Roman;}}\\fs24",
      "\\pard\\sa240{\\fs36\\b " + esc(doc.title || "Untitled") + "}\\par",
    ];
    doc.sections.forEach((sec, si) => {
      if (si > 0) {
        out.push("\\pard\\sa160\\par");
      }
      if (sec.heading) {
        out.push("\\pard\\sb240\\sa160{\\fs28\\b " + esc(sec.heading.trim()) + "}\\par");
      }
      sec.paragraphs.forEach((p) => {
        const style = p.style || "body";
        const nonEmpty = p.sentences.filter((s) => activeText(s).trim());
        if (!nonEmpty.length) return;
        const bits = nonEmpty.map(rtfBit);
        if (style === "h1") out.push("\\pard\\sb240\\sa140{\\fs44\\b " + bits.join(" ") + "}\\par");
        else if (style === "h2") out.push("\\pard\\sb220\\sa120{\\fs34\\b " + bits.join(" ") + "}\\par");
        else if (style === "h3") out.push("\\pard\\sb180\\sa100{\\fs28\\b " + bits.join(" ") + "}\\par");
        else if (style === "h4") out.push("\\pard\\sb140\\sa100{\\fs24\\b " + bits.join(" ") + "}\\par");
        else if (style === "ul") {
          bits.forEach((b, idx) => {
            const sa = idx === bits.length - 1 ? "\\sa200" : "\\sa60";
            out.push("\\pard\\li360" + sa + "\\bullet  " + b + "\\par");
          });
        } else if (style === "ol") {
          bits.forEach((b, i) => {
            const sa = i === bits.length - 1 ? "\\sa200" : "\\sa60";
            out.push("\\pard\\li360" + sa + String(i + 1) + ". " + b + "\\par");
          });
        } else {
          bits.forEach((b) => {
            out.push("\\pard\\sa200\\sl276\\slmult1 " + b + "\\par");
          });
        }
      });
    });
    out.push("}");
    return out.join("\n") + "\n";
  };

  const slugName = (title) => {
    const s = String(title || "untitled")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "untitled";
    return s + ".folio.json";
  };

  const textToDoc = (title, raw) => {
    const d = emptyDoc();
    d.title = title.replace(/\.(md|txt)$/i, "") || "Untitled";
    const paras = String(raw).replace(/\r/g, "").split(/\n\s*\n/).map((x) => x.replace(/\n/g, " ").trim()).filter(Boolean);
    if (!paras.length) return d;
    d.sections[0].heading = "";
    d.sections[0].paragraphs = paras.map((para) => {
      const bits = para.split(/(?<=[.!?])\s+/).filter(Boolean);
      return { id: uid(), style: "body", sentences: (bits.length ? bits : [para]).map((b) => emptySentence(b)) };
    });
    return d;
  };

  const counts = (doc) => {
    let words = 0,
      chars = 0,
      sentences = 0,
      paragraphs = 0;
    doc.sections.forEach((sec) => {
      sec.paragraphs.forEach((p) => {
        const t = p.sentences.map(activeText).join(" ").trim();
        if (t) paragraphs++;
        p.sentences.forEach((s) => {
          const x = activeText(s).trim();
          if (x) {
            sentences++;
            chars += x.length;
            words += x.split(/\s+/).filter(Boolean).length;
          }
        });
      });
    });
    return { words, chars, sentences, paragraphs, sections: doc.sections.length };
  };

  let doc = emptyDoc();
  let selectedId = null;
  let undo = [];
  let redo = [];
  let saveTimer = null;
  let skipPush = false;
  let dragPayload = null;
  let folioName = "untitled.folio.json";
  let multi = new Set();
  let anchorId = null;
  let selectedSecId = null;
  let rewriteMode = "sentence";

  function activeSection() {
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    if (loc) return loc.sec;
    if (selectedSecId) {
      const found = doc.sections.find((s) => s.id === selectedSecId);
      if (found) return found;
    }
    return doc.sections[0] || null;
  }

  function ensureSectionVersions(sec) {
    if (!sec) return;
    if (!Array.isArray(sec.versions) || !sec.versions.length) {
      const vid = uid();
      sec.versions = [
        {
          id: vid,
          heading: sec.heading || "",
          paragraphs: cloneData(sec.paragraphs),
          createdAt: new Date().toISOString(),
        },
      ];
      sec.activeVersionId = vid;
    } else if (!sec.activeVersionId || !sec.versions.some((v) => v.id === sec.activeVersionId)) {
      sec.activeVersionId = sec.versions[0].id;
    }
  }

  function syncActiveSectionVersion(sec) {
    if (!sec || !Array.isArray(sec.versions) || !sec.activeVersionId) return;
    const v = sec.versions.find((x) => x.id === sec.activeVersionId);
    if (!v) return;
    v.heading = sec.heading || "";
    v.paragraphs = cloneData(sec.paragraphs);
  }

  function syncAllSectionVersions() {
    if (!doc || !Array.isArray(doc.sections)) return;
    doc.sections.forEach(syncActiveSectionVersion);
  }

  const flatIds = () => {
    const out = [];
    walk(doc, (s) => out.push(s.id));
    return out;
  };
  const idsBetween = (a, b) => {
    const all = flatIds();
    const i = all.indexOf(a);
    const j = all.indexOf(b);
    if (i < 0 || j < 0) return [];
    return all.slice(Math.min(i, j), Math.max(i, j) + 1);
  };

  const els = {
    editor: $("#editor"),
    title: $("#title"),
    saved: $("#saved"),
    wordcount: $("#wordcount"),
    stats: $("#stats"),
    rewriteEmpty: $("#rewrite-empty"),
    rewritePanel: $("#rewrite-panel"),
    rewriteSentenceWrap: $("#rewrite-sentence-wrap"),
    rewriteSectionWrap: $("#rewrite-section-wrap"),
    secVersionList: $("#sec-version-list"),
    newSecVersion: $("#new-sec-version"),
    secRwTitle: $("#sec-rw-title"),
    versionList: $("#version-list"),
    newVersion: $("#new-version"),
    outline: $("#outline-list"),
    notes: $("#notes-list"),
    refs: $("#refs-list"),
    workspace: $(".workspace"),
  };

  const snapshot = () => JSON.stringify(doc);
  const pushUndo = () => {
    if (skipPush) return;
    undo.push(snapshot());
    if (undo.length > 80) undo.shift();
    redo = [];
  };
  const restore = (raw) => {
    doc = JSON.parse(raw);
    selectedId = selectedId && findSentence(doc, selectedId) ? selectedId : null;
    renderAll();
    scheduleSave(true);
  };

  const markDirty = () => {
    els.saved.textContent = "Saving…";
    els.saved.classList.add("dirty");
  };
  const markSaved = () => {
    els.saved.textContent = "Saved";
    els.saved.classList.remove("dirty");
  };

  const scheduleSave = (immediate = false) => {
    syncAllSectionVersions();
    markDirty();
    clearTimeout(saveTimer);
    const run = async () => {
      syncAllSectionVersions();
      const previous = folioName;
      const nextName = slugName(doc.title);
      folioName = nextName;
      renderFolioName();
      const payload = { name: nextName, previous, json: doc, markdown: toMarkdown(doc) };
      try {
        localStorage.setItem("local-essay", JSON.stringify(doc));
      } catch (_) {}
      try {
        const res = await fetch("/api/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const info = await res.json().catch(() => ({}));
          if (info && info.name) folioName = info.name;
          markSaved();
          renderFolioName();
        } else markSaved();
      } catch (_) {
        markSaved();
      }
    };
    if (immediate) run();
    else saveTimer = setTimeout(run, 400);
  };

  const download = (name, text, mime) => {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  function renderEditor() {
    const focus = selectedId;
    els.editor.innerHTML = "";
    els.editor.classList.remove("focus-mode");
    doc.sections.forEach((sec) => {
      const wrap = document.createElement("section");
      wrap.className = "section";
      wrap.style.width = "100%";
      wrap.style.display = "block";
      wrap.dataset.sec = sec.id;

      const h = document.createElement("div");
      h.className = "heading";
      h.contentEditable = "true";
      h.dataset.placeholder = "Section heading";
      h.textContent = sec.heading || "";
      h.addEventListener("input", () => {
        // keep titles single-line
        const cleaned = (h.textContent || "").replace(/[\n\r]+/g, " ");
        if (cleaned !== h.textContent) h.textContent = cleaned;
        sec.heading = cleaned;
        const outlineInput = document.querySelector(`.outline-sec[data-sec="${sec.id}"] .sec-name`);
        if (outlineInput && document.activeElement !== outlineInput) outlineInput.value = cleaned;
        scheduleSave();
      });
      h.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        sec.heading = (h.textContent || "").replace(/[\n\r]+/g, " ").trim();
        h.textContent = sec.heading;
        scheduleSave();
        renderOutline();
        const first = sec.paragraphs[0] && sec.paragraphs[0].sentences[0];
        if (first) {
          selectedId = first.id;
          multi = new Set();
          renderAll();
          focusSentence(first.id);
        } else {
          h.blur();
        }
      });
      h.addEventListener("focus", () => {
        selectedSecId = sec.id;
        if (rewriteMode === "section") renderRewrite();
      });
      wrap.appendChild(h);

      const secNotes = (doc.notes || []).filter((n) => n.scope === "section" && n.sectionId === sec.id);
      const secRefs = (doc.references || []).filter((r) => r.scope === "section" && r.sectionId === sec.id);
      const secVerCount = Array.isArray(sec.versions) ? sec.versions.length : 0;
      if (secNotes.length || secRefs.length || secVerCount > 1) {
        const bar = document.createElement("div");
        bar.className = "sec-attachments";
        if (secVerCount > 1) {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = "attach-pill is-sec-ver";
          pill.textContent = secVerCount + " versions";
          pill.addEventListener("click", () => {
            selectedSecId = sec.id;
            setLeftCollapsed(false);
            setRewriteMode("section");
          });
          bar.appendChild(pill);
        }
        if (secNotes.length) {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = "attach-pill";
          pill.textContent = secNotes.length + (secNotes.length === 1 ? " note" : " notes");
          pill.addEventListener("click", () => {
            const first = sec.paragraphs[0] && sec.paragraphs[0].sentences[0];
            if (first) selectSentence(first.id, true);
            setRightCollapsed(false, "notes");
          });
          bar.appendChild(pill);
        }
        if (secRefs.length) {
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = "attach-pill is-ref";
          pill.textContent = secRefs.length + (secRefs.length === 1 ? " ref" : " refs");
          pill.addEventListener("click", () => {
            const first = sec.paragraphs[0] && sec.paragraphs[0].sentences[0];
            if (first) selectSentence(first.id, true);
            setRightCollapsed(false, "refs");
          });
          bar.appendChild(pill);
        }
        wrap.appendChild(bar);
      }

      sec.paragraphs.forEach((p) => {
        const pel = document.createElement("div");
        pel.className = "paragraph";
        pel.dataset.pid = p.id;
        pel.dataset.sec = sec.id;
        pel.dataset.style = p.style || "body";
        pel.style.width = "100%";
        pel.style.minWidth = "100%";
        pel.style.display = "block";

        const pg = document.createElement("div");
        pg.className = "p-grip";
        pg.title = "Drag paragraph";
        pg.textContent = "⋮⋮";
        pg.draggable = true;
        pg.addEventListener("dragstart", (e) => startDrag(e, { kind: "paragraph", secId: sec.id, pid: p.id }));
        pel.appendChild(pg);

        p.sentences.forEach((s, i) => {
          pel.appendChild(renderSentence(s, sec, p, i));
        });

        const pNotes = (doc.notes || []).filter((n) => n.scope === "paragraph" && n.paragraphId === p.id);
        const pRefs = (doc.references || []).filter((r) => r.scope === "paragraph" && r.paragraphId === p.id);
        if (pNotes.length || pRefs.length) {
          const bar = document.createElement("div");
          bar.className = "p-attachments";
          if (pNotes.length) {
            const pill = document.createElement("button");
            pill.type = "button";
            pill.className = "attach-pill";
            pill.textContent = pNotes.length + (pNotes.length === 1 ? " note" : " notes");
            pill.addEventListener("click", () => {
              if (p.sentences[0]) selectSentence(p.sentences[0].id, true);
              setRightCollapsed(false, "notes");
            });
            bar.appendChild(pill);
          }
          if (pRefs.length) {
            const pill = document.createElement("button");
            pill.type = "button";
            pill.className = "attach-pill is-ref";
            pill.textContent = pRefs.length + (pRefs.length === 1 ? " ref" : " refs");
            pill.addEventListener("click", () => {
              if (p.sentences[0]) selectSentence(p.sentences[0].id, true);
              setRightCollapsed(false, "refs");
            });
            bar.appendChild(pill);
          }
          pel.appendChild(bar);
        }

        pel.addEventListener("dragover", (e) => {
          e.preventDefault();
          pel.classList.add("drop-target");
        });
        pel.addEventListener("dragleave", () => pel.classList.remove("drop-target"));
        pel.addEventListener("drop", (e) => {
          pel.classList.remove("drop-target");
          onDrop(e, { kind: "paragraph-end", secId: sec.id, pid: p.id });
        });
        wrap.appendChild(pel);
      });
      els.editor.appendChild(wrap);
    });
  }

  function renderSentence(s, sec, p, index) {
    const row = document.createElement("div");
    const hl = s.highlight ? " hl-" + s.highlight : "";
    row.className = "sentence" + (s.id === selectedId ? " selected" : "") + (multi.has(s.id) ? " multi" : "") + hl;
    row.style.width = "100%";
    row.style.minWidth = "100%";
    row.style.display = "block";
    row.style.boxSizing = "border-box";
    row.dataset.sid = s.id;
    row.dataset.align = s.align || "left";
    row.dataset.pid = p.id;
    row.dataset.sec = sec.id;

    const grip = document.createElement("div");
    grip.className = "grip";
    grip.title = "Drag sentence";
    grip.textContent = "⋮";
    grip.draggable = true;
    grip.addEventListener("dragstart", (e) => startDrag(e, { kind: "sentence", sid: s.id }));

    const text = document.createElement("div");
    text.className = "text";
    text.contentEditable = "true";
    text.dataset.placeholder = "Start writing…";
    text.style.display = "block";
    text.style.width = "100%";
    text.style.boxSizing = "border-box";
    text.style.textAlign = s.align || "left";
    const vCur = activeVersion(s);
    if (vCur && vCur.html) text.innerHTML = vCur.html;
    else text.textContent = activeText(s);

    text.addEventListener("focus", () => selectSentence(s.id, false));
    text.addEventListener("mousedown", (e) => {
      if (e.shiftKey) {
        e.preventDefault();
        const from = anchorId || selectedId || s.id;
        multi = new Set(idsBetween(from, s.id));
        selectedId = s.id;
        renderAll();
        focusSentence(s.id);
        return;
      }
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (multi.has(s.id)) multi.delete(s.id);
        else multi.add(s.id);
        if (!multi.size) multi = new Set();
        selectedId = s.id;
        anchorId = s.id;
        renderAll();
        focusSentence(s.id);
        return;
      }
      // Any plain click cancels a multi-selection highlight
      const hadMulti = multi.size > 1;
      multi = new Set();
      anchorId = s.id;
      if (hadMulti) {
        selectedId = s.id;
        renderAll();
        focusSentence(s.id);
      }
    });
    text.addEventListener("click", () => selectSentence(s.id, false));
    text.addEventListener("input", () => {
      const cleaned = text.textContent.replace(/\n/g, "");
      const html = sanitizeInlineHtml(text);
      setActiveContent(s, cleaned, html);
      updateSlashFromText(s, text);
      updateBadges();
      updateStats();
      scheduleSave();
    });
    text.addEventListener("beforeinput", (e) => {
      if (e.inputType === "insertParagraph" || e.inputType === "insertLineBreak") {
        e.preventDefault();
      }
    });
    text.addEventListener("keydown", (e) => onSentenceKey(e, s, text));
    text.addEventListener("paste", (e) => {
      e.preventDefault();
      const t = (e.clipboardData.getData("text/plain") || "").replace(/\n+/g, " ");
      document.execCommand("insertText", false, t);
    });

    const badge = document.createElement("div");
    badge.className = "badge" + (s.versions.length > 1 ? "" : " hidden");
    badge.textContent = String(s.versions.length);

    row.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      row.classList.add("drop-target");
    });
    row.addEventListener("dragleave", () => row.classList.remove("drop-target"));
    row.addEventListener("drop", (e) => {
      e.stopPropagation();
      row.classList.remove("drop-target");
      onDrop(e, { kind: "before-sentence", sid: s.id });
    });

    const marker = document.createElement("div");
    marker.className = "marker";
    const st = p.style || "body";
    if (st === "ul") marker.textContent = "•";
    else if (st === "ol") marker.textContent = String((index || 0) + 1) + ".";
    else marker.classList.add("is-empty");
    row.append(grip, marker, text, badge);
    return row;
  }

  function caretAtEdge(el, dir) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return true;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer)) return true;
    const full = el.textContent || "";
    if (!full.length) return true;

    const elRange = document.createRange();
    elRange.selectNodeContents(el);
    const lineRects = [...elRange.getClientRects()].filter((r) => r.height > 0 && r.width > 0);
    if (lineRects.length <= 1) return true;

    const minTop = Math.min(...lineRects.map((r) => r.top));
    const maxBottom = Math.max(...lineRects.map((r) => r.bottom));
    if (maxBottom - minTop <= lineRects[0].height * 1.4) return true;

    const probe = range.cloneRange();
    probe.collapse(dir === "up");
    const rects = [...probe.getClientRects()].filter((r) => r.height > 0);
    if (!rects.length) {
      const off = saveCaretOffset(el);
      return dir === "up" ? off === 0 : off >= full.length;
    }
    const r = rects[0];
    if (dir === "up") return r.top <= minTop + 4;
    return r.bottom >= maxBottom - 4;
  }

  function moveSelection(dir, extend) {
    const all = flatIds();
    const i = all.indexOf(selectedId);
    if (i < 0) return false;
    const j = dir === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= all.length) return false;
    const target = all[j];
    const atStart = dir === "down";
    if (extend) {
      const from = anchorId || selectedId;
      selectedId = target;
      multi = new Set(idsBetween(from, target));
      renderAll();
      focusSentence(target, atStart);
      const el = $(`.sentence[data-sid="${target}"]`);
      if (el) el.scrollIntoView({ block: "nearest" });
      return true;
    }
    multi = new Set();
    anchorId = target;
    selectedId = target;
    renderAll();
    focusSentence(target, atStart);
    const el = $(`.sentence[data-sid="${target}"]`);
    if (el) el.scrollIntoView({ block: "nearest" });
    return true;
  }

  function deleteSelection() {
    const ids = multi.size ? [...multi] : selectedId ? [selectedId] : [];
    if (!ids.length) return;
    pushUndo();
    const all = flatIds();
    const firstIdx = Math.min(...ids.map((id) => all.indexOf(id)).filter((n) => n >= 0));
    ids.forEach((id) => takeSentence(id));
    doc.sections.forEach((sec) => {
      sec.paragraphs = sec.paragraphs.filter((pp) => pp.sentences.length);
      if (!sec.paragraphs.length) sec.paragraphs.push(emptyParagraph());
    });
    multi = new Set();
    const after = flatIds();
    selectedId = after[Math.min(firstIdx, after.length - 1)] || null;
    anchorId = selectedId;
    renderAll();
    if (selectedId) focusSentence(selectedId);
    scheduleSave();
  }


  const SLASH_CMDS = [
    { id: "body", label: "Paragraph", aliases: ["paragraph", "p", "body", "text"], hint: "/paragraph" },
    { id: "h1", label: "Heading 1", aliases: ["h1", "header1", "heading1", "h"], hint: "/h1" },
    { id: "h2", label: "Heading 2", aliases: ["h2", "header2", "heading2"], hint: "/h2" },
    { id: "h3", label: "Heading 3", aliases: ["h3", "header3", "heading3"], hint: "/h3" },
    { id: "h4", label: "Heading 4", aliases: ["h4", "header4", "heading4"], hint: "/h4" },
    { id: "ul", label: "Bulleted list", aliases: ["bullet", "bullets", "ul", "list"], hint: "/bullet" },
    { id: "ol", label: "Numbered list", aliases: ["number", "numbered", "num", "ol", "ordered"], hint: "/number" },
    { id: "section", label: "New section", aliases: ["section", "sec"], hint: "/section" },
  ];
  let slashState = { open: false, query: "", index: 0, sid: null };

  function slashMatches(query) {
    const q = String(query || "").toLowerCase();
    if (!q) return SLASH_CMDS.slice();
    const scored = [];
    SLASH_CMDS.forEach((cmd) => {
      let score = 0;
      for (const a of cmd.aliases) {
        if (a === q) score = Math.max(score, 100);
        else if (a.startsWith(q)) score = Math.max(score, 80 - (a.length - q.length));
        else if (a.includes(q)) score = Math.max(score, 40);
      }
      if (cmd.label.toLowerCase().includes(q)) score = Math.max(score, 30);
      if (score) scored.push({ cmd, score });
    });
    scored.sort((a, b) => b.score - a.score || a.cmd.label.localeCompare(b.cmd.label));
    return scored.map((x) => x.cmd);
  }

  function hideSlashMenu() {
    slashState.open = false;
    const el = document.getElementById("slash-menu");
    if (el) el.remove();
  }

  function applySlashCmd(style, s, textEl) {
    const loc = findSentence(doc, s.id);
    if (!loc) return;
    pushUndo();
    if (style === "section") {
      setActiveText(s, "");
      if (textEl) textEl.textContent = "";
      hideSlashMenu();
      const neu = emptySection("");
      doc.sections.splice(loc.si + 1, 0, neu);
      selectedId = null;
      multi = new Set();
      renderAll();
      scheduleSave();
      requestAnimationFrame(() => {
        const heading = document.querySelector(`.section[data-sec="${neu.id}"] .heading`);
        if (heading) {
          heading.focus();
          const range = document.createRange();
          range.selectNodeContents(heading);
          range.collapse(true);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          heading.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      });
      return;
    }
    loc.p.style = style;
    setActiveText(s, "");
    if (textEl) textEl.textContent = "";
    hideSlashMenu();
    renderAll();
    focusSentence(s.id);
    scheduleSave();
  }

  function placeSlashMenu(textEl) {
    const matches = slashMatches(slashState.query);
    const existing = document.getElementById("slash-menu");
    if (existing) existing.remove();
    if (!matches.length) {
      slashState.open = false;
      return;
    }
    slashState.index = Math.min(slashState.index, matches.length - 1);
    if (slashState.index < 0) slashState.index = 0;
    const menu = document.createElement("div");
    menu.id = "slash-menu";
    menu.className = "slash-menu";
    matches.forEach((cmd, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slash-item" + (i === slashState.index ? " active" : "");
      const expand = cmd.aliases.find((a) => a.startsWith(slashState.query) && a.length > slashState.query.length);
      btn.innerHTML =
        '<span class="slash-title"></span><span class="slash-sub"></span>';
      btn.querySelector(".slash-title").textContent = cmd.label;
      btn.querySelector(".slash-sub").textContent =
        cmd.hint + (expand ? "   ·  tab → /" + expand : "");
      btn.addEventListener("mousedown", (ev) => {
        ev.preventDefault();
        const target = findSentence(doc, slashState.sid);
        if (target) applySlashCmd(cmd.id, target.s, textEl);
      });
      menu.appendChild(btn);
    });
    const rect = textEl.getBoundingClientRect();
    menu.style.left = Math.round(rect.left) + "px";
    menu.style.top = Math.round(rect.bottom + 6) + "px";
    document.body.appendChild(menu);
    slashState.open = true;
  }

  function updateSlashFromText(s, textEl) {
    const raw = (textEl.textContent || "").replace(/\u00a0/g, " ");
    const m = raw.match(/^\/([^\s]*)$/);
    if (!m) {
      hideSlashMenu();
      return false;
    }
    slashState.query = m[1];
    slashState.sid = s.id;
    if (!slashState.open) slashState.index = 0;
    placeSlashMenu(textEl);
    return true;
  }

  function onSentenceKey(e, s, textEl) {
    if (slashState.open) {
      const matches = slashMatches(slashState.query);
      if (e.key === "Escape") {
        e.preventDefault();
        hideSlashMenu();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        slashState.index = Math.min(slashState.index + 1, Math.max(matches.length - 1, 0));
        placeSlashMenu(textEl);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        slashState.index = Math.max(slashState.index - 1, 0);
        placeSlashMenu(textEl);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        const cmd = matches[slashState.index];
        if (!cmd) return;
        const expand =
          cmd.aliases.find((a) => a.startsWith(slashState.query) && a.length > slashState.query.length) ||
          cmd.aliases[0];
        const next = "/" + expand;
        textEl.textContent = next;
        setActiveText(s, next);
        slashState.query = expand;
        const range = document.createRange();
        range.selectNodeContents(textEl);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        placeSlashMenu(textEl);
        scheduleSave();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const cmd = matches[slashState.index];
        if (cmd) applySlashCmd(cmd.id, s, textEl);
        return;
      }
    }
    const meta = e.metaKey || e.ctrlKey;
    if (meta && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b" || k === "i" || k === "u") {
        e.preventDefault();
        const cmd = k === "b" ? "bold" : k === "i" ? "italic" : "underline";
        applyInlineFormat(cmd);
        return;
      }
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const dir = e.key === "ArrowUp" ? "up" : "down";
      if (multi.size > 1 || caretAtEdge(textEl, dir)) {
        e.preventDefault();
        moveSelection(dir, Boolean(e.shiftKey));
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      pushUndo();
      const loc = findSentence(doc, s.id);
      if (!loc) return;
      const style = loc.p.style || "body";
      const empty = !(activeText(s) || "").trim();
      const { beforeText, beforeHtml, afterText, afterHtml } = splitInlineContentAtSelection(textEl);

      if (style === "body" || e.shiftKey || (empty && style !== "body")) {
        if (empty && style !== "body" && loc.p.sentences.length === 1) {
          loc.p.style = "body";
        }
        setActiveContent(s, beforeText, beforeHtml);
        const newS = emptySentence(afterText, afterHtml);
        const trailing = loc.p.sentences.splice(loc.xi + 1);
        const np = { id: uid(), style: "body", sentences: [newS, ...trailing] };
        loc.sec.paragraphs.splice(loc.pi + 1, 0, np);
        selectedId = newS.id;
        renderAll();
        focusSentence(newS.id, true);
        scheduleSave();
        return;
      }

      setActiveContent(s, beforeText, beforeHtml);
      const newS = emptySentence(afterText, afterHtml);
      loc.p.sentences.splice(loc.xi + 1, 0, newS);
      selectedId = newS.id;
      renderAll();
      focusSentence(newS.id, true);
      scheduleSave();
      return;
    }
    if ((e.key === "Backspace" || e.key === "Delete") && multi.size > 1) {
      e.preventDefault();
      deleteSelection();
      return;
    }
    if (e.key === "Backspace") {
      const caret = saveCaretOffset(textEl);
      if (caret !== 0) return;
      const loc = findSentence(doc, s.id);
      if (!loc) return;
      e.preventDefault();
      pushUndo();

      // Previous sentence in same paragraph → merge into it
      if (loc.xi > 0) {
        const prev = loc.p.sentences[loc.xi - 1];
        mergeSentenceContent(prev, s);
        loc.p.sentences.splice(loc.xi, 1);
        selectedId = prev.id;
        multi = new Set();
        renderAll();
        focusSentence(prev.id);
        scheduleSave();
        return;
      }

      // First sentence of a later paragraph → merge into previous paragraph (or remove if empty)
      if (loc.pi > 0) {
        const prevP = loc.sec.paragraphs[loc.pi - 1];
        const prev = prevP.sentences[prevP.sentences.length - 1];
        if ((activeText(s) || "").trim()) {
          mergeSentenceContent(prev, s);
        }
        (doc.notes || []).forEach((n) => {
          if (n.paragraphId === loc.p.id) n.paragraphId = prevP.id;
        });
        (doc.references || []).forEach((r) => {
          if (r.paragraphId === loc.p.id) r.paragraphId = prevP.id;
        });
        loc.sec.paragraphs.splice(loc.pi, 1);
        selectedId = prev.id;
        multi = new Set();
        renderAll();
        focusSentence(prev.id);
        scheduleSave();
        return;
      }

      // First paragraph of a later section → jump to previous section's last sentence
      if (loc.si > 0) {
        const prevSec = doc.sections[loc.si - 1];
        const prevP = prevSec.paragraphs[prevSec.paragraphs.length - 1];
        const prev = prevP.sentences[prevP.sentences.length - 1];
        if (!(activeText(s) || "").trim() && loc.p.sentences.length === 1) {
          // remove empty trailing paragraph block by removing section's first empty para only if section becomes empty handled below
          loc.sec.paragraphs.splice(loc.pi, 1);
          if (!loc.sec.paragraphs.length) {
            doc.sections.splice(loc.si, 1);
          }
        } else if ((activeText(s) || "").trim()) {
          mergeSentenceContent(prev, s);
          loc.p.sentences.splice(0, 1);
          if (!loc.p.sentences.length) {
            loc.sec.paragraphs.splice(loc.pi, 1);
            if (!loc.sec.paragraphs.length) doc.sections.splice(loc.si, 1);
          }
        }
        selectedId = prev.id;
        multi = new Set();
        renderAll();
        focusSentence(prev.id);
        scheduleSave();
        return;
      }

      // Top of document — nothing to merge into
    }
  }

  function splitInlineContentAtSelection(textEl) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !textEl.contains(sel.getRangeAt(0).startContainer)) {
      const raw = (textEl.textContent || "").replace(/\r?\n/g, "");
      return {
        beforeText: raw.replace(/[ \t]+$/, ""),
        beforeHtml: sanitizeInlineHtml(textEl),
        afterText: "",
        afterHtml: null,
      };
    }
    const range = sel.getRangeAt(0);
    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(textEl);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const beforeWrap = document.createElement("div");
    beforeWrap.appendChild(beforeRange.cloneContents());
    const beforeText = (beforeWrap.textContent || "").replace(/\r?\n/g, "").replace(/[ \t]+$/, "");
    let beforeHtml = sanitizeInlineHtml(beforeWrap);
    if (beforeHtml) beforeHtml = beforeHtml.replace(/[ \t]+$/, "");

    const afterRange = document.createRange();
    afterRange.selectNodeContents(textEl);
    afterRange.setStart(range.endContainer, range.endOffset);
    const afterWrap = document.createElement("div");
    afterWrap.appendChild(afterRange.cloneContents());
    const afterText = (afterWrap.textContent || "").replace(/\r?\n/g, "").replace(/^[ \t]+/, "");
    let afterHtml = sanitizeInlineHtml(afterWrap);
    if (afterHtml) afterHtml = afterHtml.replace(/^[ \t]+/, "");

    return { beforeText, beforeHtml, afterText, afterHtml };
  }

  function mergeSentenceContent(prev, s) {
    const prevTxt = activeText(prev);
    const curTxt = activeText(s);
    const joinedText = (prevTxt + (curTxt ? " " + curTxt : "")).replace(/\s+/g, " ").trim();
    const pv = activeVersion(prev);
    const sv = activeVersion(s);
    if ((pv && pv.html) || (sv && sv.html)) {
      const joinedHtml = (activeHtml(prev) + (curTxt ? " " + activeHtml(s) : "")).trim();
      setActiveContent(prev, joinedText, sanitizeInlineHtml(joinedHtml));
    } else {
      setActiveText(prev, joinedText);
    }
  }

  function getSelectionOffsets(el) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return { start: 0, end: 0 };
    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer)) return { start: 0, end: 0 };
    const preStart = range.cloneRange();
    preStart.selectNodeContents(el);
    preStart.setEnd(range.startContainer, range.startOffset);
    const start = preStart.toString().length;
    if (range.collapsed) return { start, end: start };
    const preEnd = range.cloneRange();
    preEnd.selectNodeContents(el);
    preEnd.setEnd(range.endContainer, range.endOffset);
    return { start, end: preEnd.toString().length };
  }

  function saveCaretOffset(el) {
    return getSelectionOffsets(el).start;
  }

  function focusSentence(id, atStart = false) {
    const el = $(`.sentence[data-sid="${id}"] .text`);
    if (el) {
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(atStart);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  function selectSentence(id, rerender = true) {
    if (selectedId === id && !rerender) {
      renderRewrite();
      renderNotes();
      renderRefs();
      updateScopeHints();
      if (typeof syncFormatBar === "function") syncFormatBar();
      return;
    }
    selectedId = id;
    if (!multi.size) anchorId = id;
    $$(".sentence").forEach((n) => n.classList.toggle("selected", n.dataset.sid === id));
    els.editor.classList.remove("focus-mode");
    renderRewrite();
    renderNotes();
    renderRefs();
    updateScopeHints();
  }

  function startDrag(e, payload) {
    dragPayload = payload;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", JSON.stringify(payload));
  }

  function takeSentence(sid) {
    const loc = findSentence(doc, sid);
    if (!loc) return null;
    loc.p.sentences.splice(loc.xi, 1);
    if (!loc.p.sentences.length) {
      loc.sec.paragraphs.splice(loc.pi, 1);
      if (!loc.sec.paragraphs.length) loc.sec.paragraphs.push(emptyParagraph());
    }
    return loc.s;
  }

  function takeParagraph(secId, pid) {
    const sec = doc.sections.find((x) => x.id === secId);
    if (!sec) return null;
    const i = sec.paragraphs.findIndex((p) => p.id === pid);
    if (i < 0) return null;
    const [p] = sec.paragraphs.splice(i, 1);
    if (!sec.paragraphs.length) sec.paragraphs.push(emptyParagraph());
    return p;
  }

  function onDrop(e, target) {
    e.preventDefault();
    let payload = dragPayload;
    try {
      payload = JSON.parse(e.dataTransfer.getData("text/plain") || "null") || payload;
    } catch (_) {}
    dragPayload = null;
    if (!payload) return;
    pushUndo();

    if (payload.kind === "sentence") {
      const moved = takeSentence(payload.sid);
      if (!moved) return;
      if (target.kind === "before-sentence") {
        const loc = findSentence(doc, target.sid);
        if (loc) loc.p.sentences.splice(loc.xi, 0, moved);
        else doc.sections[0].paragraphs[0].sentences.push(moved);
      } else if (target.kind === "paragraph-end") {
        const sec = doc.sections.find((x) => x.id === target.secId);
        const p = sec && sec.paragraphs.find((x) => x.id === target.pid);
        if (p) p.sentences.push(moved);
      }
      selectedId = moved.id;
    }

    if (payload.kind === "paragraph") {
      const moved = takeParagraph(payload.secId, payload.pid);
      if (!moved) return;
      if (target.kind === "before-sentence") {
        const loc = findSentence(doc, target.sid);
        if (loc) loc.sec.paragraphs.splice(loc.pi, 0, moved);
      } else if (target.kind === "paragraph-end") {
        const sec = doc.sections.find((x) => x.id === target.secId);
        if (sec) {
          const i = sec.paragraphs.findIndex((p) => p.id === target.pid);
          sec.paragraphs.splice(i + 1, 0, moved);
        }
      } else if (target.kind === "section") {
        const sec = doc.sections.find((x) => x.id === target.secId);
        if (sec) sec.paragraphs.unshift(moved);
      }
    }

    if (payload.kind === "section" && target.kind === "section") {
      const from = doc.sections.findIndex((s) => s.id === payload.secId);
      const to = doc.sections.findIndex((s) => s.id === target.secId);
      if (from >= 0 && to >= 0 && from !== to) {
        const [sec] = doc.sections.splice(from, 1);
        doc.sections.splice(to, 0, sec);
      }
    }

    renderAll();
    scheduleSave();
  }

  function setRewriteMode(mode) {
    rewriteMode = mode === "section" ? "section" : "sentence";
    $("#rw-mode-sentence").classList.toggle("active", rewriteMode === "sentence");
    $("#rw-mode-section").classList.toggle("active", rewriteMode === "section");
    if (els.rewriteSentenceWrap) els.rewriteSentenceWrap.classList.toggle("hidden", rewriteMode !== "sentence");
    if (els.rewriteSectionWrap) els.rewriteSectionWrap.classList.toggle("hidden", rewriteMode !== "section");
    const hint = $("#rewrite-hint");
    if (hint) {
      hint.textContent =
        rewriteMode === "section"
          ? "Version an entire section in one block. Save a whole alternative draft or duplicate the current section, then swap anytime."
          : "Click a sentence to iterate on it. Add versions by typing them yourself, then swap the one that fits. Nothing here is generated.";
    }
    renderRewrite();
  }

  function switchSectionVersion(sec, vid) {
    if (!sec) return;
    ensureSectionVersions(sec);
    syncActiveSectionVersion(sec);
    const target = sec.versions.find((v) => v.id === vid);
    if (!target || sec.activeVersionId === vid) return;
    pushUndo();
    sec.activeVersionId = vid;
    sec.heading = target.heading || "";
    sec.paragraphs = cloneData(
      target.paragraphs && target.paragraphs.length ? target.paragraphs : [emptyParagraph()]
    );
    selectedId =
      (sec.paragraphs[0] && sec.paragraphs[0].sentences[0] && sec.paragraphs[0].sentences[0].id) || null;
    selectedSecId = sec.id;
    multi = new Set();
    renderAll();
    scheduleSave();
  }

  function renderSectionRewrite() {
    if (!els.secVersionList) return;
    const sec = activeSection();
    if (!sec) {
      if (els.secRwTitle) els.secRwTitle.textContent = "No section";
      els.secVersionList.innerHTML = `<div class="empty-panel">Add a section first.</div>`;
      return;
    }
    selectedSecId = sec.id;
    if (els.secRwTitle) {
      els.secRwTitle.textContent = "Section · " + (sec.heading || "Untitled");
    }
    syncActiveSectionVersion(sec);
    const versions = Array.isArray(sec.versions) && sec.versions.length
      ? sec.versions
      : [{ id: "live", heading: sec.heading || "", paragraphs: sec.paragraphs }];
    const activeId = Array.isArray(sec.versions) && sec.versions.length ? sec.activeVersionId : "live";

    els.secVersionList.innerHTML = "";
    versions.forEach((v, idx) => {
      const row = document.createElement("div");
      row.className = "version" + (v.id === activeId ? " active" : "");
      const body = document.createElement("div");
      body.className = "v-body";
      const paras = Array.isArray(v.paragraphs) ? v.paragraphs : [];
      const text = paras
        .map((p) => (p.sentences || []).map(activeText).join(" ").trim())
        .filter(Boolean)
        .join("\n\n");
      const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
      const meta = document.createElement("span");
      meta.className = "v-meta";
      meta.textContent = `v${idx + 1} · ${paras.length} ${paras.length === 1 ? "para" : "paras"} · ${words}w`;
      const prev = document.createElement("p");
      prev.className = "v-preview";
      prev.textContent = text || "(empty section)";
      body.append(meta, prev);

      const mark = document.createElement("div");
      mark.className = "mark";
      row.append(mark, body);

      if (Array.isArray(sec.versions) && sec.versions.length > 1) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "btn ghost danger";
        del.textContent = "×";
        del.title = "Delete section version";
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          if (sec.versions.length <= 1) return;
          pushUndo();
          sec.versions = sec.versions.filter((x) => x.id !== v.id);
          if (sec.activeVersionId === v.id) {
            const next = sec.versions[0];
            sec.activeVersionId = next.id;
            sec.heading = next.heading || "";
            sec.paragraphs = cloneData(
              next.paragraphs && next.paragraphs.length ? next.paragraphs : [emptyParagraph()]
            );
            selectedId =
              (sec.paragraphs[0] && sec.paragraphs[0].sentences[0] && sec.paragraphs[0].sentences[0].id) || null;
          }
          renderAll();
          scheduleSave();
        });
        row.appendChild(del);
      }

      row.addEventListener("click", () => {
        if (!Array.isArray(sec.versions) || !sec.versions.length) return;
        switchSectionVersion(sec, v.id);
      });
      els.secVersionList.appendChild(row);
    });
  }

  function renderRewrite() {
    if (rewriteMode === "section") {
      renderSectionRewrite();
      return;
    }
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    if (!loc) {
      els.rewriteEmpty.classList.remove("hidden");
      els.rewritePanel.classList.add("hidden");
      return;
    }
    selectedSecId = loc.sec.id;
    els.rewriteEmpty.classList.add("hidden");
    els.rewritePanel.classList.remove("hidden");
    els.versionList.innerHTML = "";
    loc.s.versions.forEach((v) => {
      const row = document.createElement("div");
      row.className = "version" + (v.id === loc.s.activeVersionId ? " active" : "");
      row.innerHTML = `<div class="mark"></div><p></p>`;
      row.querySelector("p").textContent = v.text || " ";
      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn ghost danger";
      del.textContent = "×";
      del.title = "Delete version";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        if (loc.s.versions.length === 1) return;
        pushUndo();
        loc.s.versions = loc.s.versions.filter((x) => x.id !== v.id);
        if (loc.s.activeVersionId === v.id) loc.s.activeVersionId = loc.s.versions[0].id;
        renderAll();
        scheduleSave();
      });
      row.appendChild(del);
      row.addEventListener("click", () => {
        pushUndo();
        loc.s.activeVersionId = v.id;
        renderAll();
        scheduleSave();
      });
      els.versionList.appendChild(row);
    });
  }

  function renderOutline() {
    els.outline.innerHTML = "";
    doc.sections.forEach((sec) => {
      const box = document.createElement("div");
      box.className = "outline-sec";
      box.draggable = true;
      box.addEventListener("dragstart", (e) => startDrag(e, { kind: "section", secId: sec.id }));
      box.addEventListener("dragover", (e) => {
        e.preventDefault();
        box.classList.add("drop-target");
      });
      box.addEventListener("dragleave", () => box.classList.remove("drop-target"));
      box.addEventListener("drop", (e) => {
        box.classList.remove("drop-target");
        onDrop(e, { kind: "section", secId: sec.id });
      });
      const oh = document.createElement("div");
      oh.className = "oh";
      oh.innerHTML = `<span class="g">⋮⋮</span>`;
      box.dataset.sec = sec.id;
      const label = document.createElement("input");
      label.type = "text";
      label.className = "sec-name";
      label.value = sec.heading || "";
      label.placeholder = "Untitled section";
      label.title = "Section name";
      label.draggable = false;
      label.addEventListener("mousedown", (ev) => ev.stopPropagation());
      label.addEventListener("click", (ev) => ev.stopPropagation());
      label.addEventListener("keydown", (ev) => {
        ev.stopPropagation();
        if (ev.key === "Enter") {
          ev.preventDefault();
          label.blur();
          const first = sec.paragraphs[0] && sec.paragraphs[0].sentences[0];
          if (first) focusSentence(first.id);
        }
      });
      label.addEventListener("change", () => {
        sec.heading = label.value.trim();
        // sync editor heading field
        const h = document.querySelector(`.section[data-sec="${sec.id}"] .heading`);
        if (h) h.textContent = sec.heading;
        scheduleSave();
        renderOutline();
      });
      label.addEventListener("input", () => {
        sec.heading = label.value;
        const h = document.querySelector(`.section[data-sec="${sec.id}"] .heading`);
        if (h) h.textContent = sec.heading;
      });
      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn ghost danger sec-del";
      del.textContent = "Delete";
      del.title = "Delete this section";
      del.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (doc.sections.length <= 1) {
          // keep one section — clear it instead of removing the last shell
          pushUndo();
          sec.heading = "";
          sec.paragraphs = [emptyParagraph()];
          selectedId = sec.paragraphs[0].sentences[0].id;
          multi = new Set();
          renderAll();
          focusSentence(selectedId);
          scheduleSave();
          return;
        }
        const ok = confirm("Delete section “" + (sec.heading || "Untitled section") + "”?");
        if (!ok) return;
        pushUndo();
        const idx = doc.sections.findIndex((x) => x.id === sec.id);
        doc.sections.splice(idx, 1);
        const fallback = doc.sections[Math.max(0, idx - 1)] || doc.sections[0];
        const first = fallback.paragraphs[0].sentences[0];
        selectedId = first.id;
        multi = new Set();
        renderAll();
        focusSentence(selectedId);
        scheduleSave();
      });
      oh.appendChild(label);
      oh.appendChild(del);
      box.appendChild(oh);
      let shown = 0;
      for (const p of sec.paragraphs) {
        const line = p.sentences.map(activeText).join(" ").trim();
        if (!line) continue;
        if (!outlineShowAll && shown >= 1) break;
        shown++;
        const item = document.createElement("div");
        item.className = "outline-p";
        item.textContent = line.split(/\s+/).slice(0, 10).join(" ") + (line.split(/\s+/).length > 10 ? "…" : "");
        item.addEventListener("click", () => {
          if (p.sentences[0]) {
            selectSentence(p.sentences[0].id, true);
            focusSentence(p.sentences[0].id);
            const el = $(`.sentence[data-sid="${p.sentences[0].id}"]`);
            if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
          }
        });
        box.appendChild(item);
      }
      els.outline.appendChild(box);
    });
  }

  function scopeLabel(n) {
    if (n.scope === "paragraph" && n.paragraphId) {
      let found = null;
      doc.sections.forEach((sec) => {
        sec.paragraphs.forEach((p) => {
          if (p.id === n.paragraphId) {
            const preview = p.sentences.map(activeText).join(" ").trim().split(/\s+/).slice(0, 6).join(" ");
            found = "Paragraph · " + (preview || "empty") + (preview && preview.length ? "…" : "");
          }
        });
      });
      return found || "Paragraph (missing)";
    }
    if (n.scope === "section" && n.sectionId) {
      const sec = doc.sections.find((s) => s.id === n.sectionId);
      return "Section · " + ((sec && sec.heading) || "Untitled");
    }
    return "Whole essay";
  }

  function flashScopeTarget(n) {
    requestAnimationFrame(() => {
      const sel =
        n.scope === "paragraph" && n.paragraphId
          ? `.paragraph[data-pid="${n.paragraphId}"]`
          : n.sectionId
          ? `.section[data-sec="${n.sectionId}"]`
          : null;
      const target = sel ? $(sel) : null;
      if (!target) return;
      target.scrollIntoView({ block: "center", behavior: "smooth" });
      target.classList.add("flash-target");
      setTimeout(() => target.classList.remove("flash-target"), 1200);
    });
  }

  function renderScopedList(el, items, key) {
    el.innerHTML = "";
    if (!items.length) {
      el.innerHTML = `<div class="empty-panel">Nothing here yet.</div>`;
      return;
    }
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    items.forEach((n) => {
      const card = document.createElement("div");
      const isCurrent =
        loc &&
        ((n.scope === "paragraph" && n.paragraphId === loc.p.id) ||
          (n.scope === "section" && n.sectionId === loc.sec.id));
      card.className = "card" + (isCurrent ? " is-current" : "");
      const meta = document.createElement("span");
      meta.className = "note-meta";
      meta.textContent = scopeLabel(n);
      const body = document.createElement("span");
      body.className = "note-body";
      body.textContent = n.text;
      const del = document.createElement("button");
      del.className = "del";
      del.type = "button";
      del.textContent = "×";
      del.addEventListener("click", () => {
        pushUndo();
        doc[key] = doc[key].filter((x) => x.id !== n.id);
        renderAll();
        scheduleSave();
      });
      card.append(meta, body, del);
      if (n.sectionId || n.paragraphId) {
        card.style.cursor = "pointer";
        card.title = "Jump to attached " + (n.scope === "paragraph" ? "paragraph" : "section");
        card.addEventListener("click", (ev) => {
          if (ev.target === del) return;
          let targetId = null;
          if (n.scope === "paragraph" && n.paragraphId) {
            doc.sections.forEach((sec) =>
              sec.paragraphs.forEach((p) => {
                if (p.id === n.paragraphId && p.sentences[0]) targetId = p.sentences[0].id;
              })
            );
          } else if (n.sectionId) {
            const sec = doc.sections.find((s) => s.id === n.sectionId);
            if (sec && sec.paragraphs[0] && sec.paragraphs[0].sentences[0]) {
              targetId = sec.paragraphs[0].sentences[0].id;
            }
          }
          if (targetId) {
            selectedId = targetId;
            multi = new Set();
            renderAll();
            focusSentence(targetId);
            flashScopeTarget(n);
          }
        });
      }
      el.appendChild(card);
    });
  }

  function renderNotes() {
    renderScopedList(els.notes, doc.notes, "notes");
  }

  function renderRefs() {
    renderScopedList(els.refs, doc.references, "references");
  }

  function updateStats() {
    const hint = $("#sel-hint");
    if (hint) {
      hint.textContent = multi.size > 1 ? multi.size + " blocks selected" : "";
    }
    const c = counts(doc);
    els.wordcount.textContent = c.words + (c.words === 1 ? " word" : " words");
    els.stats.innerHTML = `
      <dt>Words</dt><dd>${c.words}</dd>
      <dt>Sentences</dt><dd>${c.sentences}</dd>
      <dt>Paragraphs</dt><dd>${c.paragraphs}</dd>
      <dt>Sections</dt><dd>${c.sections}</dd>
      <dt>Characters</dt><dd>${c.chars}</dd>`;
  }

  function updateBadges() {
    walk(doc, (s) => {
      const b = $(`.sentence[data-sid="${s.id}"] .badge`);
      if (!b) return;
      b.textContent = String(s.versions.length);
      b.classList.toggle("hidden", s.versions.length < 2);
    });
  }

  function renderAll() {
    els.title.textContent = doc.title || "Untitled";
    document.title = (doc.title || "Untitled") + " — Essay";
    renderEditor();
    renderRewrite();
    renderOutline();
    renderNotes();
    renderRefs();
    updateStats();
    updateScopeHints();
    if (typeof syncFormatBar === "function") syncFormatBar();
  }

  function addVersionFromInput() {
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    const text = els.newVersion.value.trim();
    if (!loc || !text) return;
    pushUndo();
    const v = { id: uid(), text };
    loc.s.versions.push(v);
    loc.s.activeVersionId = v.id;
    els.newVersion.value = "";
    renderAll();
    scheduleSave();
    requestAnimationFrame(() => {
      if (els.newVersion) els.newVersion.focus();
    });
  }
  $("#btn-add-version").addEventListener("click", addVersionFromInput);
  els.newVersion.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      addVersionFromInput();
    }
  });

  $("#rw-mode-sentence").addEventListener("click", () => setRewriteMode("sentence"));
  $("#rw-mode-section").addEventListener("click", () => setRewriteMode("section"));

  function duplicateSectionVersion() {
    const sec = activeSection();
    if (!sec) return;
    pushUndo();
    ensureSectionVersions(sec);
    syncActiveSectionVersion(sec);
    const vid = uid();
    sec.versions.push({
      id: vid,
      heading: sec.heading || "",
      paragraphs: cloneData(sec.paragraphs),
      createdAt: new Date().toISOString(),
    });
    sec.activeVersionId = vid;
    renderAll();
    scheduleSave();
  }

  function addSectionVersionFromInput() {
    const sec = activeSection();
    const raw = (els.newSecVersion && els.newSecVersion.value ? els.newSecVersion.value : "")
      .replace(/\r/g, "")
      .trim();
    if (!sec || !raw) return;
    pushUndo();
    ensureSectionVersions(sec);
    syncActiveSectionVersion(sec);
    const blocks = raw.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    const newParas = blocks.map((block) => {
      const lines = block.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      return {
        id: uid(),
        style: "body",
        sentences: lines.length ? lines.map((l) => emptySentence(l)) : [emptySentence("")],
      };
    });
    if (!newParas.length) newParas.push(emptyParagraph());
    const vid = uid();
    sec.versions.push({
      id: vid,
      heading: sec.heading || "",
      paragraphs: cloneData(newParas),
      createdAt: new Date().toISOString(),
    });
    sec.activeVersionId = vid;
    sec.paragraphs = newParas;
    selectedId = (newParas[0] && newParas[0].sentences[0] && newParas[0].sentences[0].id) || null;
    selectedSecId = sec.id;
    multi = new Set();
    els.newSecVersion.value = "";
    renderAll();
    scheduleSave();
    requestAnimationFrame(() => {
      if (els.newSecVersion) els.newSecVersion.focus();
    });
  }

  $("#btn-dup-sec-version").addEventListener("click", duplicateSectionVersion);
  $("#btn-add-sec-version").addEventListener("click", addSectionVersionFromInput);

  $("#btn-add-section").addEventListener("click", () => {
    pushUndo();
    const neu = emptySection("");
    doc.sections.push(neu);
    selectedId = null;
    multi = new Set();
    renderAll();
    scheduleSave();
    requestAnimationFrame(() => {
      const heading = document.querySelector(`.section[data-sec="${neu.id}"] .heading`);
      if (heading) {
        heading.focus();
        const range = document.createRange();
        range.selectNodeContents(heading);
        range.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        heading.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
  });

  function updateScopeHints() {
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    [
      { selId: "#note-scope", hintId: "#note-scope-hint" },
      { selId: "#ref-scope", hintId: "#ref-scope-hint" },
    ].forEach(({ selId, hintId }) => {
      const sel = $(selId);
      const hint = $(hintId);
      if (!sel || !hint) return;
      const scope = sel.value || "essay";
      hint.classList.remove("warn");
      if (scope === "essay") {
        hint.textContent = "Target: Whole essay";
      } else if (!loc) {
        hint.textContent = "Click a sentence in the draft first";
        hint.classList.add("warn");
      } else if (scope === "section") {
        hint.textContent = "Target: Section · " + (loc.sec.heading || "Untitled");
      } else {
        const preview = loc.p.sentences.map(activeText).join(" ").trim().split(/\s+/).slice(0, 5).join(" ");
        hint.textContent = "Target: Paragraph · " + (preview || "empty") + (preview ? "…" : "");
      }
    });
  }

  function addScopedItem(inputSel, scopeSel, key, label) {
    const input = $(inputSel);
    const text = input.value.trim();
    if (!text) return;
    const scope = ($(scopeSel) && $(scopeSel).value) || "essay";
    const item = { id: uid(), text, createdAt: new Date().toISOString(), scope };
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    if (scope === "section") {
      if (!loc) {
        alert(`Click a sentence in the section you want this ${label} attached to.`);
        return;
      }
      item.sectionId = loc.sec.id;
    } else if (scope === "paragraph") {
      if (!loc) {
        alert(`Click a sentence in the paragraph you want this ${label} attached to.`);
        return;
      }
      item.sectionId = loc.sec.id;
      item.paragraphId = loc.p.id;
    }
    pushUndo();
    doc[key].push(item);
    input.value = "";
    renderAll();
    scheduleSave();
  }

  $("#note-scope").addEventListener("change", updateScopeHints);
  $("#ref-scope").addEventListener("change", updateScopeHints);
  $("#btn-add-note").addEventListener("click", () => addScopedItem("#new-note", "#note-scope", "notes", "note"));
  $("#btn-add-ref").addEventListener("click", () => addScopedItem("#new-ref", "#ref-scope", "references", "reference"));

  els.title.addEventListener("input", () => {
    doc.title = els.title.textContent.trim() || "Untitled";
    document.title = doc.title + " — Essay";
    folioName = slugName(doc.title);
    renderFolioName();
    scheduleSave();
  });

  $("#btn-undo").addEventListener("click", () => {
    if (!undo.length) return;
    redo.push(snapshot());
    restore(undo.pop());
  });
  $("#btn-redo").addEventListener("click", () => {
    if (!redo.length) return;
    undo.push(snapshot());
    restore(redo.pop());
  });

  const baseName = () => (doc.title || "essay").replace(/[\\/:*?"<>|]+/g, "-");
  $("#btn-export-md").addEventListener("click", () =>
    download(baseName() + ".md", toMarkdown(doc), "text/markdown")
  );
  $("#btn-export-txt").addEventListener("click", () =>
    download(baseName() + ".txt", toPlain(doc), "text/plain")
  );
  $("#btn-export-html").addEventListener("click", () =>
    download(baseName() + ".html", toHtmlArticle(doc), "text/html")
  );
  $("#btn-export-rtf").addEventListener("click", () =>
    download(baseName() + ".rtf", toRtf(doc), "application/rtf")
  );
  $("#btn-save-folio").addEventListener("click", () =>
    download(folioName, JSON.stringify(doc, null, 2), "application/json")
  );

  function renderFolioName() {
    const el = $("#folio-name");
    if (el) el.textContent = folioName;
  }

  function toggleMenu(id, show) {
    $$(".menu-pop").forEach((m) => {
      if (m.id !== id) m.classList.add("hidden");
    });
    const el = $("#" + id);
    if (!el) return;
    el.classList.toggle("hidden", show === false ? true : show === true ? false : el.classList.contains("hidden") === false ? true : false);
    if (show !== false && id === "open-menu") refreshFolioList();
  }

  $("#btn-publish").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMenu("publish-menu");
  });
  $("#btn-open").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMenu("open-menu");
  });
  document.addEventListener("click", () => $$(".menu-pop").forEach((m) => m.classList.add("hidden")));
  $$(".menu-pop").forEach((m) => m.addEventListener("click", (e) => e.stopPropagation()));

  async function refreshFolioList() {
    const box = $("#folio-list");
    if (!box) return;
    box.innerHTML = "";
    try {
      const res = await fetch("/api/list");
      const data = await res.json();
      const names = (data && data.folios) || [];
      if (!names.length) {
        box.innerHTML = '<div class="menu-label">No other folios yet.</div>';
        return;
      }
      names.forEach((n) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "menu-item" + (n === folioName ? " active" : "");
        b.textContent = n;
        b.addEventListener("click", () => openFolio(n));
        box.appendChild(b);
      });
    } catch (_) {
      box.innerHTML = '<div class="menu-label">Could not list folios.</div>';
    }
  }

  async function openFolio(name) {
    const res = await fetch("/api/load?name=" + encodeURIComponent(name));
    const data = await res.json();
    if (!data || !data.json || !data.json.sections) return;
    pushUndo();
    doc = data.json;
    folioName = data.name || name;
    selectedId = null;
    undo = [];
    redo = [];
    renderAll();
    renderFolioName();
    markSaved();
    $$(".menu-pop").forEach((m) => m.classList.add("hidden"));
  }

  function loadDoc(next, name) {
    pushUndo();
    doc = next;
    folioName = name || slugName(next.title);
    selectedId = null;
    undo = [];
    redo = [];
    renderAll();
    renderFolioName();
    scheduleSave(true);
  }

  $("#btn-new").addEventListener("click", () => {
    loadDoc(emptyDoc(), "untitled.folio.json");
  });

  $("#btn-open-file").addEventListener("click", () => $("#file-open").click());
  $("#file-open").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".json")) {
      let parsed;
      try { parsed = JSON.parse(text); } catch (err) {
        alert("Could not read that JSON.");
        return;
      }
      if (!parsed.sections) {
        alert("That JSON is not a folio.");
        return;
      }
      loadDoc(parsed, file.name.replace(/\.json$/i, "").replace(/\.folio$/i, "") + ".folio.json");
    } else {
      loadDoc(textToDoc(file.name, text), slugName(file.name.replace(/\.(md|txt)$/i, "")));
    }
  });

  let outlineShowAll = localStorage.getItem("essay.outlineParas") === "1";
  const btnOutlineParas = $("#btn-outline-paras");
  function syncOutlineParasBtn() {
    if (!btnOutlineParas) return;
    btnOutlineParas.classList.toggle("active", outlineShowAll);
    btnOutlineParas.textContent = outlineShowAll ? "All ¶" : "1st line";
  }
  if (btnOutlineParas) {
    syncOutlineParasBtn();
    btnOutlineParas.addEventListener("click", () => {
      outlineShowAll = !outlineShowAll;
      localStorage.setItem("essay.outlineParas", outlineShowAll ? "1" : "0");
      syncOutlineParasBtn();
      renderOutline();
    });
  }

  let lastRightTab = "outline";
  const COLLAPSE_THRESHOLD = 120;

  function setLeftCollapsed(collapsed) {
    els.workspace.classList.toggle("left-collapsed", collapsed);
    $("#toggle-left").classList.toggle("active", !collapsed);
  }

  function setRightCollapsed(collapsed, tab = lastRightTab) {
    els.workspace.classList.toggle("right-collapsed", collapsed);
    if (collapsed) {
      $$(".right-rail .rail-btn").forEach((b) => b.classList.remove("active"));
    } else {
      lastRightTab = tab;
      $$(".right-rail .rail-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
      $$(".right-sidebar .tab-panel").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== tab));
    }
  }

  $("#toggle-left").addEventListener("click", () => {
    setLeftCollapsed(!els.workspace.classList.contains("left-collapsed"));
  });

  $$(".right-rail .rail-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      const collapsed = els.workspace.classList.contains("right-collapsed");
      const current = $(".right-rail .rail-btn.active");
      if (current && current.dataset.tab === tab && !collapsed) {
        setRightCollapsed(true, tab);
        return;
      }
      setRightCollapsed(false, tab);
    });
  });

  function setupResizer(resizerEl, side) {
    if (!resizerEl) return;
    resizerEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      resizerEl.classList.add("dragging");
      document.body.classList.add("resizing-col");
      if (resizerEl.setPointerCapture) {
        try { resizerEl.setPointerCapture(e.pointerId); } catch (_) {}
      }

      const onMove = (ev) => {
        const rect = els.workspace.getBoundingClientRect();
        const maxW = Math.min(560, Math.max(240, rect.width - 360));
        if (side === "left") {
          const rawW = ev.clientX - rect.left - 48;
          if (rawW < COLLAPSE_THRESHOLD) {
            setLeftCollapsed(true);
          } else {
            const w = Math.min(maxW, Math.round(rawW));
            els.workspace.style.setProperty("--left-open-w", w + "px");
            setLeftCollapsed(false);
          }
        } else {
          const rawW = rect.right - ev.clientX - 48;
          if (rawW < COLLAPSE_THRESHOLD) {
            setRightCollapsed(true);
          } else {
            const w = Math.min(maxW, Math.round(rawW));
            els.workspace.style.setProperty("--right-open-w", w + "px");
            setRightCollapsed(false);
          }
        }
      };

      const onUp = () => {
        resizerEl.classList.remove("dragging");
        document.body.classList.remove("resizing-col");
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });

    resizerEl.addEventListener("dblclick", () => {
      if (side === "left") {
        els.workspace.style.setProperty("--left-open-w", "300px");
        setLeftCollapsed(false);
      } else {
        els.workspace.style.setProperty("--right-open-w", "300px");
        setRightCollapsed(false);
      }
    });
  }

  setupResizer($("#resizer-left"), "left");
  setupResizer($("#resizer-right"), "right");

  document.addEventListener("keydown", (e) => {
    const meta = e.metaKey || e.ctrlKey;
    if (meta && e.key.toLowerCase() === "s") {
      e.preventDefault();
      scheduleSave(true);
    }
    if (meta && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      $("#btn-undo").click();
    }
    if (meta && (e.key.toLowerCase() === "z" && e.shiftKey || e.key.toLowerCase() === "y")) {
      e.preventDefault();
      $("#btn-redo").click();
    }
    if (meta && e.key.toLowerCase() === "a" && selectedId) {
      const inEditor = document.activeElement && document.activeElement.closest(".editor");
      if (inEditor) {
        e.preventDefault();
        const loc = findSentence(doc, selectedId);
        if (loc) {
          const ids = loc.p.sentences.map((x) => x.id);
          const already = ids.every((id) => multi.has(id)) && multi.size === ids.length;
          multi = new Set(already ? flatIds() : ids);
          renderAll();
        }
      }
    }
    if ((e.key === "Backspace" || e.key === "Delete") && multi.size > 1) {
      const inEditor = document.activeElement && document.activeElement.closest(".editor");
      if (inEditor) {
        e.preventDefault();
        deleteSelection();
        return;
      }
    }
    if (e.key === "Escape") {
      selectedId = null;
      multi = new Set();
      renderAll();
    }
  });

  document.addEventListener("dragend", () => {
    $$(".drop-target").forEach((n) => n.classList.remove("drop-target"));
    dragPayload = null;
  });

  async function boot() {
    let loaded = null;
    try {
      const res = await fetch("/api/load");
      if (res.ok) {
        const data = await res.json();
        if (data && data.json) {
          loaded = data.json;
          if (data.name) folioName = data.name;
        }
      }
    } catch (_) {}
    if (!loaded) {
      try {
        const raw = localStorage.getItem("local-essay");
        if (raw) loaded = JSON.parse(raw);
      } catch (_) {}
    }
    if (loaded && loaded.sections) {
      doc = loaded;
      doc.sections.forEach((sec) => sec.paragraphs.forEach((p) => { if (!p.style) p.style = "body"; }));
      folioName = slugName(doc.title);
    }
    renderAll();
    renderFolioName();
    markSaved();
  }

  function currentParagraph() {
    if (!selectedId) return null;
    const loc = findSentence(doc, selectedId);
    return loc ? loc.p : null;
  }

  function getSelectedTextRange() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    if (!range.toString().length) return null;
    const startEl =
      range.startContainer.nodeType === 1
        ? range.startContainer.closest(".sentence .text")
        : range.startContainer.parentElement && range.startContainer.parentElement.closest(".sentence .text");
    const endEl =
      range.endContainer.nodeType === 1
        ? range.endContainer.closest(".sentence .text")
        : range.endContainer.parentElement && range.endContainer.parentElement.closest(".sentence .text");
    if (!startEl || startEl !== endEl) return null;
    const row = startEl.closest(".sentence");
    const sid = row && row.dataset.sid;
    if (!sid) return null;
    return { range, textEl: startEl, sid };
  }

  function applyInlineFormat(cmd) {
    const info = getSelectedTextRange();
    if (!info) return;
    const loc = findSentence(doc, info.sid);
    if (!loc) return;
    pushUndo();
    document.execCommand(cmd, false, null);
    const cleaned = info.textEl.textContent.replace(/\n/g, "");
    const html = sanitizeInlineHtml(info.textEl);
    setActiveContent(loc.s, cleaned, html);
    syncFormatBar();
    scheduleSave();
  }

  function syncFormatBar() {
    const p = currentParagraph();
    const style = (p && p.style) || "body";
    document.querySelectorAll(".fmt[data-style]").forEach((b) => b.classList.toggle("on", b.dataset.style === style));
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    const align = (loc && loc.s.align) || "left";
    document.querySelectorAll(".fmt.align").forEach((b) => b.classList.toggle("on", b.dataset.align === align));
    const selInfo = getSelectedTextRange();
    document.querySelectorAll(".fmt.inline-fmt").forEach((b) => {
      const cmd = b.dataset.cmd;
      b.classList.toggle("is-disabled", !selInfo);
      let active = false;
      if (selInfo && cmd) {
        try {
          active = document.queryCommandState(cmd);
        } catch (_) {}
      }
      b.classList.toggle("on", Boolean(selInfo && active));
    });
  }

  const _selectSentence = selectSentence;
  // wrap after definition — just call sync in renderAll instead

  function applyBlockStyle(style) {
    if (!style) return;
    const loc = selectedId ? findSentence(doc, selectedId) : null;
    if (!loc) return;
    pushUndo();
    loc.p.style = style;
    renderAll();
    scheduleSave();
    focusSentence(loc.s.id);
  }

  document.querySelectorAll(".fmt[data-style]").forEach((b) => {
    b.addEventListener("click", () => {
      if (!b.dataset.style) return;
      applyBlockStyle(b.dataset.style);
    });
  });

  document.querySelectorAll(".fmt.inline-fmt").forEach((b) => {
    b.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
    b.addEventListener("click", () => {
      if (!b.dataset.cmd) return;
      applyInlineFormat(b.dataset.cmd);
    });
  });

  document.addEventListener("selectionchange", () => {
    syncFormatBar();
  });

  function applyPrefs() {
    const theme = localStorage.getItem("essay-theme") || "light";
    const font = localStorage.getItem("essay-font") || "mono";
    const size = localStorage.getItem("essay-size") || "md";
    const palette = localStorage.getItem("essay-palette") || "paper";
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.font = font;
    document.documentElement.dataset.size = size;
    document.documentElement.dataset.palette = palette;
    const tb = document.getElementById("btn-theme");
    if (tb) tb.textContent = theme === "dark" ? "Light" : "Dark";
    const ff = document.getElementById("font-family");
    if (ff) ff.value = font;
    const fs = document.getElementById("font-size");
    if (fs) fs.value = size;
    const pal = document.getElementById("palette");
    if (pal) pal.value = palette;
  }

  document.getElementById("btn-theme").addEventListener("click", () => {
    const next = (document.documentElement.dataset.theme || "light") === "dark" ? "light" : "dark";
    localStorage.setItem("essay-theme", next);
    applyPrefs();
  });
  document.getElementById("font-family").addEventListener("change", (e) => {
    localStorage.setItem("essay-font", e.target.value);
    applyPrefs();
  });
  document.getElementById("font-size").addEventListener("change", (e) => {
    localStorage.setItem("essay-size", e.target.value);
    applyPrefs();
  });
  const paletteEl = document.getElementById("palette");
  if (paletteEl) {
    paletteEl.addEventListener("change", (e) => {
      localStorage.setItem("essay-palette", e.target.value);
      applyPrefs();
    });
  }

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#slash-menu") && !e.target.closest(".sentence .text")) hideSlashMenu();
    if (multi.size > 1 && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      multi = new Set();
      $$(".sentence.multi").forEach((n) => n.classList.remove("multi"));
      const hint = $("#sel-hint");
      if (hint) hint.textContent = "";
      if (typeof syncFormatBar === "function") syncFormatBar();
    }
  });
  function applyHighlight(color) {
    const ids = multi.size ? [...multi] : selectedId ? [selectedId] : [];
    if (!ids.length) return;
    pushUndo();
    ids.forEach((id) => {
      const loc = findSentence(doc, id);
      if (!loc) return;
      if (color) loc.s.highlight = color;
      else delete loc.s.highlight;
    });
    renderAll();
    scheduleSave();
  }
  document.querySelectorAll(".hl").forEach((btn) => {
    btn.addEventListener("click", () => applyHighlight(btn.dataset.hl || ""));
  });

  function applyAlign(align) {
    const ids = multi.size ? [...multi] : selectedId ? [selectedId] : [];
    if (!ids.length) return;
    pushUndo();
    ids.forEach((id) => {
      const loc = findSentence(doc, id);
      if (!loc) return;
      loc.s.align = align || "left";
    });
    renderAll();
    scheduleSave();
    if (selectedId) focusSentence(selectedId);
  }
  document.querySelectorAll(".fmt.align").forEach((btn) => {
    btn.addEventListener("click", () => applyAlign(btn.dataset.align || "left"));
  });

  const shortcuts = document.getElementById("shortcuts");
  if (shortcuts) {
    shortcuts.open = localStorage.getItem("essay-shortcuts") === "1";
    shortcuts.addEventListener("toggle", () => {
      localStorage.setItem("essay-shortcuts", shortcuts.open ? "1" : "0");
    });
  }
  const slashGuide = document.getElementById("slash-guide");
  if (slashGuide) {
    slashGuide.open = localStorage.getItem("essay-slash-guide") === "1";
    slashGuide.addEventListener("toggle", () => {
      localStorage.setItem("essay-slash-guide", slashGuide.open ? "1" : "0");
    });
  }
  applyPrefs();
  boot();
})();

