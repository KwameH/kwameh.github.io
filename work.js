/* Work-history carousel: swipe/drag, arrow keys, dots, trackpad swipe.
   Loops seamlessly in both directions. Sets --work-i / --work-drag on
   the tile. */
(() => {
  const tile = document.querySelector(".tile--work");
  if (!tile) return;
  const track = tile.querySelector(".work__track");
  const heads = [...tile.querySelectorAll(".work__head")];
  const frames = [...tile.querySelectorAll(".work__frame")];
  const dots = [...tile.querySelectorAll(".work__dot")];
  const n = frames.length;

  // Seamless loop: put a copy of the LAST frame before the first and a
  // copy of the FIRST frame after the last. Going past either end slides
  // onto the copy (so motion always follows the swipe direction), then
  // we jump to the real frame with the transition off — invisible,
  // because the copy and the real frame look identical.
  //   track: [last′] [0] [1] … [n-1] [first′]
  //   pos:      0     1   2  …   n     n+1
  const headClone = frames[n - 1].cloneNode(true);
  const tailClone = frames[0].cloneNode(true);
  [headClone, tailClone].forEach((c) => {
    c.setAttribute("aria-hidden", "true");
    c.classList.add("is-clone");
  });
  track.insertBefore(headClone, frames[0]);
  track.appendChild(tailClone);

  let pos = 1;               // position on the track (includes clones)
  let i = 0;                 // logical role index, 0..n-1
  const wrap = (k) => ((k % n) + n) % n;

  const setPos = (p, animate) => {
    pos = p;
    if (!animate) track.style.transition = "none";
    tile.style.setProperty("--work-i", pos);
    if (!animate) {
      void track.offsetWidth; // apply the jump before re-enabling the transition
      track.style.transition = "";
    }
  };

  // If we're sitting on a clone, hop to its real twin (no animation).
  const settle = () => {
    if (pos === 0) setPos(n, false);
    else if (pos === n + 1) setPos(1, false);
  };
  track.addEventListener("transitionend", (e) => {
    if (e.target === track && e.propertyName === "transform") settle();
  });

  // Text and dots just swap their active state (they cross-fade in place).
  const render = () => {
    heads.forEach((h, k) => {
      h.classList.toggle("is-active", k === i);
      h.setAttribute("aria-hidden", k === i ? "false" : "true");
    });
    frames.forEach((f, k) => f.setAttribute("aria-hidden", k === i ? "false" : "true"));
    dots.forEach((d, k) => d.classList.toggle("is-active", k === i));
  };

  // Move one step left (-1) or right (+1).
  const step = (delta) => {
    settle(); // a fast second swipe mid-animation starts from the real frame
    setPos(pos + delta, true);
    i = wrap(pos - 1);
    render();
    // Fallback for when no transitionend fires (reduced motion, hidden tab).
    clearTimeout(step.t);
    step.t = setTimeout(settle, 600);
  };

  // Jump straight to a role (dot click).
  const goTo = (k) => {
    settle();
    i = wrap(k);
    setPos(i + 1, true);
    render();
  };

  // Pointer drag / touch swipe.
  let startX = 0, startY = 0, dx = 0, dragging = false, decided = false, pid = null;
  tile.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    startX = e.clientX; startY = e.clientY; dx = 0;
    dragging = true; decided = false; pid = e.pointerId;
  });
  tile.addEventListener("pointermove", (e) => {
    if (!dragging || e.pointerId !== pid) return;
    const mx = e.clientX - startX, my = e.clientY - startY;
    if (!decided) {
      if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
      decided = true;
      if (Math.abs(my) > Math.abs(mx)) { dragging = false; return; } // vertical: let page scroll
      settle();
      tile.setPointerCapture(pid);
      tile.classList.add("is-dragging");
    }
    dx = mx;
    tile.style.setProperty("--work-drag", dx + "px");
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    tile.classList.remove("is-dragging");
    tile.style.setProperty("--work-drag", "0px");
    const threshold = Math.min(40, tile.clientWidth * 0.15);
    if (dx <= -threshold) step(1);
    else if (dx >= threshold) step(-1);
    dx = 0;
  };
  tile.addEventListener("pointerup", end);
  tile.addEventListener("pointercancel", end);

  // Dot clicks (only fires when the press wasn't a drag).
  tile.addEventListener("click", (e) => {
    const dot = e.target.closest(".work__dot");
    if (dot) goTo(dots.indexOf(dot));
  });

  // Keyboard.
  tile.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  });

  // Trackpad two-finger horizontal swipe: one step per gesture.
  let wheelLock = false;
  tile.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 15) return;
    e.preventDefault();
    if (wheelLock) return;
    wheelLock = true;
    step(e.deltaX > 0 ? 1 : -1);
    setTimeout(() => (wheelLock = false), 600);
  }, { passive: false });

  setPos(1, false);
  render();
})();
