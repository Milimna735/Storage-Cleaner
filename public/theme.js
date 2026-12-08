// Runs before the page draws, so the saved light or dark choice shows with no flash.
(function () {
  var t = "dark";
  try { var s = localStorage.getItem("sc-theme"); if (s === "light" || s === "dark") t = s; } catch (e) {}
  document.documentElement.setAttribute("data-theme", t);
})();
