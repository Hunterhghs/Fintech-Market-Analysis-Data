/* ============================================================
   Fintech Market Analysis — Spreadsheet Viewer (app.js)
   Pure vanilla JS, no dependencies.
   ============================================================ */

(() => {
  "use strict";

  /* ---- DOM refs ---- */
  const $colHeaders   = document.getElementById("col-headers");
  const $colInner     = document.getElementById("col-headers-inner");
  const $rowHeaders   = document.getElementById("row-headers");
  const $rowInner     = document.getElementById("row-headers-inner");
  const $viewport     = document.getElementById("grid-viewport");
  const $grid         = document.getElementById("grid");
  const $cellRef      = document.getElementById("cell-ref");
  const $cellValue    = document.getElementById("cell-value");
  const $tabsContainer = document.getElementById("tabs-container");
  const $searchInput  = document.getElementById("search-input");
  const $searchCount  = document.getElementById("search-count");
  const $searchPrev   = document.getElementById("search-prev");
  const $searchNext   = document.getElementById("search-next");
  const $searchClear  = document.getElementById("search-clear");

  /* ---- State ---- */
  let DATA = null;
  let activeSheetIdx = 0;
  let selectedCoord = null;        // e.g. "B5"
  let searchMatches = [];          // [{coord, el}]
  let searchIdx = -1;

  /* ---- Helpers ---- */
  const COL_DEFAULT = 100;   // px
  const ROW_H = 26;          // must match --cell-h

  function colLetter(n) {
    let s = "";
    while (n > 0) { n--; s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26); }
    return s;
  }

  function parseCoord(coord) {
    const m = coord.match(/^([A-Z]+)(\d+)$/);
    if (!m) return null;
    let col = 0;
    for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
    return { col, row: parseInt(m[2], 10) };
  }

  function colWidth(sheet, colIdx) {
    if (!sheet.colWidths) return COL_DEFAULT;
    const letter = colLetter(colIdx);
    if (sheet.colWidths[letter]) return Math.max(50, Math.round(sheet.colWidths[letter] * 8.5));
    return COL_DEFAULT;
  }

  /* Compute column left-offsets once */
  function buildColOffsets(sheet) {
    const offsets = [0]; // 1-indexed; offsets[1] = left of col A
    for (let c = 1; c <= sheet.maxCol; c++) {
      offsets[c] = offsets[c - 1] + colWidth(sheet, c);  // offsets[c] is the left edge of col c
    }
    // Total width is left edge of (maxCol+1)
    offsets[sheet.maxCol + 1] = offsets[sheet.maxCol] + colWidth(sheet, sheet.maxCol);
    return offsets;
  }

  /* Format a cell value for display */
  function formatValue(cell) {
    if (cell.v === undefined || cell.v === null) return "";
    const v = cell.v;
    const nf = cell.nf || "";

    if (cell.t === "n") {
      // Percentage format
      if (nf.includes("%")) return (v * 100).toFixed(1) + "%";
      // Comma thousands
      if (typeof v === "number") {
        if (nf.includes("0.0") || (v !== Math.floor(v))) {
          return v.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
        }
        return v.toLocaleString("en-US");
      }
    }
    return String(v);
  }

  function rawValue(cell) {
    if (cell.v === undefined || cell.v === null) return "";
    return String(cell.v);
  }

  /* ---- Rendering ---- */
  function renderSheet(idx) {
    activeSheetIdx = idx;
    const sheet = DATA.sheets[idx];
    const offsets = buildColOffsets(sheet);
    const totalW = offsets[sheet.maxCol + 1];
    const totalH = sheet.maxRow * ROW_H;

    /* --- Clear --- */
    $colInner.innerHTML = "";
    $rowInner.innerHTML = "";
    $grid.innerHTML = "";
    selectedCoord = null;
    searchMatches = [];
    searchIdx = -1;
    $searchCount.textContent = "";
    $cellRef.textContent = "A1";
    $cellValue.textContent = "";

    $grid.style.width = totalW + "px";
    $grid.style.height = totalH + "px";

    /* --- Column headers --- */
    for (let c = 1; c <= sheet.maxCol; c++) {
      const el = document.createElement("div");
      el.className = "col-header";
      el.style.width = (offsets[c + 1] - offsets[c]) + "px";
      el.textContent = colLetter(c);
      el.dataset.col = c;
      $colInner.appendChild(el);
    }
    $colInner.style.width = totalW + "px";

    /* --- Row headers --- */
    for (let r = 1; r <= sheet.maxRow; r++) {
      const el = document.createElement("div");
      el.className = "row-header";
      el.textContent = r;
      el.dataset.row = r;
      $rowInner.appendChild(el);
    }

    /* --- Cells --- */
    const frag = document.createDocumentFragment();
    for (const [coord, cell] of Object.entries(sheet.cells)) {
      const pos = parseCoord(coord);
      if (!pos) continue;

      const el = document.createElement("div");
      el.className = "cell";
      el.dataset.coord = coord;

      // Position
      const left = offsets[pos.col];
      const top = (pos.row - 1) * ROW_H;
      const w = (offsets[pos.col + 1] || (left + COL_DEFAULT)) - left;
      el.style.left = left + "px";
      el.style.top  = top + "px";
      el.style.width = w + "px";

      // Display value
      const display = formatValue(cell);
      el.textContent = display;

      // --- Styling ---
      // Number alignment
      if (cell.t === "n") el.classList.add("num");

      // Percentage coloring
      if (cell.t === "n" && typeof cell.v === "number") {
        const isPercentContext = (cell.nf && cell.nf.includes("%")) ||
          display.includes("%") ||
          isPctColumn(sheet, pos.col);
        if (isPercentContext) {
          if (cell.v > 0) el.classList.add("pct-pos");
          else if (cell.v < 0) el.classList.add("pct-neg");
        }
      }

      // Background fill from Excel
      if (cell.bg) {
        const bg = cell.bg.toLowerCase();
        if (bg === "#1b2a4a") {
          el.classList.add("header-fill");
          el.style.background = "var(--header-bg)";
          el.style.color = "var(--header-fg)";
        } else if (bg === "#f4f6f9") {
          el.style.background = "var(--row-alt)";
        } else {
          el.style.background = cell.bg;
        }
      }

      // Font
      if (cell.f) {
        if (cell.f.b) el.style.fontWeight = "700";
        if (cell.f.i) el.style.fontStyle = "italic";
        if (cell.f.sz && cell.f.sz > 14) el.style.fontSize = "14px";
        // Skip dark font colors — they're from Excel's white bg and illegible on dark theme
        if (cell.f.c && isLightColor(cell.f.c)) {
          el.style.color = cell.f.c;
        }
      }

      // Explicit alignment
      if (cell.a && cell.a.h) {
        if (cell.a.h === "center") el.style.justifyContent = "center";
        else if (cell.a.h === "right") el.style.justifyContent = "flex-end";
        else if (cell.a.h === "left") el.style.justifyContent = "flex-start";
      }

      frag.appendChild(el);
    }
    $grid.appendChild(frag);

    /* --- Tabs --- */
    renderTabs();

    /* Scroll to top */
    $viewport.scrollTop = 0;
    $viewport.scrollLeft = 0;
  }

  /* Returns true if a hex color is light enough to read on a dark background */
  function isLightColor(hex) {
    const h = hex.replace("#", "");
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    // Relative luminance threshold — skip anything too dark
    return (r * 0.299 + g * 0.587 + b * 0.114) > 140;
  }

  /* Heuristic: check if column header contains "%" or "Growth" */
  function isPctColumn(sheet, colIdx) {
    // Look at rows 1-5 for headers
    for (let r = 1; r <= Math.min(5, sheet.maxRow); r++) {
      const coord = colLetter(colIdx) + r;
      const cell = sheet.cells[coord];
      if (cell && cell.t === "s" && typeof cell.v === "string") {
        const v = cell.v.toLowerCase();
        if (v.includes("%") || v.includes("growth") || v.includes("penetration") || v.includes("cagr") || v.includes("share")) {
          return true;
        }
      }
    }
    return false;
  }

  function renderTabs() {
    $tabsContainer.innerHTML = "";
    DATA.sheets.forEach((s, i) => {
      const btn = document.createElement("button");
      btn.className = "sheet-tab" + (i === activeSheetIdx ? " active" : "");
      btn.textContent = s.name;
      btn.addEventListener("click", () => renderSheet(i));
      $tabsContainer.appendChild(btn);
    });
  }

  /* ---- Scroll sync ---- */
  $viewport.addEventListener("scroll", () => {
    $colHeaders.scrollLeft = $viewport.scrollLeft;
    $rowHeaders.scrollTop  = $viewport.scrollTop;
  });

  /* ---- Cell selection ---- */
  $grid.addEventListener("click", (e) => {
    const target = e.target.closest(".cell");
    if (!target) return;
    selectCell(target.dataset.coord);
  });

  function selectCell(coord) {
    // Remove previous selection
    const prev = $grid.querySelector(".cell.selected");
    if (prev) prev.classList.remove("selected");
    document.querySelectorAll(".col-header.active, .row-header.active").forEach(el => el.classList.remove("active"));

    if (!coord) return;
    selectedCoord = coord;
    const el = $grid.querySelector(`.cell[data-coord="${coord}"]`);
    if (el) el.classList.add("selected");

    const pos = parseCoord(coord);
    if (pos) {
      // Highlight headers
      const colH = $colInner.querySelector(`.col-header[data-col="${pos.col}"]`);
      if (colH) colH.classList.add("active");
      const rowH = $rowInner.querySelector(`.row-header[data-row="${pos.row}"]`);
      if (rowH) rowH.classList.add("active");
    }

    // Update formula bar
    $cellRef.textContent = coord;
    const sheet = DATA.sheets[activeSheetIdx];
    const cell = sheet.cells[coord];
    $cellValue.textContent = cell ? rawValue(cell) : "";
  }

  /* ---- Keyboard navigation ---- */
  document.addEventListener("keydown", (e) => {
    if (e.target === $searchInput) {
      if (e.key === "Enter") {
        e.shiftKey ? navigateSearch(-1) : navigateSearch(1);
        e.preventDefault();
      }
      if (e.key === "Escape") {
        clearSearch();
        $searchInput.blur();
      }
      return;
    }

    if (!selectedCoord) return;
    const pos = parseCoord(selectedCoord);
    if (!pos) return;
    const sheet = DATA.sheets[activeSheetIdx];
    let { col, row } = pos;

    switch (e.key) {
      case "ArrowRight": col = Math.min(col + 1, sheet.maxCol); break;
      case "ArrowLeft":  col = Math.max(col - 1, 1); break;
      case "ArrowDown":  row = Math.min(row + 1, sheet.maxRow); break;
      case "ArrowUp":    row = Math.max(row - 1, 1); break;
      case "Tab":
        e.preventDefault();
        col = e.shiftKey ? Math.max(col - 1, 1) : Math.min(col + 1, sheet.maxCol);
        break;
      case "Enter":
        e.preventDefault();
        row = e.shiftKey ? Math.max(row - 1, 1) : Math.min(row + 1, sheet.maxRow);
        break;
      default: return;
    }
    e.preventDefault();
    const newCoord = colLetter(col) + row;
    selectCell(newCoord);
    scrollToCell(col, row, sheet);
  });

  function scrollToCell(col, row, sheet) {
    const offsets = buildColOffsets(sheet);
    const left = offsets[col];
    const top = (row - 1) * ROW_H;
    const vp = $viewport;

    if (left < vp.scrollLeft) vp.scrollLeft = left;
    else if (left + COL_DEFAULT > vp.scrollLeft + vp.clientWidth) {
      vp.scrollLeft = left + COL_DEFAULT - vp.clientWidth;
    }
    if (top < vp.scrollTop) vp.scrollTop = top;
    else if (top + ROW_H > vp.scrollTop + vp.clientHeight) {
      vp.scrollTop = top + ROW_H - vp.clientHeight;
    }
  }

  /* ---- Search ---- */
  let searchDebounce = null;
  $searchInput.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(doSearch, 200);
  });
  $searchPrev.addEventListener("click", () => navigateSearch(-1));
  $searchNext.addEventListener("click", () => navigateSearch(1));
  $searchClear.addEventListener("click", clearSearch);

  function doSearch() {
    clearSearchHighlights();
    searchMatches = [];
    searchIdx = -1;

    const q = $searchInput.value.trim().toLowerCase();
    if (!q) { $searchCount.textContent = ""; return; }

    const cells = $grid.querySelectorAll(".cell");
    cells.forEach(el => {
      const text = el.textContent.toLowerCase();
      if (text.includes(q)) {
        el.classList.add("search-match");
        searchMatches.push({ coord: el.dataset.coord, el });
      }
    });

    if (searchMatches.length > 0) {
      searchIdx = 0;
      highlightSearchActive();
      $searchCount.textContent = `1 / ${searchMatches.length}`;
    } else {
      $searchCount.textContent = "0 results";
    }
  }

  function navigateSearch(dir) {
    if (searchMatches.length === 0) return;
    if (searchMatches[searchIdx]) searchMatches[searchIdx].el.classList.remove("search-active");
    searchIdx = (searchIdx + dir + searchMatches.length) % searchMatches.length;
    highlightSearchActive();
  }

  function highlightSearchActive() {
    const match = searchMatches[searchIdx];
    if (!match) return;
    match.el.classList.add("search-active");
    match.el.scrollIntoView({ block: "nearest", inline: "nearest" });
    selectCell(match.coord);
    $searchCount.textContent = `${searchIdx + 1} / ${searchMatches.length}`;
  }

  function clearSearch() {
    $searchInput.value = "";
    $searchCount.textContent = "";
    clearSearchHighlights();
    searchMatches = [];
    searchIdx = -1;
  }

  function clearSearchHighlights() {
    $grid.querySelectorAll(".search-match, .search-active").forEach(el => {
      el.classList.remove("search-match", "search-active");
    });
  }

  /* ---- Load data ---- */
  async function init() {
    const resp = await fetch("data.json");
    DATA = await resp.json();
    renderSheet(0);
    // Select first populated cell
    const sheet = DATA.sheets[0];
    const first = Object.keys(sheet.cells)[0];
    if (first) selectCell(first);
  }

  init();
})();
