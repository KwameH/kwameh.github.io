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
  // slides LEFT, next image enters from the RIGHT). Transitions ALWAYS
  // move in this direction — even when the user clicks a dot that
  // represents a "backward" slide, we continue swiping forward through
  // a cloned copy of the earlier slide, then silently snap back after
  // the transition completes. Users never see a right-to-left reverse.
  //
  // Clone trick:
  //   Track starts as [0, 1, 2]. On init we clone each slide and append,
  //   so the track becomes [0, 1, 2, 0', 1', 2']. We track `position`
  //   (0..5). When position >= slideCount after a transition, we jump
  //   back by slideCount with the transition disabled — invisible to
  //   the user, and the logical slide (position % slideCount) stays the
  //   same. Clicking a dot that's "earlier" simply targets
  //   (targetLogical + slideCount), which is a cloned slide further to
  //   the right of the current one.
  //
  // Clicking any dot stops autoplay for the rest of the page's lifetime
  // (a refresh starts it again). Autoplay-driven wraparounds still use
  // the same clone trick.
  var carousel = document.querySelector(".carousel");
  if (carousel) {
    var track = carousel.querySelector(".carousel__track");
    var dots = carousel.querySelectorAll(".carousel__dot");
    var slideCount = dots.length;
    var AUTOPLAY_MS = 5000;

    // Clone every original slide and append, so the track holds 2x the
    // slides. Clones are purely for the forward-only visual trick; dot
    // logic treats them as copies of the matching original.
    var originals = track.querySelectorAll(".carousel__slide");
    for (var ci = 0; ci < originals.length; ci++) {
      var clone = originals[ci].cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      track.appendChild(clone);
    }

    // position = raw index in the extended track (0..slideCount*2-1).
    // logical slide = position % slideCount; that's what the active dot
    // reflects.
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
      // Dot highlight tracks the LOGICAL slide (mod slideCount).
      var logical = position % slideCount;
      for (var i = 0; i < dots.length; i++) {
        dots[i].classList.toggle("is-active", i === logical);
      }
    }

    // After any animated transition, if we landed on a cloned slide,
    // snap back to its original twin with no animation. Listener is
    // attached once; it's a no-op when position is already in range.
    track.addEventListener("transitionend", function (e) {
      // Only react to our transform transition — the dots animate
      // background/scale on the same end-event bus.
      if (e.propertyName !== "transform") return;
      if (position >= slideCount) {
        setPosition(position - slideCount, false);
      }
    });

    // nextSlide for autoplay: always +1. When we overshoot the real
    // slides into the clones, transitionend above resets us.
    function nextSlide() {
      setPosition(position + 1, true);
    }

    // stopAutoplay is idempotent — called from dot handlers and safe
    // to call before autoplay has started.
    function stopAutoplay() {
      if (autoplayId !== null) {
        window.clearInterval(autoplayId);
        autoplayId = null;
      }
    }

    // goToSlide: user-driven (dot click). Computes a FORWARD target so
    // the swipe keeps its left-to-right direction. If the target slide
    // sits to the left of (or equal to) the current logical slide, we
    // reach it via the cloned copy at position + slideCount.
    function goToSlide(targetLogical) {
      var currentLogical = position % slideCount;
      if (targetLogical === currentLogical) return;
      var newPos =
        targetLogical > currentLogical
          ? targetLogical
          : targetLogical + slideCount;
      setPosition(newPos, true);
    }

    for (var d = 0; d < dots.length; d++) {
      (function (idx) {
        dots[idx].addEventListener("click", function (e) {
          // Dots live inside the carousel <section> but next to (not
          // nested within) the inner link. Guard against bubbling just
          // in case a future structure change nests them.
          e.preventDefault();
          e.stopPropagation();
          stopAutoplay();
          goToSlide(idx);
        });
      })(d);
    }

    // Kick off: show the first slide and start the 5s autoplay timer.
    setPosition(0, false);
    autoplayId = window.setInterval(nextSlide, AUTOPLAY_MS);
  }
})();
