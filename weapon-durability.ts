export type WeaponStatus = "active" | "broken";

export interface UserWeapon {
  id: string;
  user_id: string;
  weapon_id: string;
  current_durability: number;
  status: WeaponStatus;
  created_at: string;
  weapons?: { code: string } | null;
}

interface DurabilityError {
  message: string;
}

interface DurabilityClient {
  rpc(
    fn: "deduct_weapon_durability",
    args: { user_weapon_id: string }
  ): PromiseLike<{ data: UserWeapon[] | UserWeapon | null; error: DurabilityError | null }>;
  rpc(
    fn: "grant_drawn_weapon",
    args: { weapon_code: string }
  ): PromiseLike<{ data: UserWeapon[] | UserWeapon | null; error: DurabilityError | null }>;
  from(table: "user_weapons"): {
    select(columns: string): PromiseLike<{ data: UserWeapon[] | null; error: DurabilityError | null }>;
  };
}

let db: DurabilityClient | null = null;

export function bindWeaponDurability(client: DurabilityClient | null): void {
  db = client;
}

function durabilityOf(weapon: { current_durability?: number; currentDurability?: number }): number | null {
  if (typeof weapon.currentDurability === "number") return weapon.currentDurability;
  if (typeof weapon.current_durability === "number") return weapon.current_durability;
  return null;
}

export function canDeployWeapon(weapon: {
  status?: string;
  current_durability?: number;
  currentDurability?: number;
} | null): boolean {
  if (!weapon) return false;
  const tracked = weapon.status != null || durabilityOf(weapon) != null;
  if (!tracked) return true;
  if (weapon.status === "broken") return false;
  const left = durabilityOf(weapon);
  return !(typeof left === "number" && left <= 0);
}

function unwrapRow(data: UserWeapon[] | UserWeapon | null): UserWeapon | null {
  if (Array.isArray(data)) return data[0] || null;
  return data;
}

export async function deductWeaponDurability(userWeaponId: string): Promise<UserWeapon> {
  if (!db) throw new Error("Supabase 未連線");
  if (!userWeaponId) throw new Error("缺少 userWeaponId");
  const { data, error } = await db.rpc("deduct_weapon_durability", { user_weapon_id: userWeaponId });
  if (error) throw error;
  const row = unwrapRow(data);
  if (!row || !row.id) throw new Error("扣耐久失敗");
  return row;
}

export async function settleMatchDurability(userWeaponIds: string[]): Promise<UserWeapon[]> {
  const seen = new Set<string>();
  const rows: UserWeapon[] = [];
  let authError: unknown = null;
  for (const id of userWeaponIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    try {
      rows.push(await deductWeaponDurability(id));
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.indexOf("not authenticated") !== -1) authError = error;
    }
  }
  if (authError && rows.length === 0) throw authError;
  return rows;
}

export async function grantWeapon(code: string): Promise<UserWeapon> {
  if (!db) throw new Error("Supabase 未連線");
  if (!code) throw new Error("缺少武器");
  const { data, error } = await db.rpc("grant_drawn_weapon", { weapon_code: code });
  if (error) throw error;
  const row = unwrapRow(data);
  if (!row || !row.id) throw new Error("武器未能入冊");
  return row;
}

export async function loadOwnedWeapons(): Promise<UserWeapon[]> {
  if (!db) return [];
  const { data, error } = await db.from("user_weapons").select("id, current_durability, status, weapons(code)");
  if (error) throw error;
  return data || [];
}
