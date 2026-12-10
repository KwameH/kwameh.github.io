/*
  theme.js — Small bits of interactivity for the bento landing page.

  Two things live here:
    1. Dark-mode toggle button
    2. Copy-email button

  Both are intentionally plain DOM — no framework, no build step. The file
  is loaded with a trailing <script> tag (no defer/async needed) so we can
  assume the DOM is parsed by the time this runs.

  The initial theme is set in an inline <script> in index.html's <head>
  so the page doesn't flash light before switching to dark. All this file
  does is wire up the *toggle* behavior.
*/

(function () {
  "use strict";

  // ---------- Dark mode toggle ----------
  // Grabs the single .theme-toggle button and switches the html[data-theme]
  // attribute, which the CSS uses to swap variables. The chosen theme is
  // persisted to localStorage so it survives refreshes.
  var themeBtn = document.querySelector(".theme-toggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      var html = document.documentElement;
      var current = html.getAttribute("data-theme") || "light";
      var next = current === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      try {
        // localStorage can throw in private-browsing modes; don't crash the UI.
        localStorage.setItem("theme", next);
      } catch (e) {
        /* ignore — the toggle still works for the current session */
      }
    });
  }

  // ---------- Copy email button ----------
  // Reads the email from the button's data-email attribute (single source
  // of truth; the visible text and the clipboard payload match). On success,
  // briefly surfaces a "Copied!" message via the .email-copy__status span.
  var emailBtn = document.querySelector(".email-copy");
  if (emailBtn) {
    emailBtn.addEventListener("click", function () {
      var email = emailBtn.getAttribute("data-email") || "";
      var statusEl = emailBtn.querySelector(".email-copy__status");

      // showStatus flashes a message on the tile; used for both success and
      // fallback paths so the user always gets feedback.
      function showStatus(msg) {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.classList.add("is-visible");
        // Auto-hide after ~1.6s so the tile returns to its resting state.
        window.setTimeout(function () {
          statusEl.classList.remove("is-visible");
        }, 1600);
      }

      // Prefer the modern Clipboard API; fall back to the deprecated execCommand
      // path for very old Safari / non-secure contexts (e.g. file:// previews
      // on some browsers). Both paths end in showStatus() so the UI stays
      // consistent.
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard
          .writeText(email)
          .then(function () {
            showStatus("Copied!");
          })
          .catch(function () {
            showStatus("Press ⌘C to copy");
          });
      } else {
        // Legacy fallback — create a hidden textarea, select, execCommand.
        var ta = document.createElement("textarea");
        ta.value = email;
        ta.setAttribute("readonly", "");
        ta.style.position = "absolute";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
          showStatus("Copied!");
        } catch (e) {
          showStatus("Press ⌘C to copy");
        }
        document.body.removeChild(ta);
      }
    });
  }
})();
