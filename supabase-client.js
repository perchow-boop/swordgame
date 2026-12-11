(function () {
  if (window.swordSupabase || !window.supabase) return;
  const url = "https://zhnbdrszwyndgeuesxeg.supabase.co";
  const key = "sb_publishable_1VmQz0zDoci9fn8yUH58bw_GJYuiq8H";
  if (!url || !key) return;
  try {
    window.swordSupabase = window.supabase.createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch (error) {
    window.swordSupabase = null;
  }
})();
