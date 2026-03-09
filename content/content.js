/**
 * Comment Picker IG - Content Script
 * Runs on Instagram pages. Handles DOM parsing and auto-scroll.
 */

(() => {
  "use strict";

  /**
   * Find the scrollable comment container inside the modal dialog.
   * Instagram opens posts in a [role="dialog"] modal with one scrollable div.
   */
  function findCommentContainer() {
    const modal = document.querySelector('[role="dialog"]');
    if (!modal) return null;

    const allDivs = modal.querySelectorAll("div");
    let container = null;

    allDivs.forEach((div) => {
      const style = getComputedStyle(div);
      if (
        div.scrollHeight > div.clientHeight + 50 &&
        style.overflowY === "auto"
      ) {
        container = div;
      }
    });

    return container;
  }

  /**
   * Extract the post author's username from the page.
   */
  function getPostAuthor() {
    const spans = [...document.querySelectorAll('span[dir="auto"]')];
    const commentIdx = spans.findIndex((s) => s.textContent === "Comentarios");

    // The author is usually the first link/span before the comments section
    // Look for the pattern: author username appears early in the modal
    const modal = document.querySelector('[role="dialog"]');
    if (modal) {
      const headerLink = modal.querySelector("header a");
      if (headerLink) {
        const span = headerLink.querySelector("span");
        if (span) return span.textContent.trim();
      }
    }

    return null;
  }

  /**
   * Parse comments currently in the DOM.
   * Pattern: username appears twice (plain text + link), then time, then comment text.
   */
  function parseComments() {
    const spans = [...document.querySelectorAll('span[dir="auto"]')];
    const commentStart = spans.findIndex(
      (s) => s.textContent === "Comentarios"
    );

    if (commentStart === -1) return [];

    const commentSpans = spans.slice(commentStart + 1);
    const comments = [];

    for (let i = 0; i < commentSpans.length; i++) {
      const current = commentSpans[i];
      const next = commentSpans[i + 1];

      if (
        next &&
        current.textContent === next.textContent &&
        !["Me gusta", "Responder", "Comentarios", ""].includes(
          current.textContent
        ) &&
        !current.textContent.startsWith("Ver las") &&
        !current.textContent.match(/^\d+\s*(sem|h|d|min|s|Me gusta)/)
      ) {
        const username = current.textContent.trim();
        const commentSpan = commentSpans[i + 3];

        if (commentSpan) {
          comments.push({
            username,
            comment: commentSpan.textContent.trim(),
          });
        }
      }
    }

    return comments;
  }

  /**
   * Auto-scroll the comment container to load all comments via infinite scroll.
   * Sends progress updates back to the popup via chrome.runtime messaging.
   */
  async function scanComments(sendProgress) {
    const container = findCommentContainer();

    if (!container) {
      sendProgress({ type: "error", message: "No comment container found. Make sure you have an Instagram post open in a modal (click on a post from the feed)." });
      return null;
    }

    const postAuthor = getPostAuthor();
    const postUrl = window.location.href;

    sendProgress({ type: "started", postAuthor, postUrl });

    let lastHeight = 0;
    let attempts = 0;
    const maxAttempts = 8;
    let lastCount = 0;

    while (attempts < maxAttempts) {
      container.scrollTop = container.scrollHeight;
      await new Promise((r) => setTimeout(r, 2000));

      const currentHeight = container.scrollHeight;
      const comments = parseComments();
      const count = comments.length;

      if (currentHeight === lastHeight && count === lastCount) {
        attempts++;
        sendProgress({
          type: "progress",
          count,
          stalled: true,
          attempts,
          maxAttempts,
        });
      } else {
        if (count !== lastCount) {
          sendProgress({ type: "progress", count, stalled: false });
        }
        attempts = 0;
        lastHeight = currentHeight;
        lastCount = count;
      }
    }

    // Final extraction
    const comments = parseComments();
    const uniqueUsers = new Set(comments.map((c) => c.username)).size;

    sendProgress({
      type: "complete",
      count: comments.length,
      uniqueUsers,
      postAuthor,
      postUrl,
    });

    return { comments, postAuthor, postUrl };
  }

  // Listen for messages from the popup
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === "scan") {
      let allComments = null;

      scanComments((progress) => {
        chrome.runtime.sendMessage({ action: "scanProgress", ...progress });
      }).then((result) => {
        if (result) {
          chrome.runtime.sendMessage({
            action: "scanResult",
            comments: result.comments,
            postAuthor: result.postAuthor,
            postUrl: result.postUrl,
          });
        }
      });

      // Return true to indicate async response
      sendResponse({ started: true });
      return true;
    }

    if (message.action === "quickParse") {
      // Parse what's currently in the DOM without scrolling
      const comments = parseComments();
      const postAuthor = getPostAuthor();
      const postUrl = window.location.href;
      sendResponse({ comments, postAuthor, postUrl });
      return true;
    }

    if (message.action === "ping") {
      sendResponse({ pong: true, isInstagram: true });
      return true;
    }
  });
})();
