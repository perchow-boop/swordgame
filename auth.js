(function () {
  // 改為 true 即恢復 Email 註冊、登入與驗證信，不必重寫下面的 Email 流程。
  const ENABLE_EMAIL_AUTH = false;
  const PLAYER_MAIL_HOST = "noemail.local";

  const client = window.swordSupabase || null;
  const listeners = [];
  const state = {
    user: null,
    profile: null,
    weapons: [],
    message: "",
    error: "",
  };
  let modal = null;
  let loginTab = false;

  function emit() {
    listeners.forEach((fn) => fn(state));
    render();
  }

  function guestOf(user, profile) {
    if (profile) return !!profile.is_guest;
    return !!(user && user.is_anonymous);
  }

  function normalizePlayerId(value) {
    return String(value || "").trim().toLowerCase();
  }

  function playerEmail(playerId) {
    return "player_" + playerId + "@" + PLAYER_MAIL_HOST;
  }

  function playerIdFromEmail(email) {
    const match = String(email || "").match(/^player_([a-z0-9_]{2,16})@noemail\.local$/);
    return match ? match[1] : "";
  }

  function assertPlayerId(playerId) {
    if (!playerId) throw new Error("請輸入玩家帳號。");
    if (!/^[a-z0-9_]+$/.test(playerId)) throw new Error("玩家帳號只可以用英文字、數字和底線。");
    if (!/[a-z0-9]/.test(playerId)) throw new Error("玩家帳號要包含英文字或數字。");
    if (playerId.length < 2 || playerId.length > 16) throw new Error("玩家帳號要 2 到 16 個字。");
  }

  function assertPassword(password) {
    if (!password || String(password).length < 6) throw new Error("密碼至少要 6 個字。");
  }

  async function loadProfile(userId) {
    const full = await client
      .from("profiles")
      .select("id, username, is_guest, coins")
      .eq("id", userId)
      .maybeSingle();
    if (!full.error) return full.data;
    if (!/coins/i.test(full.error.message || "")) throw full.error;
    const plain = await client
      .from("profiles")
      .select("id, username, is_guest")
      .eq("id", userId)
      .maybeSingle();
    if (plain.error) throw plain.error;
    return plain.data;
  }

  function setCoins(amount) {
    const coins = Number(amount);
    if (!state.profile || !Number.isFinite(coins)) return;
    state.profile.coins = coins;
    emit();
  }

  async function loadWeapons() {
    const { data, error } = await client
      .from("user_weapons")
      .select("id, current_durability, status, created_at, weapons(name, code)")
      .order("created_at");
    if (error) throw error;
    return data || [];
  }

  async function refresh() {
    if (!client) return;
    const { data } = await client.auth.getSession();
    const user = data.session ? data.session.user : null;
    if (!user) {
      state.user = null;
      state.profile = null;
      state.weapons = [];
      emit();
      return;
    }
    const profile = await loadProfile(user.id);
    let nextProfile = profile;
    if (!nextProfile) {
      const { data: repaired, error } = await client.rpc("ensure_profile");
      if (error) throw error;
      nextProfile = Array.isArray(repaired) ? repaired[0] : repaired;
    }
    const weapons = await loadWeapons();
    state.user = user;
    state.profile = nextProfile;
    state.weapons = weapons;
    state.error = "";
    hideGate();
    emit();
  }

  async function ensureSession() {
    if (!client) throw new Error("Supabase 未連線");
    const { data } = await client.auth.getSession();
    if (data.session) state.user = data.session.user;
    return data.session || null;
  }

  async function enterAsGuest() {
    if (!client) throw new Error("Supabase 未連線");
    const existing = await ensureSession();
    if (!existing) {
      const { error } = await client.auth.signInAnonymously();
      if (error) throw new Error(explain(error));
    }
    hideGate();
    await refresh();
  }

  async function boot() {
    if (!client) {
      state.error = "Supabase 未連線";
      emit();
      return;
    }
    client.auth.onAuthStateChange(() => {
      window.setTimeout(() => {
        refresh().catch((error) => {
          state.error = error.message || "帳號資料讀取失敗";
          emit();
        });
      }, 0);
    });
    try {
      const session = await ensureSession();
      if (session) {
        await refresh();
        return;
      }
      state.user = null;
      state.profile = null;
      state.weapons = [];
      state.error = "";
      emit();
      showGate();
    } catch (error) {
      state.error = error.message || "遊客登入失敗";
      emit();
    }
  }

  function isNetError(message) {
    return /failed to fetch|networkerror|network request failed|load failed|supabase 未連線|fetch/i.test(message || "");
  }

  function guestTag(user) {
    const tail = String(user && user.id ? user.id : "").replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase();
    return "遊客 " + (tail || "----");
  }

  function displayName() {
    const fromEmail = playerIdFromEmail(state.user && state.user.email);
    if (fromEmail) return fromEmail;
    if (state.profile && state.profile.username) return state.profile.username;
    return "玩家";
  }

  function renderDock(host) {
    const guest = guestOf(state.user, state.profile);
    host.replaceChildren();
    if (state.error && isNetError(state.error)) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "account-chip";
      retry.textContent = "網路未連線・點擊重試";
      retry.addEventListener("click", () => {
        state.error = "";
        emit();
        boot().catch((error) => {
          state.error = error.message || "遊客登入失敗";
          emit();
        });
      });
      host.append(retry);
      return;
    }
    if (!state.user) {
      if (state.error) {
        const title = document.createElement("p");
        title.className = "account-chip";
        title.textContent = explain({ message: state.error });
        host.append(title);
      }
      return;
    }
    if (!ENABLE_EMAIL_AUTH && guest && state.user) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "account-chip";
      button.textContent = "訪客遊玩中（保存進度）";
      button.addEventListener("click", () => openModal(false));
      host.append(button);
    } else {
      const title = document.createElement("p");
      title.className = "account-chip";
      title.textContent = state.error
        ? explain({ message: state.error })
        : (!guest && state.user
          ? displayName()
          : (state.user ? guestTag(state.user) : "正在入座…"));
      host.append(title);
    }
    if (state.profile && Number.isFinite(Number(state.profile.coins))) {
      const money = document.createElement("p");
      money.className = "account-chip";
      money.textContent = "金錢 " + state.profile.coins;
      host.append(money);
    }
    if (state.user && !/\/my-weapons\.html$/.test(location.pathname)) {
      const link = document.createElement("a");
      link.className = "account-bind";
      link.href = "my-weapons.html";
      link.textContent = "我的武器";
      host.append(link);
    }
    if (ENABLE_EMAIL_AUTH && guest && state.user) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "account-bind";
      button.textContent = "綁定帳號 / 儲存進度";
      button.addEventListener("click", () => openModal(false));
      host.append(button);
    } else if (!guest && state.user) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "account-bind account-quiet";
      button.textContent = "登出";
      button.addEventListener("click", () => {
        signOut().catch((error) => {
          state.error = error.message || "登出失敗";
          emit();
        });
      });
      host.append(button);
    }
  }

  function render() {
    document.querySelectorAll("[data-account-dock]").forEach(renderDock);
  }

  function setMessage(text) {
    const node = modal && modal.querySelector("[data-account-message]");
    if (node) node.textContent = text || "";
  }

  function showTab(useLogin) {
    loginTab = !!useLogin;
    if (!modal) return;
    modal.querySelector("[data-tab-bind]").setAttribute("aria-selected", loginTab ? "false" : "true");
    modal.querySelector("[data-tab-login]").setAttribute("aria-selected", loginTab ? "true" : "false");
    modal.querySelector("[data-panel-bind]").hidden = loginTab;
    modal.querySelector("[data-panel-login]").hidden = !loginTab;
    const warn = modal.querySelector("[data-login-warn]");
    const guest = guestOf(state.user, state.profile);
    warn.hidden = !guest;
    const ack = modal.querySelector("[data-login-ack]");
    ack.closest("label").hidden = !guest;
    setMessage("");
  }

  function openModal(useLogin) {
    if (!modal) return;
    modal.hidden = false;
    showTab(useLogin);
  }

  function closeModal() {
    if (modal) modal.hidden = true;
  }

  function attachChrome() {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeModal();
    });
    modal.querySelector("[data-account-close]").addEventListener("click", closeModal);
    modal.querySelector("[data-tab-bind]").addEventListener("click", () => showTab(false));
    modal.querySelector("[data-tab-login]").addEventListener("click", () => showTab(true));
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || modal.hidden) return;
      event.stopPropagation();
      closeModal();
    }, true);
  }

  function mountEmailModal() {
    modal.innerHTML = [
      '<div class="account-card" role="dialog" aria-modal="true" aria-labelledby="account-title">',
      '<h2 id="account-title">帳號</h2>',
      '<div class="account-tabs" role="tablist">',
      '<button type="button" data-tab-bind role="tab" aria-selected="true">綁定帳號</button>',
      '<button type="button" data-tab-login role="tab" aria-selected="false">已有帳號登入</button>',
      "</div>",
      '<form data-panel-bind>',
      '<label>Email<input type="email" name="email" autocomplete="email" required /></label>',
      '<label>密碼<input type="password" name="password" autocomplete="new-password" minlength="6" required /></label>',
      '<p>會沿用而家這個遊客的 user id。驗證信確認後，武器同耐久度仍然留喺同一個帳號。</p>',
      '<button type="submit">寄出驗證信</button>',
      "</form>",
      '<form data-panel-login hidden>',
      '<p class="account-warn" data-login-warn>而家是遊客。改登入另一個帳號後，這部機會離開遊客，未綁定的武器進度不會跟過去。</p>',
      '<label class="account-ack"><input type="checkbox" data-login-ack /> 我知道會離開而家的遊客進度</label>',
      '<label>Email<input type="email" name="email" autocomplete="username" required /></label>',
      '<label>密碼<input type="password" name="password" autocomplete="current-password" minlength="6" required /></label>',
      '<button type="submit">登入</button>',
      "</form>",
      '<p data-account-message></p>',
      '<button type="button" class="account-close" data-account-close>關閉</button>',
      "</div>",
    ].join("");
    attachChrome();
    modal.querySelector("[data-panel-bind]").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      bindAccount(form.email.value, form.password.value).catch((error) => {
        setMessage(error.message || "綁定失敗");
      });
    });
    modal.querySelector("[data-panel-login]").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const guest = guestOf(state.user, state.profile);
      const ack = modal.querySelector("[data-login-ack]").checked;
      if (guest && !ack) {
        setMessage("請先勾選，確認知道遊客進度會留在舊帳號。");
        return;
      }
      signInWithPassword(form.email.value, form.password.value).catch((error) => {
        setMessage(error.message || "登入失敗");
      });
    });
  }

  function mountPlayerModal() {
    modal.innerHTML = [
      '<div class="account-card" role="dialog" aria-modal="true" aria-labelledby="account-title">',
      '<h2 id="account-title">保存進度</h2>',
      '<p class="account-warn">請自行記下或截圖保存帳號與密碼；本遊戲不收集 Email，忘記密碼將無法透過信箱找回。</p>',
      '<div class="account-tabs" role="tablist">',
      '<button type="button" data-tab-bind role="tab" aria-selected="true">保存進度</button>',
      '<button type="button" data-tab-login role="tab" aria-selected="false">繼承進度</button>',
      "</div>",
      '<form data-panel-bind>',
      '<label>玩家帳號<input name="player" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="16" required /></label>',
      '<label>密碼<input type="password" name="password" autocomplete="new-password" minlength="6" required /></label>',
      '<button type="submit">保存到這個帳號</button>',
      "</form>",
      '<form data-panel-login hidden>',
      '<p class="account-warn" data-login-warn>在這部機取回另一個帳號後，目前這位訪客的武器會留在訪客帳號，不會跟過去。</p>',
      '<label class="account-ack"><input type="checkbox" data-login-ack /> 我知道目前的訪客進度會留在原處</label>',
      '<label>玩家帳號<input name="player" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="16" required /></label>',
      '<label>密碼<input type="password" name="password" autocomplete="current-password" minlength="6" required /></label>',
      '<button type="submit">取回進度</button>',
      "</form>",
      '<p data-account-message></p>',
      '<button type="button" class="account-close" data-account-close>關閉</button>',
      "</div>",
    ].join("");
    attachChrome();
    modal.querySelector("[data-panel-bind]").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      bindPlayerAccount(form.player.value, form.password.value).catch((error) => {
        setMessage(error.message || "暫時無法保存進度，請稍後再試。");
      });
    });
    modal.querySelector("[data-panel-login]").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const guest = guestOf(state.user, state.profile);
      const ack = modal.querySelector("[data-login-ack]").checked;
      if (guest && !ack) {
        setMessage("請先勾選，確認知道目前的訪客進度會留在原處。");
        return;
      }
      signInPlayer(form.player.value, form.password.value).catch((error) => {
        setMessage(error.message || "暫時無法取回進度，請稍後再試。");
      });
    });
  }

  function mountModal() {
    if (document.getElementById("account-modal")) {
      modal = document.getElementById("account-modal");
      return;
    }
    modal = document.createElement("div");
    modal.id = "account-modal";
    modal.className = "account-modal";
    modal.hidden = true;
    document.body.append(modal);
    if (ENABLE_EMAIL_AUTH) mountEmailModal();
    else mountPlayerModal();
  }

  function explain(error) {
    const message = error && error.message ? error.message : "";
    if (/failed to fetch|networkerror|network request failed|load failed|fetch/i.test(message)) return "網路未連線，請稍後再試。";
    if (/schema cache|could not find the table|could not find the function|confirm_noemail/i.test(message)) return "保存進度尚未開通。請先在 Supabase 執行 profiles.sql。";
    if (/anonymous/i.test(message)) return "目前無法以訪客進入，請稍後再試。";
    if (/invalid login|invalid_credentials/i.test(message)) return ENABLE_EMAIL_AUTH ? "Email 或密碼不正確。" : "帳號或密碼不正確。";
    if (/already registered|already been registered|email_exists|user already exists/i.test(message)) {
      return ENABLE_EMAIL_AUTH ? "這個 Email 已經有帳號。請改用「已有帳號登入」。" : "這個玩家帳號已被使用，請換一個，或改用繼承進度。";
    }
    if (/password/i.test(message) && /least|short|weak|6/.test(message)) return "密碼至少要 6 個字。";
    if (/rate limit|too many/i.test(message)) return "試太多次，請稍後再試。";
    if (/[\u4e00-\u9fff]/.test(message)) return message;
    return "暫時無法完成，請稍後再試。";
  }

  async function bindAccount(email, password, options) {
    if (!client) throw new Error("Supabase 未連線");
    const cleanEmail = String(email || "").trim();
    const cleanPassword = String(password || "");
    if (!cleanEmail || cleanPassword.length < 6) throw new Error("請填 Email，密碼至少 6 個字。");
    if (!state.user || !state.user.is_anonymous) throw new Error("而家這個帳號不是遊客，不用再綁定。");
    const { error } = await client.auth.updateUser({ email: cleanEmail, password: cleanPassword });
    if (error) throw new Error(explain(error));
    if (options && options.quiet) return;
    state.message = "驗證信已寄出。打開信裡的連結後，這個帳號就會鎖定，武器仍然留在同一個 user id。";
    state.error = "";
    setMessage(state.message);
    emit();
  }

  async function signInWithPassword(email, password, options) {
    if (!client) throw new Error("Supabase 未連線");
    const cleanEmail = String(email || "").trim();
    const cleanPassword = String(password || "");
    if (!cleanEmail || cleanPassword.length < 6) throw new Error("請填 Email，密碼至少 6 個字。");
    const { error } = await client.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPassword,
    });
    if (error) throw new Error(explain(error));
    state.message = options && options.done ? options.done : "已登入鎖定帳號。";
    state.error = "";
    closeModal();
    await refresh();
  }

  async function bindPlayerAccount(rawId, password) {
    const playerId = normalizePlayerId(rawId);
    assertPlayerId(playerId);
    assertPassword(password);
    await bindAccount(playerEmail(playerId), password, { quiet: true });
    const { error: nameError } = await client
      .from("profiles")
      .update({ username: playerId })
      .eq("id", state.user.id);
    if (nameError && !/23505|duplicate|unique/i.test((nameError.code || "") + (nameError.message || ""))) {
      throw new Error(explain(nameError));
    }
    const { error: confirmError } = await client.rpc("confirm_noemail_account");
    if (confirmError) throw new Error(explain(confirmError));
    await client.auth.refreshSession();
    state.message = "進度已保存。請記下玩家帳號和密碼。";
    state.error = "";
    setMessage(state.message);
    closeModal();
    await refresh();
  }

  async function signInPlayer(rawId, password) {
    const playerId = normalizePlayerId(rawId);
    assertPlayerId(playerId);
    assertPassword(password);
    await signInWithPassword(playerEmail(playerId), password, { done: "已取回這個玩家帳號的進度。" });
  }

  async function createPlayerAccount(rawId, password) {
    const playerId = normalizePlayerId(rawId);
    assertPlayerId(playerId);
    assertPassword(password);
    const email = playerEmail(playerId);
    const { data, error } = await client.auth.signUp({ email: email, password: password });
    if (error) throw new Error(explain(error));
    let session = data.session;
    if (!session) {
      const signed = await client.auth.signInWithPassword({ email: email, password: password });
      if (signed.error) throw new Error("帳號已建立，但還未能入座。請改用「進入」，或稍後再試。");
      session = signed.data.session;
    }
    state.user = session.user;
    await client.from("profiles").update({ username: playerId }).eq("id", session.user.id);
    const { error: confirmError } = await client.rpc("confirm_noemail_account");
    if (confirmError) throw new Error(explain(confirmError));
    await client.auth.refreshSession();
    await refresh();
  }

  async function signOut() {
    if (!client) throw new Error("Supabase 未連線");
    const { error } = await client.auth.signOut();
    if (error) throw error;
    state.user = null;
    state.profile = null;
    state.weapons = [];
    state.message = "";
    state.error = "";
    emit();
    showGate();
  }

  let gate = null;

  function setEntryMessage(text) {
    const node = gate && gate.querySelector("[data-entry-message]");
    if (node) node.textContent = text || "";
  }

  function showEntryHome() {
    if (!gate) return;
    gate.querySelector("[data-entry-home]").hidden = false;
    gate.querySelector("[data-entry-login-form]").hidden = true;
    gate.querySelector("[data-entry-create-form]").hidden = true;
    setEntryMessage("");
  }

  function showGate() {
    if (!gate || state.user) return;
    showEntryHome();
    gate.hidden = false;
  }

  function hideGate() {
    if (gate) gate.hidden = true;
  }

  function mountGate() {
    gate = document.createElement("div");
    gate.id = "entry-gate";
    gate.className = "entry-gate";
    gate.hidden = true;
    const accountLabel = ENABLE_EMAIL_AUTH ? "Email" : "玩家帳號";
    const accountType = ENABLE_EMAIL_AUTH ? "email" : "text";
    const accountMax = ENABLE_EMAIL_AUTH ? "" : ' maxlength="16"';
    const createWarn = ENABLE_EMAIL_AUTH ? "" : '<p class="account-warn">請自行記下或截圖保存帳號與密碼；本遊戲不收集 Email，忘記密碼將無法透過信箱找回。</p>';
    gate.innerHTML = [
      '<div class="account-card entry-card" role="dialog" aria-modal="true" aria-labelledby="entry-title">',
      '<p class="entry-kicker">吉利文具士多</p>',
      '<h2 id="entry-title">膠劍決戰</h2>',
      '<p>揀一種方式入座。未揀之前不會建立遊客資料。</p>',
      '<div class="entry-choices" data-entry-home>',
      '<button type="button" data-entry-guest>遊客</button>',
      '<button type="button" class="entry-login" data-entry-login>進入</button>',
      '<button type="button" class="entry-create" data-entry-create>建立帳號</button>',
      "</div>",
      '<form data-entry-login-form hidden>',
      "<label>" + accountLabel + '<input name="player" type="' + accountType + '" autocomplete="username" autocapitalize="off" spellcheck="false"' + accountMax + ' required /></label>',
      '<label>密碼<input type="password" name="password" autocomplete="current-password" minlength="6" required /></label>',
      '<button type="submit" class="entry-login">進入</button>',
      '<button type="button" class="entry-back" data-entry-back>返回</button>',
      "</form>",
      '<form data-entry-create-form hidden>',
      createWarn,
      "<label>" + accountLabel + '<input name="player" type="' + accountType + '" autocomplete="username" autocapitalize="off" spellcheck="false"' + accountMax + ' required /></label>',
      '<label>密碼<input type="password" name="password" autocomplete="new-password" minlength="6" required /></label>',
      '<button type="submit" class="entry-create">建立帳號</button>',
      '<button type="button" class="entry-back" data-entry-back>返回</button>',
      "</form>",
      '<p data-entry-message></p>',
      "</div>",
    ].join("");
    document.body.append(gate);
    gate.querySelector("[data-entry-guest]").addEventListener("click", () => {
      const button = gate.querySelector("[data-entry-guest]");
      button.disabled = true;
      enterAsGuest().catch((error) => {
        button.disabled = false;
        setEntryMessage(error.message || "目前無法以訪客進入，請稍後再試。");
      });
    });
    gate.querySelector("[data-entry-login]").addEventListener("click", () => {
      gate.querySelector("[data-entry-home]").hidden = true;
      gate.querySelector("[data-entry-login-form]").hidden = false;
      setEntryMessage("");
    });
    gate.querySelector("[data-entry-create]").addEventListener("click", () => {
      gate.querySelector("[data-entry-home]").hidden = true;
      gate.querySelector("[data-entry-create-form]").hidden = false;
      setEntryMessage("");
    });
    gate.querySelectorAll("[data-entry-back]").forEach((button) => {
      button.addEventListener("click", showEntryHome);
    });
    gate.querySelector("[data-entry-login-form]").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector("[type=submit]");
      submit.disabled = true;
      const task = ENABLE_EMAIL_AUTH
        ? signInWithPassword(form.player.value, form.password.value)
        : signInPlayer(form.player.value, form.password.value);
      task.catch((error) => {
        setEntryMessage(error.message || "暫時無法進入，請稍後再試。");
      }).finally(() => {
        submit.disabled = false;
      });
    });
    gate.querySelector("[data-entry-create-form]").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector("[type=submit]");
      submit.disabled = true;
      const task = ENABLE_EMAIL_AUTH
        ? client.auth.signUp({ email: String(form.player.value || "").trim(), password: form.password.value }).then(({ error }) => {
          if (error) throw new Error(explain(error));
          setEntryMessage("驗證信已寄出。打開信裡的連結後，再用「進入」登入。");
        })
        : createPlayerAccount(form.player.value, form.password.value);
      task.catch((error) => {
        setEntryMessage(error.message || "暫時無法建立帳號，請稍後再試。");
      }).finally(() => {
        submit.disabled = false;
      });
    });
  }

  mountModal();
  mountGate();
  const ready = boot();
  window.ENABLE_EMAIL_AUTH = ENABLE_EMAIL_AUTH;
  window.swordAuth = {
    ready: ready,
    emailAuth: ENABLE_EMAIL_AUTH,
    ensureSession: ensureSession,
    enterAsGuest: enterAsGuest,
    bindAccount: bindAccount,
    signInWithPassword: signInWithPassword,
    bindPlayerAccount: bindPlayerAccount,
    signInPlayer: signInPlayer,
    setCoins: setCoins,
    signOut: signOut,
    getState: function () { return state; },
    onChange: function (fn) { listeners.push(fn); },
    open: function () { openModal(false); },
  };
})();
