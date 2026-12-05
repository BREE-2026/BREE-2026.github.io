/* Guideline tutorial: collapsible reading rail and foldable modules. */
(function () {
  "use strict";

  var body = document.body;

  /* ---------- collapsible left reading rail ---------- */
  var tocToggle = document.querySelector(".page-toc__toggle");
  if (tocToggle) {
    tocToggle.addEventListener("click", function () {
      var collapsed = body.classList.toggle("toc-collapsed");
      tocToggle.setAttribute("aria-expanded", String(!collapsed));
    });
  }

  /* ---------- collapsible sub-sections inside the reading rail ---------- */
  var tocGroups = Array.prototype.slice.call(document.querySelectorAll(".page-toc__group"));

  function setGroupOpen(group, open) {
    if (!group) return;
    var btn = group.querySelector(".page-toc__sub-toggle");
    var sub = group.querySelector(".page-toc__sub");
    if (!btn || !sub) return;
    btn.setAttribute("aria-expanded", String(open));
    if (open) sub.removeAttribute("hidden");
    else sub.setAttribute("hidden", "");
  }

  tocGroups.forEach(function (group) {
    var btn = group.querySelector(".page-toc__sub-toggle");
    if (!btn) return;
    btn.addEventListener("click", function () {
      setGroupOpen(group, btn.getAttribute("aria-expanded") !== "true");
    });
  });

  /* Reveal the sub-list of the chapter that owns a jump target. */
  function openGroupForTarget(target) {
    var section = target && target.closest ? target.closest(".handbook-chapter") : null;
    if (!section || !section.id) return;
    var link = document.querySelector('.page-toc a[href="#' + section.id + '"]');
    if (link) setGroupOpen(link.closest(".page-toc__group"), true);
  }

  /* Follow the chapter in view and reveal its sub-list; never close groups automatically. */
  var lastActiveLink = null;
  function syncActiveGroup() {
    var link = document.querySelector(".page-toc a.active");
    if (!link || link === lastActiveLink) return;
    lastActiveLink = link;
    setGroupOpen(link.closest(".page-toc__group"), true);
  }

  var groupTicking = false;
  window.addEventListener("scroll", function () {
    if (groupTicking) return;
    groupTicking = true;
    window.requestAnimationFrame(function () {
      syncActiveGroup();
      groupTicking = false;
    });
  }, { passive: true });

  syncActiveGroup();

  /* ---------- expand / collapse every module ---------- */
  function folds() {
    return Array.prototype.slice.call(document.querySelectorAll(".handbook details.hb-fold"));
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-fold-action]"), function (btn) {
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("data-fold-action") === "expand";
      folds().forEach(function (fold) { fold.open = open; });
    });
  });

  /* ---------- keep deep links working inside collapsed modules ---------- */
  function reveal(id) {
    var target = id && document.getElementById(id);
    if (!target) return null;
    var fold = target.closest("details.hb-fold");
    while (fold) {
      fold.open = true;
      fold = fold.parentElement && fold.parentElement.closest("details.hb-fold");
    }
    return target;
  }

  function scrollToHash() {
    var id = decodeURIComponent((window.location.hash || "").replace(/^#/, ""));
    if (!id) return;
    var target = reveal(id);
    if (!target) return;
    target.scrollIntoView({ block: "start", behavior: "instant" });
    openGroupForTarget(target);
  }

  window.addEventListener("hashchange", scrollToHash);

  /* Open a chapter's sub-list as soon as its link is used. */
  var tocNav = document.getElementById("page-toc-nav");
  if (tocNav) {
    tocNav.addEventListener("click", function (event) {
      var link = event.target.closest ? event.target.closest("a[data-toc-link]") : null;
      if (link) setGroupOpen(link.closest(".page-toc__group"), true);
    });
  }

  /* In-page links: open any collapsed module first, then jump instantly. */
  document.addEventListener("click", function (event) {
    var link = event.target.closest ? event.target.closest('.handbook a[href^="#"]') : null;
    if (!link || link.hasAttribute("data-toc-link")) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var id = decodeURIComponent(link.getAttribute("href").slice(1));
    var target = id && document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    reveal(id);
    window.history.replaceState(null, "", "#" + id);
    target.scrollIntoView({ block: "start", behavior: "instant" });
    openGroupForTarget(target);
  });

  if (window.location.hash) window.setTimeout(scrollToHash, 0);
})();
