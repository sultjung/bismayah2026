(() => {
  const root = document.documentElement;
  const key = "bncp-appearance";
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const valid = value => ["system", "light", "dark"].includes(value) ? value : "system";
  let preference;
  try { preference = valid(localStorage.getItem(key)); } catch { preference = "system"; }
  const update = () => {
    const theme = preference === "system" ? (dark.matches ? "dark" : "light") : preference;
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === "dark" ? "#191713" : "#f7f4ed";
    document.querySelectorAll("[data-theme-control]").forEach(control => { control.value = preference; });
  };
  update();
  if (dark.addEventListener) dark.addEventListener("change", () => { if (preference === "system") update(); });
  else if (dark.addListener) dark.addListener(() => { if (preference === "system") update(); });
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) {
      preference = valid(event.newValue);
      update();
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    update();
    document.querySelectorAll("[data-theme-control]").forEach(control => {
      control.addEventListener("change", () => {
        preference = valid(control.value);
        try { localStorage.setItem(key, preference); } catch { /* preference still applies for this tab */ }
        update();
      });
    });
  }, { once: true });
})();
