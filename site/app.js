(() => {
  const archive = window.OTTO_ARCHIVE;
  const content = document.querySelector("#view-content");
  const dialog = document.querySelector("#piece-dialog");
  const dialogContent = document.querySelector("#dialog-content");
  const imageDialog = document.querySelector("#image-dialog");
  const largeScan = document.querySelector("#large-scan");
  const scanZoom = document.querySelector("#scan-zoom");
  const scanViewport = document.querySelector(".scan-viewport");
  const search = document.querySelector("#search");
  const filterRow = document.querySelector("#filter-row");
  const navButtons = [...document.querySelectorAll(".nav-link")];
  const sourceById = new Map(archive.sources.map((source) => [source.id, source]));
  const pieceById = new Map(archive.pieces.map((piece) => [piece.id, piece]));
  let scans = [];
  let transcriptionByScan = new Map();
  let transcriptionError = "";
  let transcriptionReviewDate = "";
  let ready = false;
  let currentPiece = null;
  let currentScan = null;
  let activeView = "writings";
  let activeCategory = "All";
  let searchTerm = "";

  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const makeLink = (url, label, className = "") => {
    const link = element("a", className, label);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  };

  const scansFor = (piece) => scans.filter((scan) => scan.section === piece.section);

  const permalink = (piece, scan) => {
    const url = new URL("./", location.href);
    url.searchParams.set("item", piece.id);
    if (scan) url.searchParams.set("scan", scan.number);
    return url.href;
  };

  const makeItemTools = (piece, scan) => {
    const tools = element("div", "item-tools");
    const actions = element("div", "item-actions");
    const url = permalink(piece, scan);
    const link = element("a", "", "Permanent link");
    link.href = url;
    const copyLink = element("button", "", "Copy link");
    copyLink.type = "button";
    const toggle = element("button", "", "Cite this item");
    toggle.type = "button";
    const panel = element("div", "citation-panel");
    panel.id = `citation-${piece.id}-${scan ? scan.number : "item"}`;
    panel.hidden = true;
    toggle.setAttribute("aria-controls", panel.id);
    toggle.setAttribute("aria-expanded", "false");
    const selectedScans = scan ? [scan] : scansFor(piece);
    const scanLabel = selectedScans.length
      ? `${selectedScans.length === 1 ? "Scan" : "Scans"} ${selectedScans.map((page) => page.number).join(", ")}`
      : "No linked scans";
    const citation = `Otto Rhein notebook, "${piece.title}". Notebook date: ${piece.date}. ${scanLabel}. Item ${piece.id}. Otto Rhein Family Archive. ${url}`;
    const copyCitation = element("button", "", "Copy citation");
    copyCitation.type = "button";
    panel.append(
      element("p", "citation-text", citation),
      element("p", "citation-note", "This cites the notebook entry, not authorship of any quoted words or music."),
      copyCitation
    );
    const status = element("p", "copy-status");
    status.setAttribute("role", "status");
    const showCitation = () => {
      panel.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
    };
    const copy = async (text, successMessage) => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable");
        await navigator.clipboard.writeText(text);
        status.textContent = successMessage;
      } catch (error) {
        console.warn("Could not copy archive citation or link:", error);
        showCitation();
        status.textContent = "Could not copy automatically. Select and copy the citation or URL shown above.";
      }
    };
    toggle.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
    });
    copyLink.addEventListener("click", () => copy(url, "Link copied."));
    copyCitation.addEventListener("click", () => copy(citation, "Citation copied."));
    actions.append(link, copyLink, toggle);
    tools.append(actions, panel, status);
    return tools;
  };

  const routeUrl = ({ view = "writings", item, scan } = {}) => {
    const url = new URL(location.href);
    ["view", "item", "scan"].forEach((key) => url.searchParams.delete(key));
    if (view !== "writings") url.searchParams.set("view", view);
    if (item) url.searchParams.set("item", item);
    if (scan !== undefined) url.searchParams.set("scan", scan);
    return url.href;
  };

  const navigate = (route) => {
    const url = routeUrl(route);
    if (url !== location.href) history.pushState({ ottoParent: location.href }, "", url);
    applyRoute();
  };

  const closeTo = (route) => {
    const url = routeUrl(route);
    const target = new URL(url);
    const parent = history.state?.ottoParent ? new URL(history.state.ottoParent) : null;
    target.searchParams.sort();
    parent?.searchParams.sort();
    if (parent?.href === target.href) {
      history.back();
    } else {
      history.replaceState(null, "", url);
      applyRoute();
    }
  };

  const closePiece = () => closeTo({ view: activeView });
  const closeImage = () => closeTo({ view: activeView, item: currentPiece?.id });
  const openPiece = (piece) => navigate({ view: activeView, item: piece.id });
  const openImage = (scan) => {
    const piece = archive.pieces.find((entry) => entry.section === scan.section);
    navigate({ view: activeView, item: piece?.id, scan: scan.number });
  };

  const statusLabel = (status) => {
    const label = element("span", `status-label ${status}`, status);
    return label;
  };

  const makeCitationLinks = (ids) => {
    const list = element("div", "citation-links");
    [...new Set(ids || [])].forEach((id) => {
      const source = sourceById.get(id);
      if (source) list.append(makeLink(source.url, `${id}. ${source.title}`));
    });
    return list;
  };

  const readableDate = (date) => {
    if (/^\d{4}$/.test(date)) return date;
    const parsed = new Date(`${date}T12:00:00`);
    if (Number.isNaN(parsed.valueOf())) return date;
    return new Intl.DateTimeFormat("en", { month: "long", day: "numeric", year: "numeric" }).format(parsed);
  };

  const makeScanCard = (scan) => {
    const button = element("button", "scan-card");
    button.type = "button";
    button.setAttribute("aria-label", `Open scan ${scan.number}`);
    const image = element("img");
    image.src = scan.path;
    image.alt = `Scanned handwritten page ${scan.number}`;
    image.loading = "eager";
    const caption = element("span", "", `Original scan ${String(scan.number).padStart(2, "0")} · select to enlarge`);
    button.append(image, caption);
    button.addEventListener("click", () => openImage(scan));
    return button;
  };

  const makeReadingPanel = (scan, enlarged = false) => {
    const panel = element("section", "transcription-panel");
    if (enlarged) panel.tabIndex = 0;
    const heading = element(enlarged ? "h2" : "h4", "", `Read scan ${scan.number}`);
    heading.id = `reading-${enlarged ? "viewer" : "item"}-${scan.number}`;
    panel.setAttribute("aria-labelledby", heading.id);
    panel.append(heading);
    if (transcriptionError) {
      const notice = element("p", "transcription-warning", transcriptionError);
      notice.setAttribute("role", "status");
      panel.append(notice);
      return panel;
    }
    const page = transcriptionByScan.get(scan.number);
    if (!page) {
      const notice = element("p", "transcription-warning", "No reading text is currently linked to this scan.");
      notice.setAttribute("role", "status");
      panel.append(notice);
      return panel;
    }
    panel.append(element("p", "transcription-status", page.kind === "description" ? "Image description · not a text transcription" : "Draft transcription"));
    const comparisons = {
      "image-checked": "AI-assisted image comparison completed; human review pending.",
      partial: "Partly compared against the image by an AI assistant; human review pending.",
      "not-checked": "Not yet compared against this image; human review pending."
    };
    panel.append(element("p", "transcription-review", `${comparisons[page.comparison]} Review recorded ${readableDate(transcriptionReviewDate)}.`));
    const text = element(scan.section === "29-algebra" ? "pre" : "div", "transcription-text");
    if (scan.section === "29-algebra") {
      text.tabIndex = 0;
      text.setAttribute("aria-label", `Algebra reading text for scan ${scan.number}`);
    }
    page.text.split(/(~~[\s\S]+?~~)/g).forEach((part) => {
      text.append(part.startsWith("~~") && part.endsWith("~~")
        ? element("del", "", part.slice(2, -2))
        : document.createTextNode(part));
    });
    panel.append(text);
    if (page.notes.length) {
      const notes = element("aside", "transcription-notes");
      notes.setAttribute("aria-label", `Editorial notes for scan ${scan.number}`);
      notes.append(element(enlarged ? "h3" : "h5", "", "Editorial notes"));
      page.notes.forEach((note) => notes.append(element("p", "", note)));
      panel.append(notes);
    }
    return panel;
  };

  const resetZoom = () => {
    scanZoom.classList.remove("is-zoomed");
    scanZoom.style.removeProperty("width");
    scanZoom.style.removeProperty("height");
    scanZoom.setAttribute("aria-pressed", "false");
    scanZoom.setAttribute("aria-label", "Zoom in on scanned page");
    scanViewport.scrollTo(0, 0);
  };

  const renderImage = (scan, piece) => {
    resetZoom();
    scanZoom.disabled = true;
    largeScan.src = scan.path;
    largeScan.alt = `Original handwritten scan ${scan.number}`;
    document.querySelector("#large-scan-caption").textContent = `Original scan ${String(scan.number).padStart(2, "0")}`;
    document.querySelector("#scan-item-tools").replaceChildren(makeItemTools(piece, scan));
    document.querySelector("#large-transcription").replaceChildren(makeReadingPanel(scan, true));
    scanZoom.disabled = !largeScan.complete || !largeScan.naturalWidth;
    imageDialog.scrollTop = 0;
    imageDialog.showModal();
  };

  largeScan.addEventListener("load", () => { scanZoom.disabled = false; });
  largeScan.addEventListener("error", () => {
    scanZoom.disabled = true;
    document.querySelector("#large-scan-caption").textContent = "This scan could not be loaded. Close the viewer and try again.";
    console.error("Could not load scanned page:", largeScan.src);
  });
  scanZoom.addEventListener("click", (event) => {
    if (scanZoom.classList.contains("is-zoomed")) {
      resetZoom();
      return;
    }
    const bounds = largeScan.getBoundingClientRect();
    const x = event.detail ? Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) : .5;
    const y = event.detail ? Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) : .5;
    const scale = Math.max(2, largeScan.naturalWidth / bounds.width);
    const width = bounds.width * scale;
    const height = bounds.height * scale;
    scanZoom.style.width = `${width}px`;
    scanZoom.style.height = `${height}px`;
    scanZoom.classList.add("is-zoomed");
    scanZoom.setAttribute("aria-pressed", "true");
    scanZoom.setAttribute("aria-label", "Zoom out to fit scanned page");
    scanViewport.scrollTo(x * width - scanViewport.clientWidth / 2, y * height - scanViewport.clientHeight / 2);
  });
  imageDialog.addEventListener("close", resetZoom);

  const renderPiece = (piece) => {
    dialogContent.replaceChildren();

    const heading = element("header", "dialog-heading");
    const title = element("h2", "", piece.title);
    title.id = "dialog-title";
    heading.append(
      element("p", "eyebrow", `${piece.category} · ${piece.date}`),
      title,
      element("p", "", piece.summary)
    );
    dialogContent.append(heading, makeItemTools(piece));

    const pageSection = element("section", "context-section");
    pageSection.append(element("h3", "", "Pages and reading text"));
    pageSection.append(element("p", "scan-tip", "Read the draft text beside each scan; select the image to enlarge it. Original spelling, period language, and historical errors are retained. Brackets and image descriptions are editorial; crossed-out text remains marked."));
    const pageGallery = element("div", "scan-gallery");
    const pieceScans = scansFor(piece);
    if (pieceScans.length) {
      pieceScans.forEach((scan) => {
        const reading = element("article", "page-reading");
        reading.append(makeScanCard(scan), makeReadingPanel(scan));
        pageGallery.append(reading);
      });
      pageSection.append(pageGallery);
    } else {
      pageSection.append(element("p", "", "No scan is currently linked to this entry."));
    }
    dialogContent.append(pageSection);

    piece.context.forEach((note) => {
      const section = element("section", "context-section");
      section.append(element("h3", "", note.heading), statusLabel(note.status), element("p", "", note.text));
      const citations = makeCitationLinks(note.sources);
      if (citations.childElementCount) section.append(citations);
      dialogContent.append(section);
    });

    if (piece.places.length) {
      const section = element("section", "context-section");
      section.append(element("h3", "", "Places named or discussed"));
      const places = element("div", "place-links");
      piece.places.forEach((place) => {
        const label = place.status ? `${place.name} — ${place.status}` : place.name;
        const chip = element("span", "place-chip", label);
        places.append(chip);
      });
      section.append(places);
      dialogContent.append(section);
    }

    dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
  };

  const matchesSearch = (piece, query) => {
    if (!query) return true;
    const searchable = [
      piece.title,
      piece.date,
      piece.category,
      piece.summary,
      ...scansFor(piece).map((scan) => transcriptionByScan.get(scan.number)?.text || ""),
      ...piece.places.map((place) => `${place.name} ${place.status || ""}`),
      ...piece.context.flatMap((note) => [note.heading, note.text, note.status])
    ].join(" ").toLowerCase();
    return searchable.includes(query);
  };

  const cardFor = (piece) => {
    const button = element("button", "writing-card");
    button.type = "button";
    button.addEventListener("click", () => openPiece(piece));
    const topline = element("div", "card-topline");
    topline.append(
      element("span", "card-date", piece.date),
      element("span", "card-count", `${scansFor(piece).length} ${scansFor(piece).length === 1 ? "scan" : "scans"}`)
    );
    button.append(topline, element("h3", "", piece.title), element("p", "", piece.summary));
    const tags = element("div", "card-tags");
    const labels = [...new Set(piece.places.map((place) => place.name))].slice(0, 3);
    if (labels.length) labels.forEach((label) => tags.append(element("span", "card-tag", label)));
    else tags.append(element("span", "card-tag", piece.category));
    button.append(tags, element("span", "card-arrow", "↗"));
    button.setAttribute("aria-label", `${piece.title}, ${piece.date}. Open scans and context.`);
    return button;
  };

  const categories = ["All", ...new Set(archive.pieces.map((piece) => piece.category))];

  const renderFilters = () => {
    filterRow.replaceChildren();
    categories.forEach((category) => {
      const button = element("button", `filter-chip${category === activeCategory ? " is-active" : ""}`, category);
      button.type = "button";
      button.setAttribute("aria-pressed", String(category === activeCategory));
      button.addEventListener("click", () => {
        activeCategory = category;
        renderFilters();
        renderWritings();
      });
      filterRow.append(button);
    });
  };

  const renderWritings = () => {
    const results = archive.pieces.filter((piece) => {
      const categoryMatches = activeCategory === "All" || piece.category === activeCategory;
      return categoryMatches && matchesSearch(piece, searchTerm);
    });
    content.replaceChildren();
    if (!results.length) {
      content.append(element("p", "empty-state", "No writings match that search. Try another name, place, or year."));
      return;
    }
    const grid = element("div", "writing-grid");
    results.forEach((piece) => grid.append(cardFor(piece)));
    content.append(grid);
  };

  const timelineRows = () => {
    const rows = [];
    archive.unpairedDates.forEach((date) => {
      rows.push({ ...date, kind: "Notebook date · title unpaired", piece: null });
    });
    archive.pieces.forEach((piece) => {
      if (piece.sortDate) {
        rows.push({
          date: piece.sortDate,
          label: piece.title,
          detail: piece.summary,
          kind: "Notebook date",
          piece
        });
      }
      (piece.events || []).forEach((event) => {
        rows.push({
          date: event.date,
          label: event.label,
          detail: event.detail,
          kind: "Historical context",
          sources: event.sources,
          piece
        });
      });
    });
    return rows.sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));
  };

  const renderTimeline = () => {
    content.replaceChildren();
    const rows = timelineRows().filter((row) => {
      const query = searchTerm;
      return !query || `${row.date} ${row.label} ${row.detail} ${row.piece?.title || ""}`.toLowerCase().includes(query);
    });
    if (!rows.length) {
      content.append(element("p", "empty-state", "No dates match that search."));
      return;
    }
    const timeline = element("div", "timeline");
    let activeYear = "";
    rows.forEach((row) => {
      const year = row.date.slice(0, 4);
      if (year !== activeYear) {
        activeYear = year;
        timeline.append(element("h3", "timeline-year", year));
      }
      const item = element("article", "timeline-item");
      item.append(element("span", "timeline-date", readableDate(row.date)));
      const body = element("div");
      const title = element("h3");
      if (row.piece) {
        const openButton = element("button", "timeline-piece", row.label);
        openButton.type = "button";
        openButton.addEventListener("click", () => openPiece(row.piece));
        title.append(openButton);
      } else {
        title.textContent = row.label;
      }
      body.append(title, element("p", "", row.detail), element("span", "timeline-kind", row.kind));
      if (row.sources?.length) body.append(makeCitationLinks(row.sources));
      item.append(body);
      timeline.append(item);
    });
    content.append(timeline);
  };

  const renderPlaces = () => {
    const placeMap = new Map();
    archive.pieces.forEach((piece) => {
      piece.places.forEach((place) => {
        const key = place.name.toLowerCase();
        if (!placeMap.has(key)) placeMap.set(key, { name: place.name, status: place.status || "", pieces: [] });
        const record = placeMap.get(key);
        if (place.status && !record.status) record.status = place.status;
        if (!record.pieces.includes(piece)) record.pieces.push(piece);
      });
    });
    archive.indexedPlaces.forEach((place) => {
      const key = place.name.toLowerCase();
      if (!placeMap.has(key)) {
        placeMap.set(key, { name: place.name, status: "essay not paired", note: place.note, pieces: [] });
      }
    });
    const places = [...placeMap.values()]
      .filter((place) => !searchTerm || `${place.name} ${place.status} ${place.note || ""} ${place.pieces.map((piece) => piece.title).join(" ")}`.toLowerCase().includes(searchTerm))
      .sort((a, b) => a.name.localeCompare(b.name));
    content.replaceChildren();
    if (!places.length) {
      content.append(element("p", "empty-state", "No places match that search."));
      return;
    }
    const grid = element("div", "place-grid");
    places.forEach((place) => {
      const card = element("article", "place-card");
      const heading = element("h3", "", place.name);
      if (place.status) heading.append(element("span", "place-status", place.status));
      const note = place.pieces.length
        ? `${place.pieces.length} ${place.pieces.length === 1 ? "writing" : "writings"}`
        : place.note;
      card.append(heading, element("p", "", note));
      const links = element("div", "place-links");
      place.pieces.forEach((piece) => {
        const button = element("button", "", piece.title);
        button.type = "button";
        button.addEventListener("click", () => openPiece(piece));
        links.append(button);
      });
      card.append(links);
      grid.append(card);
    });
    content.append(grid);
  };

  const renderSources = () => {
    const sources = archive.sources.filter((source) =>
      !searchTerm || `${source.title} ${source.note} ${source.id}`.toLowerCase().includes(searchTerm)
    );
    content.replaceChildren();
    if (!sources.length) {
      content.append(element("p", "empty-state", "No sources match that search."));
      return;
    }
    const list = element("div", "source-list");
    sources.forEach((source) => {
      const card = element("article", "source-card");
      const title = element("div");
      title.append(element("span", "source-number", String(source.id).padStart(2, "0")), makeLink(source.url, source.title));
      card.append(title, element("p", "", source.note));
      list.append(card);
    });
    content.append(list);
  };

  const renderAbout = () => {
    content.replaceChildren();
    const layout = element("div", "about-layout");
    const left = element("section");
    left.append(
      element("h3", "", "A note on the archive"),
      element("p", "", "This collection presents the surviving handwritten pages alongside draft reading text and a growing guide to the dates and places Otto mentions. The scans remain the primary record; transcriptions are reading aids, not independently human-verified editions."),
      element("p", "", "The reading text preserves original wording, period language, and historical errors. Square brackets identify editorial descriptions or uncertain readings; canceled text is shown struck through. Each page states the extent of its AI-assisted image comparison, and editorial notes distinguish limits from the manuscript itself."),
      element("p", "", "The cover is dated June 24, 1904. Many pieces carry dates from 1903–1904, but not every legible date has been paired to a title in this preliminary index. Where a year or place is inferred, that uncertainty is made visible.")
    );
    const right = element("section");
    right.append(
      element("h3", "", "How to read the notes"),
      element("p", "", "“Corrected” identifies a detail that differs from a cited historical source. “Inferred” means the manuscript does not state it directly. “Unresolved” marks an identification that remains open."),
      element("div", "about-callout", "The handwritten index lists 30 topics, but “Riddle” is missing from this scan set. The earlier page-order note contains misassignments; use the scan image itself to confirm a title or quotation.")
    );
    layout.append(left, right);
    content.append(layout);
  };

  const views = {
    writings: {
      title: "Browse the writings",
      eyebrow: "The collection",
      intro: "Open a piece to view its original pages and the historical notes that help place it in time."
    },
    timeline: {
      title: "Dates in context",
      eyebrow: "A chronology",
      intro: "The notebook’s composition dates are shown alongside historical dates mentioned or used as context."
    },
    places: {
      title: "A geography of the writings",
      eyebrow: "Places named",
      intro: "Browse places named in the writings and open a related piece. Uncertain identifications stay marked as such."
    },
    sources: {
      title: "Public sources",
      eyebrow: "Further reading",
      intro: "Selected public references used in the contextual notes. Links open in a new tab."
    },
    about: {
      title: "About this archive",
      eyebrow: "Reading the record",
      intro: "A few notes on the scans, the historical annotations, and what remains uncertain."
    }
  };

  const renderView = () => {
    const view = views[activeView];
    document.querySelector("#browser-heading").textContent = view.title;
    document.querySelector("#section-eyebrow").textContent = view.eyebrow;
    document.querySelector("#view-intro").textContent = view.intro;
    document.querySelector("#browser-controls").hidden = activeView === "about";
    document.querySelector("#filter-row").hidden = activeView !== "writings";
    if (activeView === "writings") renderWritings();
    if (activeView === "timeline") renderTimeline();
    if (activeView === "places") renderPlaces();
    if (activeView === "sources") renderSources();
    if (activeView === "about") renderAbout();
  };

  const setView = (viewName) => {
    if (!Object.hasOwn(views, viewName)) return;
    activeView = viewName;
    navButtons.forEach((button) => {
      const active = button.dataset.view === activeView;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    renderView();
    if (activeView !== "writings") {
      activeCategory = "All";
      renderFilters();
    }
  };

  const readRoute = () => {
    const params = new URL(location.href).searchParams;
    const view = params.get("view") || "writings";
    const invalid = (error) => ({ view: Object.hasOwn(views, view) ? view : "writings", error });
    if (["view", "item", "scan"].some((key) => params.getAll(key).length > 1)) {
      return invalid("This link contains duplicate archive identifiers.");
    }
    if (!Object.hasOwn(views, view)) return invalid("The requested archive view does not exist.");
    let piece = params.has("item") ? pieceById.get(params.get("item")) : null;
    if (params.has("item") && !piece) return invalid("The requested writing could not be found in this archive.");
    let scan = null;
    if (params.has("scan")) {
      const number = params.get("scan");
      scan = /^\d+$/.test(number) ? scans.find((page) => page.number === Number(number)) : null;
      if (!scan) return invalid("The requested scan could not be found in this archive.");
      if (piece && scan.section !== piece.section) return invalid("This scan does not belong to the requested writing.");
      if (!piece) piece = archive.pieces.find((entry) => entry.section === scan.section);
      if (!piece) return invalid("The requested scan is not linked to a writing.");
    }
    return { view, piece, scan };
  };

  const applyRoute = () => {
    if (!ready) return;
    const route = readRoute();
    if (route.view !== activeView) setView(route.view);
    if (route.error) {
      console.warn("Invalid archive link:", route.error);
      if (imageDialog.open) imageDialog.close();
      currentScan = null;
      currentPiece = null;
      const heading = element("h2", "", "Archive link not found");
      heading.id = "dialog-title";
      const message = element("p", "", route.error);
      message.setAttribute("role", "alert");
      const browse = element("button", "", "Browse the writings");
      browse.type = "button";
      browse.addEventListener("click", () => closeTo({ view: "writings" }));
      dialogContent.replaceChildren(heading, message, browse);
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (currentScan?.number !== route.scan?.number || currentPiece?.id !== route.piece?.id) {
      if (imageDialog.open) imageDialog.close();
      currentScan = null;
    }
    if (currentPiece?.id !== route.piece?.id || (!route.piece && dialog.open)) {
      if (dialog.open) dialog.close();
      currentPiece = route.piece || null;
      if (currentPiece) renderPiece(currentPiece);
    }
    if (route.scan && !currentScan) {
      currentScan = route.scan;
      renderImage(currentScan, currentPiece);
    }
  };

  window.addEventListener("popstate", applyRoute);
  navButtons.forEach((button) => button.addEventListener("click", () => navigate({ view: button.dataset.view })));
  search.addEventListener("input", () => {
    searchTerm = search.value.trim().toLowerCase();
    renderView();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && (imageDialog.open || dialog.open)) {
      event.preventDefault();
      if (imageDialog.open) closeImage();
      else closePiece();
      return;
    }
    if (event.key === "/" && !event.target.matches("input, textarea") && !dialog.open && !imageDialog.open) {
      event.preventDefault();
      search.focus();
    }
  });
  document.querySelector(".dialog-close").addEventListener("click", closePiece);
  document.querySelector(".image-dialog-close").addEventListener("click", closeImage);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closePiece();
  });
  imageDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeImage();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closePiece();
  });
  imageDialog.addEventListener("click", (event) => {
    if (event.target === imageDialog) closeImage();
  });

  const start = async () => {
    try {
      const response = await fetch("./scan-manifest.json");
      if (!response.ok) throw new Error(`Scan manifest request failed (${response.status})`);
      scans = await response.json();
      try {
        const { validateTranscriptions } = await import("./transcription-data.mjs");
        const textResponse = await fetch("../transcriptions/pages.json");
        if (!textResponse.ok) throw new Error(`Transcription request failed (${textResponse.status})`);
        const readingData = await textResponse.json();
        transcriptionByScan = validateTranscriptions(readingData, scans);
        transcriptionReviewDate = readingData.reviewDate;
      } catch (error) {
        console.error("Could not load transcription reading text:", error);
        transcriptionError = "Reading text could not be loaded. The scans and historical notes are still available; please reload to try again.";
        const notice = document.querySelector("#transcription-notice");
        notice.textContent = transcriptionError;
        notice.hidden = false;
      }
      const cover = scans.find((scan) => scan.section === "00-cover");
      if (cover) {
        const coverImage = document.querySelector("#cover-image");
        coverImage.src = cover.path;
        const coverButton = coverImage.closest("button");
        coverButton.disabled = false;
        coverButton.addEventListener("click", () => openImage(cover));
      }
      renderFilters();
      renderView();
      ready = true;
      applyRoute();
    } catch (error) {
      console.error("Could not load the scan archive:", error);
      content.replaceChildren(element("p", "empty-state", "The page scans could not be loaded. Please try again or contact the archive maintainer."));
    }
  };

  start();
})();
