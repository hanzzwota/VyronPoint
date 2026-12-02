// Logika poin + pencocokan nama. Poin resmi dihitung di server (SQL); modul ini untuk pratinjau dan pencocokan nama di browser.
export function scoreTeam({ rank, playerKills, booyah = 0 }, config) {
  const totalKill = playerKills.reduce((a, k) => a + k, 0); // semua anggota, bukan hanya kapten
  const killPoint = totalKill * config.kill_point;
  const placementPoint = Number(config.placement[String(rank)] ?? 0);
  const bonus = config.booyah_bonus_enabled ? booyah * config.booyah_bonus : 0;
  return { totalKill, killPoint, placementPoint, totalPoint: killPoint + placementPoint + bonus, booyah };
}

export const normName = (s) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function similarity(a, b) {
  a = normName(a); b = normName(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return 1 - dp[a.length][b.length] / Math.max(a.length, b.length);
}

const CAP_OK = 0.85, MEMBER_OK = 0.8;
const best = (names, target) => Math.max(0, ...names.map((n) => similarity(n, target)));

// Cocokkan 4 nama hasil OCR satu kelompok ke roster. Nama tim tidak dipakai.
// matched = nama kapten cocok dan unik. confirm = hanya anggota yang cocok, user harus konfirmasi. ambiguous/unmatched = user memilih manual.
export function matchTeam(ocrNames, roster) {
  const rows = roster.map((t, i) => ({
    i, captain: t.captain, cap: best(ocrNames, t.captain),
    members: t.players.filter((p) => best(ocrNames, p) >= MEMBER_OK).length,
  }));
  const capHits = rows.filter((r) => r.cap >= CAP_OK);
  if (capHits.length === 1) return { status: 'matched', captain: capHits[0].captain, teamIndex: capHits[0].i };
  if (capHits.length > 1) return { status: 'ambiguous', captain: null, candidates: capHits.map((r) => r.captain) };
  const mem = rows.filter((r) => r.members >= 2).sort((a, b) => b.members - a.members);
  if (mem.length && (mem.length === 1 || mem[0].members > mem[1].members))
    return { status: 'confirm', captain: mem[0].captain, teamIndex: mem[0].i };
  return { status: 'unmatched', captain: null };
}

export function parseRoster(text) {
  const teams = [], issues = [], seen = new Map();
  text.split('\n').map((l) => l.trim()).filter(Boolean).forEach((line, idx) => {
    const parts = line.split('|').map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return;
    teams.push({ captain: parts[0], players: parts.slice(1) });
    parts.forEach((p) => {
      const k = normName(p);
      if (seen.has(k)) issues.push(`Nama duplikat: "${p}" (baris ${seen.get(k)} dan ${idx + 1})`); else seen.set(k, idx + 1);
    });
  });
  if (teams.length > 12) issues.push('Maksimal 12 tim.');
  return { teams, issues };
}
