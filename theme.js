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
  // 3 photos, autoplay 2s each. Clicking any dot pauses autoplay for the
  // rest of the page's lifetime (a refresh starts it again). Transitions
  // are CSS-driven — JS only updates transform + which dot is active.
  var carousel = document.querySelector(".carousel");
  if (carousel) {
    var track = carousel.querySelector(".carousel__track");
    var dots = carousel.querySelectorAll(".carousel__dot");
    var slideCount = dots.length;

    // Shared state: which slide we're on, and the interval id (null when
    // autoplay has been stopped or never started).
    var currentIndex = 0;
    var autoplayId = null;
    var AUTOPLAY_MS = 2000;

    // goToSlide: single source of truth for "show this slide". Updates
    // the translateX on the track AND the active-dot class so the two
    // stay in sync. Also clamps/wraps the index just in case.
    function goToSlide(index) {
      currentIndex = ((index % slideCount) + slideCount) % slideCount;
      track.style.transform = "translateX(-" + currentIndex * 100 + "%)";
      for (var i = 0; i < dots.length; i++) {
        dots[i].classList.toggle("is-active", i === currentIndex);
      }
    }

    // nextSlide: used by the autoplay interval; wraps around to 0 after
    // the last slide.
    function nextSlide() {
      goToSlide(currentIndex + 1);
    }

    // stopAutoplay: idempotent — safe to call multiple times. Clears the
    // interval and leaves autoplayId null so it won't accidentally start
    // again later in this page lifetime.
    function stopAutoplay() {
      if (autoplayId !== null) {
        window.clearInterval(autoplayId);
        autoplayId = null;
      }
    }

    // Wire each dot: jumping stops autoplay (per spec) and jumps.
    for (var d = 0; d < dots.length; d++) {
      (function (idx) {
        dots[idx].addEventListener("click", function (e) {
          // These dots sit inside the carousel section but NEXT to the
          // link (not nested). Still guard against bubbling to be safe.
          e.preventDefault();
          e.stopPropagation();
          stopAutoplay();
          goToSlide(idx);
        });
      })(d);
    }

    // Kick off on page load: show slide 0 and start the autoplay timer.
    goToSlide(0);
    autoplayId = window.setInterval(nextSlide, AUTOPLAY_MS);
  }
})();
