(function () {
  let db = null;

  function database() {
    if (!db && window.swordSupabase) db = window.swordSupabase;
    return db;
  }

  function durabilityOf(weapon) {
    if (typeof weapon.currentDurability === "number") return weapon.currentDurability;
    if (typeof weapon.current_durability === "number") return weapon.current_durability;
    return null;
  }

  function canDeployWeapon(weapon) {
    if (!weapon) return false;
    const tracked = weapon.status != null || durabilityOf(weapon) != null;
    if (!tracked) return true;
    if (weapon.status === "broken") return false;
    const left = durabilityOf(weapon);
    return !(typeof left === "number" && left <= 0);
  }

  function unwrapRow(data) {
    if (Array.isArray(data)) return data[0] || null;
    return data;
  }

  async function deductWeaponDurability(userWeaponId) {
    if (!database()) throw new Error("Supabase 未連線");
    if (!userWeaponId) throw new Error("缺少 userWeaponId");
    const { data, error } = await database().rpc("deduct_weapon_durability", { user_weapon_id: userWeaponId });
    if (error) throw error;
    const row = unwrapRow(data);
    if (!row || !row.id) throw new Error("扣耐久失敗");
    return row;
  }

  async function settleMatchDurability(userWeaponIds) {
    const seen = {};
    const rows = [];
    let authError = null;
    for (const id of userWeaponIds) {
      if (!id || seen[id]) continue;
      seen[id] = true;
      try {
        rows.push(await deductWeaponDurability(id));
      } catch (error) {
        const message = error && error.message ? error.message : "";
        if (message.indexOf("not authenticated") !== -1) authError = error;
      }
    }
    if (authError && !rows.length) throw authError;
    return rows;
  }

  async function grantWeapon(code) {
    if (!database()) throw new Error("Supabase 未連線");
    if (!code) throw new Error("缺少武器");
    const { data, error } = await database().rpc("grant_drawn_weapon", { weapon_code: code });
    if (error) throw error;
    const row = unwrapRow(data);
    if (!row || !row.id) throw new Error("武器未能入冊");
    return row;
  }

  async function loadOwnedWeapons() {
    if (!database()) return [];
    const { data, error } = await database().from("user_weapons").select("id, current_durability, status, custom_name, weapons(name, code)");
    if (error) throw error;
    return data || [];
  }

  window.WeaponDurability = {
    bind: function (client) { db = client; },
    canDeployWeapon: canDeployWeapon,
    deductWeaponDurability: deductWeaponDurability,
    grantWeapon: grantWeapon,
    settleMatchDurability: settleMatchDurability,
    loadOwnedWeapons: loadOwnedWeapons,
  };
})();
