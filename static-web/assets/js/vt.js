/* ===== 页面切换：淡出淡入 + 侧栏状态保持 =====
   跨文档跳转的淡出淡入由 site.css 的 @view-transition 负责（旧页淡出、新页淡入）；
   这里只做两件事：
   1) 浏览器不支持 View Transitions 时加 .no-vt，用内容区短淡入兜底；
   2) 记录/恢复侧栏滚动位置，切页后侧栏不跳动。 */
(function () {
  "use strict";

  var SCROLL_KEY = "edu.navScroll";

  // 1) 能力检测：不支持时走 CSS 兜底动画
  try {
    var supported = !!(window.CSS && CSS.supports && CSS.supports("view-transition-name", "none"));
    if (!supported) document.documentElement.classList.add("no-vt");
  } catch (e) {
    document.documentElement.classList.add("no-vt");
  }

  // 2) 侧栏滚动位置保持
  function navEl() { return document.querySelector(".sidebar .nav"); }
  function saveScroll() {
    var nav = navEl();
    if (!nav) return;
    try { sessionStorage.setItem(SCROLL_KEY, String(nav.scrollTop || 0)); } catch (e) {}
  }
  function restoreScroll() {
    var nav = navEl();
    if (!nav) return;
    var v = 0;
    try { v = parseInt(sessionStorage.getItem(SCROLL_KEY) || "0", 10) || 0; } catch (e) { v = 0; }
    if (v > 0) nav.scrollTop = v;
  }

  window.addEventListener("pagehide", saveScroll);
  window.addEventListener("beforeunload", saveScroll);
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (!href || href.charAt(0) === "#") return;
    saveScroll();
  }, true);

  restoreScroll();
  window.addEventListener("load", restoreScroll);
})();
