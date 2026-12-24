/* Realism Roleplay: online mode settings.
 * Fill in the two values from Supabase > Project Settings > API (or "Connect"):
 *   url            = the Project URL, like https://abcdefghijklm.supabase.co
 *   publishableKey = the PUBLISHABLE key (sb_publishable_...) or the old "anon public" key.
 * Never put the secret / service_role key here: this file is public. */
window.RR_SUPABASE = {
  url: 'https://tnyylkhvzoevznbkctcd.supabase.co',
  publishableKey: 'sb_publishable_xSrdhtpPgN4iLdyxakYjVw_Wy17fWcv',

  // Messages a second your Supabase plan allows (free plan: 100). The game slows down its
  // position updates as more people join so it stays under this.
  messagesPerSecond: 90
};
