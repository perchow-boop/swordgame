(function () {
  const KEY = "sword-weapons-v1";

  const DEFAULTS = [
    {
      id: "snake",
      name: "蛇劍",
      image: "weaponsdatabase/01snakesword.webp",
      mass: 7.4,
      friction: 0.48,
      scale: 1,
      price: "$7.0",
      tint: "#e10600",
      value: 5,
      weight: 3,
      grip: 3,
      trait: "身輕又滑，擦過就轉彎，適合刁鑽角度。",
    },
    {
      id: "axe",
      name: "戰斧",
      image: "weaponsdatabase/02axe.webp",
      mass: 14,
      friction: 0.88,
      scale: 1,
      price: "$6.0",
      tint: "#1f6feb",
      value: 4,
      weight: 5,
      grip: 4,
      trait: "斧頭重，貼住枱就好難推走。",
    },
    {
      id: "ji",
      name: "卜字戟",
      image: "weaponsdatabase/03halberd.webp",
      mass: 16,
      friction: 0.72,
      scale: 1,
      price: "$10.0",
      tint: "#ff6a1a",
      value: 5,
      weight: 4,
      grip: 4,
      statsRev: 3,
      trait: "戟頭分叉，擦中就帶埋對手轉。",
    },
    {
      id: "bident",
      name: "雙叉",
      image: "weaponsdatabase/04bident.webp",
      mass: 11,
      friction: 0.66,
      scale: 1,
      price: "$5.5",
      tint: "#f0a020",
      value: 3,
      weight: 3,
      grip: 3,
      trait: "叉頭開揚，刮到就帶住對手。",
    },
    {
      id: "jian",
      name: "長劍",
      image: "weaponsdatabase/05sword.webp",
      mass: 6.2,
      friction: 0.4,
      scale: 0.96,
      price: "$4.5",
      tint: "#e10600",
      value: 2,
      weight: 2,
      grip: 2,
      trait: "彈射速度極快，適合快攻。",
    },
    {
      id: "spear",
      name: "長矛",
      image: "weaponsdatabase/06spear.webp",
      mass: 9,
      friction: 0.52,
      scale: 1,
      price: "$4.0",
      tint: "#f48fb1",
      value: 3,
      weight: 3,
      grip: 2,
      trait: "矛尖長，適合從遠距離頂過去。",
    },
    {
      id: "rapier",
      name: "細劍",
      image: "weaponsdatabase/07rapier.webp",
      mass: 5.4,
      friction: 0.34,
      scale: 1,
      price: "$8.0",
      tint: "#f0c14a",
      value: 4,
      weight: 2,
      grip: 2,
      trait: "又輕又滑，一彈就走。",
    },
  ];

  function load() {
    let saved = [];
    try {
      saved = JSON.parse(localStorage.getItem(KEY) || "[]");
    } catch (error) {
      saved = [];
    }
    if (!Array.isArray(saved)) saved = [];
    const byId = {};
    saved.forEach((item) => {
      if (item && item.id) byId[item.id] = item;
    });
    const retired = { guan: true, dadao: true };
    const imageWebp = {
      "weaponsdatabase/guandao.png": "weaponsdatabase/06spear.webp",
      "weaponsdatabase/guandao.webp": "weaponsdatabase/06spear.webp",
      "weaponsdatabase/jian.png": "weaponsdatabase/05sword.webp",
      "weaponsdatabase/jian.webp": "weaponsdatabase/05sword.webp",
      "weaponsdatabase/fangtian_ji.png": "weaponsdatabase/03halberd.webp",
      "weaponsdatabase/fangtian_ji.webp": "weaponsdatabase/03halberd.webp",
      "weaponsdatabase/Dadao.png": "weaponsdatabase/02axe.webp",
      "weaponsdatabase/dadao.png": "weaponsdatabase/02axe.webp",
      "weaponsdatabase/dadao.webp": "weaponsdatabase/02axe.webp",
      "weaponsdatabase/snakesword.png": "weaponsdatabase/01snakesword.webp",
      "weaponsdatabase/snakesword.webp": "weaponsdatabase/01snakesword.webp",
      "weaponsdatabase/battle_axe.png": "weaponsdatabase/02axe.webp",
      "weaponsdatabase/battle_axe.webp": "weaponsdatabase/02axe.webp",
      "weaponsdatabase/half-moon _halberd.png": "weaponsdatabase/03halberd.webp",
      "weaponsdatabase/half-moon _halberd.webp": "weaponsdatabase/03halberd.webp",
    };
    const statKeys = ["mass", "price", "value", "weight", "grip", "image"];
    let upgraded = false;
    const merged = DEFAULTS.map((base) => {
      const savedItem = byId[base.id];
      const next = Object.assign({}, base, savedItem || {});
      if (savedItem && base.statsRev && (savedItem.statsRev || 0) < base.statsRev) {
        statKeys.forEach((key) => { next[key] = base[key]; });
        next.statsRev = base.statsRev;
        upgraded = true;
      }
      if (imageWebp[next.image]) {
        next.image = imageWebp[next.image];
        upgraded = true;
      }
      return next;
    });
    if (saved.some((item) => item && retired[item.id])) upgraded = true;
    const extras = saved.filter((item) => item && item.id && !retired[item.id] && !DEFAULTS.some((base) => base.id === item.id));
    extras.forEach((item) => {
      if (imageWebp[item.image]) {
        item.image = imageWebp[item.image];
        upgraded = true;
      }
    });
    const list = merged.concat(extras);
    if (upgraded) save(list);
    return list;
  }

  function save(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
  }

  function reset() {
    localStorage.removeItem(KEY);
  }

  window.WeaponStore = { KEY, DEFAULTS, load, save, reset };
})();
