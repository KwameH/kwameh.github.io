/*
  theme.js — Small bits of interactivity for the bento landing page.

  Three things live here:
    1. Dark-mode toggle button
    2. Copy-email button
    3. Airbnb photo carousel (autoplay + pager dots)

  All intentionally plain DOM — no framework, no build step. The file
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

  // ---------- Airbnb photo carousel ----------
  // 3 photos. Autoplay advances every 5s (left-to-right swipe: track
  // slides LEFT, the next image enters from the RIGHT), loops forever.
  // There are no pager dots — autoplay is the only driver.
  //
  // Clone trick (so the wrap from slide 2 back to slide 0 also plays
  // as a forward L→R swipe, never a reverse):
  //   Track starts as [0, 1, 2]. On init we clone each slide and append
  //   so the track becomes [0, 1, 2, 0', 1', 2']. `position` ranges
  //   0..5. When we land on a clone (position >= slideCount), we snap
  //   back by slideCount with the transition disabled — invisible to
  //   the user; the logical slide (position % slideCount) is unchanged.
  var carousel = document.querySelector(".carousel");
  if (carousel) {
    var track = carousel.querySelector(".carousel__track");
    var originals = track.querySelectorAll(".carousel__slide");
    var slideCount = originals.length;
    var AUTOPLAY_MS = 5000;

    // Clone every original slide and append, so the track holds 2x the
    // slides. Clones exist only to let the autoplay wrap play forward.
    for (var ci = 0; ci < originals.length; ci++) {
      var clone = originals[ci].cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      track.appendChild(clone);
    }

    // position = raw index in the extended track (0..slideCount*2-1).
    var position = 0;
    var autoplayId = null;

    // setPosition: single source of truth. `animate: false` snaps with
    // no transition (used ONLY for the silent clone-to-original reset).
    // Setting transition to 'none' needs a forced reflow before the
    // next animated change; otherwise the browser batches the two style
    // updates and the "next" transition doesn't fire.
    function setPosition(newPos, animate) {
      position = newPos;
      if (animate) {
        track.style.transition = ""; // fall back to the CSS default
      } else {
        track.style.transition = "none";
      }
      track.style.transform = "translateX(-" + position * 100 + "%)";
      if (!animate) {
        // Flushes the transition:none + transform in one shot so the
        // next animated setPosition observes transition:'' cleanly.
        void track.offsetWidth;
      }
    }

    // After any animated transition, if we landed on a cloned slide,
    // snap back to its original twin with no animation.
    track.addEventListener("transitionend", function (e) {
      if (e.propertyName !== "transform") return;
      if (position >= slideCount) {
        setPosition(position - slideCount, false);
      }
    });

    // Autoplay tick: always +1. When we overshoot into clones,
    // transitionend above resets us.
    function nextSlide() {
      setPosition(position + 1, true);
    }

    // Kick off: show the first slide and start the 5s autoplay timer.
    setPosition(0, false);
    autoplayId = window.setInterval(nextSlide, AUTOPLAY_MS);
  }
})();
