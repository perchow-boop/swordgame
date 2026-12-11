(function () {
  const GAP = 30000;
  let hasUpdate = false;
  let lastCheck = 0;
  let banner = null;

  try {
    hasUpdate = sessionStorage.getItem("sword-has-update") === "1";
  } catch (error) {}

  function inBattle() {
    return document.body.classList.contains("play-body") && document.body.dataset.match === "live";
  }

  function remember(update) {
    hasUpdate = update;
    try {
      if (update) sessionStorage.setItem("sword-has-update", "1");
      else sessionStorage.removeItem("sword-has-update");
    } catch (error) {}
  }

  function showBanner() {
    if (!hasUpdate || inBattle()) {
      if (banner) banner.hidden = true;
      return;
    }
    if (!banner) {
      banner = document.createElement("aside");
      banner.className = "version-banner";
      const text = document.createElement("p");
      text.textContent = "遊戲已推出新版本，點擊立即更新以體驗最新內容！";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "立即更新";
      button.addEventListener("click", () => window.location.reload());
      banner.append(text, button);
      document.body.append(banner);
    }
    banner.hidden = false;
  }

  async function check() {
    lastCheck = Date.now();
    try {
      const response = await fetch("version.json?t=" + lastCheck, { cache: "no-store" });
      if (!response.ok) return hasUpdate;
      const data = await response.json();
      const remote = data && data.version ? String(data.version) : "";
      if (!remote) return hasUpdate;
      remember(remote !== String(window.APP_VERSION || ""));
    } catch (error) {}
    showBanner();
    return hasUpdate;
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastCheck < GAP) {
      showBanner();
      return;
    }
    check();
  });

  new MutationObserver(showBanner).observe(document.body, {
    attributes: true,
    attributeFilter: ["data-match"],
  });

  window.SwordVersion = {
    get hasUpdate() { return hasUpdate; },
    version: function () { return String(window.APP_VERSION || ""); },
    check: check,
    onSettle: function () { return check(); },
  };

  check();
})();
