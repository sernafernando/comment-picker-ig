/**
 * Comment Picker IG - Popup Logic
 * Handles UI, giveaway config, draw logic, CSV import/export.
 */

(() => {
  "use strict";

  // ── State ─────────────────────────────────────────────────
  let comments = [];
  let postAuthor = null;
  let postUrl = null;
  let lastResults = null;
  let isScanning = false;

  // ── DOM refs ──────────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);
  const statusBar = $("#statusBar");
  const statusIcon = $("#statusIcon");
  const statusText = $("#statusText");

  const sectionScan = $("#sectionScan");
  const sectionProgress = $("#sectionProgress");
  const sectionConfig = $("#sectionConfig");
  const sectionResults = $("#sectionResults");

  const btnScan = $("#btnScan");
  const btnLoadCsv = $("#btnLoadCsv");
  const csvFileInput = $("#csvFileInput");
  const btnCancelScan = $("#btnCancelScan");
  const btnDraw = $("#btnDraw");
  const btnExportComments = $("#btnExportComments");
  const btnNewScan = $("#btnNewScan");
  const btnReroll = $("#btnReroll");
  const btnCopyResults = $("#btnCopyResults");
  const btnExportResults = $("#btnExportResults");


  const progressFill = $("#progressFill");
  const progressText = $("#progressText");

  const statTotal = $("#statTotal");
  const statUnique = $("#statUnique");
  const statFiltered = $("#statFiltered");

  const inputWinners = $("#inputWinners");
  const inputAlternates = $("#inputAlternates");
  const checkUnique = $("#checkUnique");
  const checkExcludeAuthor = $("#checkExcludeAuthor");
  const inputMention = $("#inputMention");

  const resultsWinners = $("#resultsWinners");
  const resultsAlternates = $("#resultsAlternates");

  // ── Helpers ───────────────────────────────────────────────

  function setStatus(type, icon, text) {
    statusBar.className = `status-bar status-bar--${type}`;
    statusIcon.textContent = icon;
    statusText.textContent = text;
  }

  function showSection(section) {
    sectionScan.hidden = true;
    sectionProgress.hidden = true;
    sectionConfig.hidden = true;
    // Results is now inside config, not a top-level section
    section.hidden = false;
  }

  function getFilteredComments() {
    let filtered = [...comments];

    // Exclude post author
    if (checkExcludeAuthor.checked && postAuthor) {
      filtered = filtered.filter((c) => c.username !== postAuthor);
    }

    // Filter by mention
    const mention = inputMention.value.trim();
    if (mention) {
      const mentionLower = mention.toLowerCase();
      filtered = filtered.filter((c) =>
        c.comment.toLowerCase().includes(mentionLower)
      );
    }

    // Unique users only
    if (checkUnique.checked) {
      const seen = new Set();
      filtered = filtered.filter((c) => {
        if (seen.has(c.username)) return false;
        seen.add(c.username);
        return true;
      });
    }

    return filtered;
  }

  function updateStats() {
    statTotal.textContent = comments.length;
    const unique = new Set(comments.map((c) => c.username)).size;
    statUnique.textContent = unique;
    const filtered = getFilteredComments();
    statFiltered.textContent = filtered.length;
  }

  // ── Persistence ───────────────────────────────────────────

  function saveState() {
    chrome.storage.local.set({
      cpig_comments: comments,
      cpig_postAuthor: postAuthor,
      cpig_postUrl: postUrl,
      cpig_isScanning: isScanning,
    });
  }

  async function loadState() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        ["cpig_comments", "cpig_postAuthor", "cpig_postUrl", "cpig_isScanning"],
        (data) => {
          if (data.cpig_comments && data.cpig_comments.length > 0) {
            comments = data.cpig_comments;
            postAuthor = data.cpig_postAuthor || null;
            postUrl = data.cpig_postUrl || null;
            isScanning = data.cpig_isScanning || false;
          }
          resolve();
        }
      );
    });
  }

  function clearState() {
    comments = [];
    postAuthor = null;
    postUrl = null;
    lastResults = null;
    isScanning = false;
    chrome.storage.local.remove([
      "cpig_comments",
      "cpig_postAuthor",
      "cpig_postUrl",
      "cpig_isScanning",
    ]);
  }

  // ── Draw Logic ────────────────────────────────────────────

  function drawWinners() {
    const filtered = getFilteredComments();
    const numWinners = parseInt(inputWinners.value) || 1;
    const numAlternates = parseInt(inputAlternates.value) || 0;
    const total = numWinners + numAlternates;

    if (filtered.length === 0) {
      setStatus("error", "❌", "No comments match your filters");
      return;
    }

    if (filtered.length < total) {
      setStatus(
        "error",
        "⚠️",
        `Only ${filtered.length} comments available, need ${total}`
      );
      // Still proceed with what we have
    }

    // Fisher-Yates shuffle
    const shuffled = [...filtered];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const winners = shuffled.slice(0, Math.min(numWinners, shuffled.length));
    const alternates = shuffled.slice(
      numWinners,
      Math.min(numWinners + numAlternates, shuffled.length)
    );

    lastResults = { winners, alternates };
    renderResults(winners, alternates);
    sectionResults.hidden = false;
    setStatus(
      "ready",
      "🏆",
      `${winners.length} winner(s) + ${alternates.length} alternate(s)`
    );
  }

  function renderResults(winners, alternates) {
    const medals = ["🥇", "🥈", "🥉"];

    resultsWinners.innerHTML = winners
      .map(
        (w, i) => `
      <div class="result-card result-card--winner">
        <span class="result-card__medal">${medals[i] || "⭐"}</span>
        <div class="result-card__info">
          <div class="result-card__username">@${escapeHtml(w.username)}</div>
          <div class="result-card__comment">${escapeHtml(w.comment)}</div>
        </div>
        <span class="result-card__tag result-card__tag--winner">#${i + 1}</span>
      </div>
    `
      )
      .join("");

    if (alternates.length > 0) {
      resultsAlternates.innerHTML =
        '<p style="font-size:11px;color:var(--text-muted);margin-top:4px;">Alternates:</p>' +
        alternates
          .map(
            (a, i) => `
        <div class="result-card result-card--alternate">
          <span class="result-card__medal">🔄</span>
          <div class="result-card__info">
            <div class="result-card__username">@${escapeHtml(a.username)}</div>
            <div class="result-card__comment">${escapeHtml(a.comment)}</div>
          </div>
          <span class="result-card__tag result-card__tag--alternate">Alt ${i + 1}</span>
        </div>
      `
          )
          .join("");
    } else {
      resultsAlternates.innerHTML = "";
    }
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // ── CSV Export / Import ───────────────────────────────────

  function exportCommentsCsv() {
    if (comments.length === 0) return;

    const header = "username,comment,post_url";
    const rows = comments.map(
      (c) =>
        `"${c.username}","${c.comment.replace(/"/g, '""')}","${postUrl || ""}"`
    );
    const csv = [header, ...rows].join("\n");
    downloadCsv(csv, `comments_${Date.now()}.csv`);
  }

  function exportResultsCsv() {
    if (!lastResults) return;

    const header = "position,type,username,comment";
    const rows = [];

    lastResults.winners.forEach((w, i) => {
      rows.push(
        `${i + 1},"winner","${w.username}","${w.comment.replace(/"/g, '""')}"`
      );
    });

    lastResults.alternates.forEach((a, i) => {
      rows.push(
        `${i + 1},"alternate","${a.username}","${a.comment.replace(/"/g, '""')}"`
      );
    });

    const csv = [header, ...rows].join("\n");
    downloadCsv(csv, `results_${Date.now()}.csv`);
  }

  function downloadCsv(csvContent, filename) {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importCsv(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      const lines = text.split("\n").filter((l) => l.trim());

      if (lines.length < 2) {
        setStatus("error", "❌", "CSV file is empty or invalid");
        return;
      }

      // Parse header
      const header = lines[0].toLowerCase();
      const hasHeader =
        header.includes("username") || header.includes("comment");
      const startIdx = hasHeader ? 1 : 0;

      const imported = [];

      for (let i = startIdx; i < lines.length; i++) {
        const parsed = parseCsvLine(lines[i]);
        if (parsed.length >= 2) {
          imported.push({
            username: parsed[0].trim(),
            comment: parsed[1].trim(),
          });

          // Try to get post_url from 3rd column
          if (parsed.length >= 3 && parsed[2].trim() && !postUrl) {
            postUrl = parsed[2].trim();
          }
        }
      }

      if (imported.length === 0) {
        setStatus("error", "❌", "No valid comments found in CSV");
        return;
      }

      comments = imported;
      postAuthor = null;
      saveState();
      updateStats();
      showSection(sectionConfig);
      setStatus("ready", "📂", `Loaded ${comments.length} comments from CSV`);
    };

    reader.readAsText(file);
  }

  /**
   * Simple CSV line parser that handles quoted fields.
   */
  function parseCsvLine(line) {
    const result = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        result.push(current);
        current = "";
      } else {
        current += char;
      }
    }

    result.push(current);
    return result;
  }

  // ── Copy to Clipboard ─────────────────────────────────────

  function copyResults() {
    if (!lastResults) return;

    let text = "🏆 GIVEAWAY RESULTS\n";
    text += `📊 From ${comments.length} comments\n\n`;

    text += "WINNERS:\n";
    lastResults.winners.forEach((w, i) => {
      text += `  ${i + 1}. @${w.username} — "${w.comment}"\n`;
    });

    if (lastResults.alternates.length > 0) {
      text += "\nALTERNATES:\n";
      lastResults.alternates.forEach((a, i) => {
        text += `  ${i + 1}. @${a.username} — "${a.comment}"\n`;
      });
    }

    navigator.clipboard.writeText(text).then(() => {
      const originalText = btnCopyResults.textContent;
      btnCopyResults.textContent = "✅ Copied!";
      setTimeout(() => {
        btnCopyResults.textContent = originalText;
      }, 2000);
    });
  }

  // ── Scanning ──────────────────────────────────────────────

  async function startScan() {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    if (!tab || !tab.url?.includes("instagram.com")) {
      setStatus("error", "❌", "Open an Instagram post first");
      return;
    }

    isScanning = true;
    saveState();
    showSection(sectionProgress);
    setStatus("scanning", "📡", "Scanning comments...");
    progressFill.style.width = "5%";
    progressText.textContent = "Starting scan...";

    try {
      chrome.tabs.sendMessage(tab.id, { action: "scan" }, (response) => {
        if (chrome.runtime.lastError) {
          setStatus(
            "error",
            "❌",
            "Cannot connect to Instagram page. Try refreshing the page."
          );
          isScanning = false;
          saveState();
          showSection(sectionScan);
        }
      });
    } catch (err) {
      setStatus("error", "❌", `Scan failed: ${err.message}`);
      isScanning = false;
      saveState();
      showSection(sectionScan);
    }
  }

  // Listen for messages from content script
  chrome.runtime.onMessage.addListener((message) => {
    if (message.action === "scanProgress") {
      // Make sure we show the progress section
      showSection(sectionProgress);

      if (message.type === "progress") {
        const count = message.count || 0;
        progressText.textContent = message.stalled
          ? `Waiting for more... ${count} comments (${message.attempts}/${message.maxAttempts})`
          : `Loaded ${count} comments...`;

        const estimatedProgress = Math.min(95, Math.log(count + 1) * 13);
        progressFill.style.width = `${estimatedProgress}%`;
      }

      if (message.type === "started") {
        postAuthor = message.postAuthor;
        postUrl = message.postUrl;
        progressText.textContent = "Scrolling through comments...";
      }

      if (message.type === "error") {
        setStatus("error", "❌", message.message);
        isScanning = false;
        saveState();
        showSection(sectionScan);
      }

      if (message.type === "complete") {
        progressFill.style.width = "100%";
        progressText.textContent = `Done! ${message.count} comments found.`;
      }
    }

    if (message.action === "scanResult") {
      comments = message.comments || [];
      postAuthor = message.postAuthor;
      postUrl = message.postUrl;
      isScanning = false;

      saveState();
      updateStats();
      showSection(sectionConfig);
      setStatus(
        "ready",
        "✅",
        `${comments.length} comments from @${postAuthor || "unknown"}`
      );
    }
  });

  // ── Event Listeners ───────────────────────────────────────

  btnScan.addEventListener("click", startScan);

  btnLoadCsv.addEventListener("click", () => csvFileInput.click());

  csvFileInput.addEventListener("change", (e) => {
    if (e.target.files[0]) {
      importCsv(e.target.files[0]);
    }
  });

  btnCancelScan.addEventListener("click", () => {
    isScanning = false;
    saveState();
    showSection(sectionScan);
    setStatus("idle", "⏸", "Scan cancelled");
  });

  btnDraw.addEventListener("click", drawWinners);
  btnReroll.addEventListener("click", drawWinners);
  btnExportComments.addEventListener("click", exportCommentsCsv);
  btnExportResults.addEventListener("click", exportResultsCsv);
  btnCopyResults.addEventListener("click", copyResults);

  // ── Pop-out buttons ──────────────────────────────────────

  const btnSidePanel = $("#btnSidePanel");
  const btnPopoutTab = $("#btnPopoutTab");

  // Detect if we're already in a tab (not the popup)
  const isInTab = window.location === window.parent.location &&
    !window.matchMedia("(display-mode: browser)").matches &&
    document.documentElement.clientWidth > 400;

  // Hide pop-out buttons if already in a tab or side panel
  if (isInTab) {
    const popoutActions = $("#popoutActions");
    if (popoutActions) popoutActions.style.display = "none";
  }

  if (btnSidePanel) {
    btnSidePanel.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "openSidePanel" });
      window.close();
    });
  }

  if (btnPopoutTab) {
    btnPopoutTab.addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "openTab" });
      window.close();
    });
  }

  btnNewScan.addEventListener("click", () => {
    clearState();
    updateStats();
    sectionResults.hidden = true;
    resultsWinners.innerHTML = "";
    resultsAlternates.innerHTML = "";
    showSection(sectionScan);
    setStatus("idle", "⏸", "Ready");
  });

  // Update filtered count when config changes
  [
    inputWinners,
    inputAlternates,
    checkUnique,
    checkExcludeAuthor,
    inputMention,
  ].forEach((el) => {
    el.addEventListener("change", updateStats);
    el.addEventListener("input", updateStats);
  });

  // ── Init: restore state on popup open ─────────────────────

  async function init() {
    await loadState();

    if (isScanning) {
      showSection(sectionProgress);
      setStatus("scanning", "📡", "Scan in progress...");
      progressText.textContent = "Scan running in background...";
    } else if (comments.length > 0) {
      updateStats();
      showSection(sectionConfig);
      setStatus(
        "ready",
        "✅",
        `${comments.length} comments from @${postAuthor || "unknown"}`
      );
    } else {
      showSection(sectionScan);
      setStatus("idle", "⏸", "Ready");
    }
  }

  init();
})();
