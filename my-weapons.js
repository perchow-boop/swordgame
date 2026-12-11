(function () {
  const note = document.getElementById("owned-note");
  const list = document.getElementById("owned-list");
  const pictures = {};
  if (window.WeaponStore) {
    window.WeaponStore.load().forEach((item) => {
      if (item && item.id) pictures[item.id] = item;
    });
  }

  function say(message) {
    note.textContent = message;
  }

  function num(value, digits) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return number.toFixed(digits);
  }

  function comText(x, y) {
    const dx = Number(x) || 0;
    const dy = Number(y) || 0;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return "貼近幾何中心";
    return (dx >= 0 ? "偏刃 " : "偏柄 ") + Math.round(dist) + " px";
  }

  function when(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString("zh-HK", { hour12: false });
  }

  let ownedRows = [];
  let selling = false;

  function explain(message) {
    if (/too long/i.test(message || "")) return "名稱最多 12 個字。";
    if (/keep three|至少要留下 3 把/i.test(message || "")) return "至少要留下 3 把可用武器。";
    if (/不能出售/.test(message || "")) return "這把武器不能出售。";
    if (/unavailable/i.test(message || "")) return "已損壞的武器不能改名。";
    if (/custom_name|rename_user_weapon/i.test(message || "")) return "請先在 Supabase 執行 rename_weapon.sql。";
    if (/sell_weapon|coins|price/i.test(message || "") && /schema cache|could not find|does not exist/i.test(message || "")) return "請先在 Supabase 執行 sell_weapon.sql。";
    if (/schema cache|could not find the table/i.test(message || "")) return "尚未建立武器冊。請先在 Supabase 執行 profiles.sql。";
    if (/failed to fetch|network/i.test(message || "")) return "網路未連線，請稍後再試。";
    return message || "武器冊讀取失敗。";
  }

  function usableWeapon(item) {
    return item && item.status !== "broken" && Number(item.current_durability) >= 1;
  }

  function usableLeft() {
    return ownedRows.filter(usableWeapon).length;
  }

  function row(label, value) {
    const line = document.createElement("div");
    const name = document.createElement("dt");
    const data = document.createElement("dd");
    name.textContent = label;
    data.textContent = value;
    line.append(name, data);
    return line;
  }

  function displayName(custom, kind) {
    const nick = custom && String(custom).trim();
    const base = kind || "武器";
    if (!nick) return base;
    return nick + " (" + base + ")";
  }

  function card(item) {
    const weapon = item.weapons || {};
    const code = weapon.code || "";
    const local = pictures[code] || {};
    const broken = item.status === "broken" || Number(item.current_durability) <= 0;
    const article = document.createElement("article");
    article.className = "owned-card" + (broken ? " is-broken" : "");

    const photo = document.createElement("img");
    photo.alt = "";
    if (local.image) photo.src = local.image;
    else photo.hidden = true;

    const title = document.createElement("h2");
    const kind = weapon.name || local.name || "武器";
    title.textContent = displayName(item.custom_name, kind);
    title.title = title.textContent;

    const state = document.createElement("p");
    state.className = "owned-state";
    state.textContent = broken ? "已損壞，不能出戰" : "可出戰";

    const stats = document.createElement("dl");
    stats.className = "owned-stats";
    const base = Number(weapon.base_friction);
    const grip = Number(weapon.grip_friction);
    const blade = Number(weapon.blade_friction);
    const edge = Number(weapon.edge_friction);
    [
      ["耐久", num(item.current_durability, 0) + " / " + num(weapon.max_durability, 0)],
      ["獲得時間", when(item.created_at)],
      ["重量星級", num(weapon.weight, 0) + " / 5"],
      ["劍身質量", num(weapon.mass, 1)],
      ["基準摩擦", num(weapon.base_friction, 2)],
      ["繪製比例", num(weapon.scale, 2)],
      ["柄摩擦", Number.isFinite(base * grip) ? num(base * grip, 2) : "—"],
      ["柄彈力", num(weapon.grip_bounce, 2)],
      ["刃摩擦", Number.isFinite(base * blade) ? num(base * blade, 2) : "—"],
      ["刃彈力", num(weapon.blade_bounce, 2)],
      ["薄刃摩擦", Number.isFinite(base * edge) ? num(base * edge, 2) : "—"],
      ["薄刃彈力", num(weapon.edge_bounce, 2)],
      ["重心", comText(weapon.com_x, weapon.com_y)],
    ].forEach((pair) => stats.append(row(pair[0], pair[1])));

    article.append(photo, title, state, stats, sellBox(item));
    if (local.trait) {
      const trait = document.createElement("p");
      trait.className = "owned-trait";
      trait.textContent = local.trait;
      article.append(trait);
    }
    if (!broken) article.append(renameBox(item, article));
    return article;
  }

  function sellBox(item) {
    const weapon = item.weapons || {};
    const price = Number(weapon.price);
    const known = Number.isFinite(price);
    const blocked = usableWeapon(item) && usableLeft() <= 3;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "owned-sell";
    if (selling) {
      button.disabled = true;
      button.textContent = "出售中…";
    } else if (!known) {
      button.disabled = true;
      button.textContent = "未能讀到售價";
    } else if (blocked) {
      button.disabled = true;
      button.textContent = "出售 " + price;
      button.title = "至少要留下 3 把可用武器";
    } else {
      button.textContent = "出售 " + price;
    }
    button.addEventListener("click", () => sellItem(item, button));
    return button;
  }

  async function sellItem(item, button) {
    if (selling) return;
    const weapon = item.weapons || {};
    const price = Number(weapon.price);
    const kind = weapon.name || "武器";
    const name = displayName(item.custom_name, kind);
    if (!Number.isFinite(price)) return;
    const agreed = window.confirm("確定出售「" + name + "」？可獲得 " + price + "。賣出後不能復原。至少要留下 3 把可用武器。");
    if (!agreed) return;
    const client = window.swordSupabase;
    if (!client) {
      say("Supabase 未連線。");
      return;
    }
    selling = true;
    button.disabled = true;
    button.textContent = "出售中…";
    const { data, error } = await client.rpc("sell_weapon", { p_weapon_id: item.id });
    selling = false;
    if (error) {
      paintOwned();
      say(explain(error.message));
      return;
    }
    const balance = Array.isArray(data) ? data[0] : data;
    ownedRows = ownedRows.filter((row) => row.id !== item.id);
    if (window.swordAuth && window.swordAuth.setCoins) window.swordAuth.setCoins(balance);
    paintOwned();
    say("已出售「" + name + "」。金錢 " + balance + "。");
  }

  function renameBox(item, article) {
    const open = document.createElement("button");
    open.type = "button";
    open.className = "owned-rename";
    open.textContent = "改名";
    const form = document.createElement("form");
    form.className = "owned-rename-form";
    form.hidden = true;
    const input = document.createElement("input");
    input.maxLength = 12;
    input.value = item.custom_name || "";
    input.placeholder = "最多 12 個字，留空即恢復預設";
    input.setAttribute("aria-label", "自訂武器名稱");
    const save = document.createElement("button");
    save.type = "submit";
    save.textContent = "儲存";
    const reset = document.createElement("button");
    reset.type = "button";
    reset.textContent = "恢復預設名稱";
    const msg = document.createElement("p");
    msg.className = "owned-msg";
    form.append(input, save, reset, msg);
    open.addEventListener("click", () => {
      form.hidden = false;
      input.focus();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      saveName(item, input.value, article, msg);
    });
    reset.addEventListener("click", () => {
      input.value = "";
      saveName(item, "", article, msg);
    });
    const wrap = document.createElement("div");
    wrap.append(open, form);
    return wrap;
  }

  async function saveName(item, nextName, article, msg) {
    const client = window.swordSupabase;
    if (!client) {
      msg.textContent = "Supabase 未連線。";
      return;
    }
    msg.textContent = "正在儲存…";
    const { data, error } = await client.rpc("rename_user_weapon", {
      user_weapon_id: item.id,
      next_name: nextName,
    });
    if (error) {
      msg.textContent = explain(error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.id) {
      msg.textContent = "改名失敗。";
      return;
    }
    const merged = Object.assign({}, item, row);
    const index = ownedRows.findIndex((row) => row.id === item.id);
    if (index >= 0) ownedRows[index] = Object.assign({}, ownedRows[index], merged);
    article.replaceWith(card(merged));
    say(merged.custom_name ? "名稱已更新。" : "已恢復預設名稱。");
  }

  async function show() {
    const ready = window.swordAuth && window.swordAuth.ready;
    if (ready) await ready;
    const client = window.swordSupabase;
    if (!client) {
      say("Supabase 未連線。");
      return;
    }
    const { data, error } = await client
      .from("user_weapons")
      .select("id, custom_name, current_durability, status, created_at, weapons(name, code, price, max_durability, mass, weight, base_friction, scale, grip_friction, grip_bounce, blade_friction, blade_bounce, edge_friction, edge_bounce, com_x, com_y)")
      .order("created_at");
    if (error) {
      say(explain(error.message));
      return;
    }
    ownedRows = data || [];
    paintOwned();
  }

  function paintOwned() {
    list.replaceChildren();
    ownedRows.forEach((item) => list.append(card(item)));
    if (!ownedRows.length) say("武器冊還是空的。");
    else say("共 " + ownedRows.length + " 把。可用 " + usableLeft() + " 把。至少要留下 3 把可用武器。");
  }

  show().catch((error) => say(explain(error && error.message)));
})();
