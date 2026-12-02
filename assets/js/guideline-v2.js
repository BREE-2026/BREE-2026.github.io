(() => {
  const contents = document.querySelector(".handbook-contents");
  const track = contents.querySelector("ol");
  const chapters = Array.from(contents.querySelectorAll("[data-chapter]"), (button) => ({
    button,
    section: document.getElementById(button.dataset.chapter),
  }));

  contents.hidden = false;

  let current;
  function updateContents() {
    const top = parseFloat(getComputedStyle(chapters[0].section).scrollMarginTop) + 2;
    const viewport = document.scrollingElement;
    let next = chapters[0];
    for (const chapter of chapters) {
      if (chapter.section.getBoundingClientRect().top > top) break;
      next = chapter;
    }
    if (viewport.scrollTop > 0 && viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1) {
      next = chapters[chapters.length - 1];
    }
    if (next === current) return;
    current?.button.removeAttribute("aria-current");
    next.button.setAttribute("aria-current", "location");
    current = next;

    if (track.scrollWidth > track.clientWidth) {
      const trackBounds = track.getBoundingClientRect();
      const button = next.button.getBoundingClientRect();
      if (button.left < trackBounds.left) track.scrollLeft += button.left - trackBounds.left;
      else if (button.right > trackBounds.right) track.scrollLeft += button.right - trackBounds.right;
    }
  }

  for (const { button, section } of chapters) {
    button.addEventListener("click", () => {
      section.scrollIntoView({ behavior: "instant", block: "start" });
      section.querySelector("h2").focus({ preventScroll: true });
    });
  }

  window.addEventListener("scroll", updateContents, { passive: true });
  window.addEventListener("resize", updateContents);
  updateContents();
})();
