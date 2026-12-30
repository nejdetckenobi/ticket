(function () {
  function applyTicketTokenTheme(darkMode) {
    document.documentElement.classList.toggle("dark", Boolean(darkMode));

    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.content = darkMode ? "#10131b" : "#eceff5";
    }
  }

  window.applyTicketTokenTheme = applyTicketTokenTheme;

  try {
    const settings = JSON.parse(
      localStorage.getItem("invitation_settings") || "{}"
    );
    applyTicketTokenTheme(Boolean(settings.darkMode));
  } catch {
    applyTicketTokenTheme(false);
  }
})();
