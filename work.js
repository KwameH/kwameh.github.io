/* Work-history carousel: swipe/drag, arrow keys, dots, trackpad swipe.
   Wraps around at both ends. Sets --work-i / --work-drag on the tile. */
(() => {
  const tile = document.querySelector(".tile--work");
  if (!tile) return;
  const heads = [...tile.querySelectorAll(".work__head")];
  const frames = [...tile.querySelectorAll(".work__frame")];
  const dots = [...tile.querySelectorAll(".work__dot")];
  const n = frames.length;
  let i = 0;

  // Only the media track moves (via --work-i); the text and dots just
  // swap their active state, so they cross-fade in place.
  const go = (next) => {
    i = ((next % n) + n) % n;
    tile.style.setProperty("--work-i", i);
    heads.forEach((h, k) => {
      h.classList.toggle("is-active", k === i);
      h.setAttribute("aria-hidden", k === i ? "false" : "true");
    });
    frames.forEach((f, k) => f.setAttribute("aria-hidden", k === i ? "false" : "true"));
    dots.forEach((d, k) => d.classList.toggle("is-active", k === i));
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
    if (dx <= -threshold) go(i + 1);
    else if (dx >= threshold) go(i - 1);
    dx = 0;
  };
  tile.addEventListener("pointerup", end);
  tile.addEventListener("pointercancel", end);

  // Dot clicks (only fires when the press wasn't a drag).
  tile.addEventListener("click", (e) => {
    const dot = e.target.closest(".work__dot");
    if (dot) go(dots.indexOf(dot));
  });

  // Keyboard.
  tile.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(i + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(i - 1); }
  });

  // Trackpad two-finger horizontal swipe: one step per gesture.
  let wheelLock = false;
  tile.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 15) return;
    e.preventDefault();
    if (wheelLock) return;
    wheelLock = true;
    go(i + (e.deltaX > 0 ? 1 : -1));
    setTimeout(() => (wheelLock = false), 600);
  }, { passive: false });

  go(0);
})();
