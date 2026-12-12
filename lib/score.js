'use strict';

const NEGATIVE_BEHAVIORS = ['tantrum', 'menolak_lepas', 'rewel', 'agresif'];

const WEIGHTS = { screen: 35, sleep: 25, activity: 30, emotion: 10 };

const clamp = (v, min = 0, max = 100) => Math.min(max, Math.max(min, v));

function pad(n) {
  return String(n).padStart(2, '0');
}

function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function lastDays(count) {
  const dates = [];
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(d.getDate() - i);
    dates.push(isoDate(d));
  }
  return dates;
}

function screenScore(minutes, target) {
  if (minutes == null) return null;
  if (minutes <= target) return 100;
  const range = Math.max(240, 300 - target);
  return clamp(100 - ((minutes - target) / range) * 100);
}

function sleepScore(minutes) {
  if (minutes == null) return null;
  const hours = minutes / 60;
  if (hours >= 10 && hours <= 13) return 100;
  const distance = hours < 10 ? 10 - hours : hours - 13;
  return clamp(100 - distance * 20);
}

function activityScore(minutes) {
  if (minutes == null) return null;
  return clamp((minutes / 180) * 100);
}

function emotionScore(behaviorCount) {
  if (behaviorCount == null) return null;
  return clamp(100 - behaviorCount * 25);
}

function weightedScore(parts) {
  const entries = Object.entries(parts).filter(([, v]) => v != null);
  if (!entries.length) return null;
  let sum = 0;
  let totalWeight = 0;
  for (const [key, value] of entries) {
    sum += value * WEIGHTS[key];
    totalWeight += WEIGHTS[key];
  }
  return Math.round(sum / totalWeight);
}

function labelFor(score) {
  if (score == null) return 'Belum ada data';
  if (score >= 80) return 'Seimbang';
  if (score >= 60) return 'Perlu Perhatian';
  return 'Risiko Tinggi';
}

function avg(values) {
  const valid = values.filter((v) => v != null && !Number.isNaN(v));
  if (!valid.length) return null;
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
}

function parseBehaviors(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * @param {object} input
 * @param {number} [input.days] jumlah hari yang dianalisis
 * @param {number} [input.target] target screen time (menit)
 * @param {Array} input.gadget
 * @param {Array} input.sleep
 * @param {Array} input.mood
 */
function computeScore({ days = 14, target = 60, gadget = [], sleep = [], mood = [] } = {}) {
  const dates = lastDays(days);

  const screenByDate = new Map();
  for (const row of gadget) {
    const current = screenByDate.get(row.date) || 0;
    screenByDate.set(row.date, current + Number(row.duration_min || 0));
  }

  const sleepByDate = new Map();
  for (const row of [...sleep].sort((a, b) => a.id - b.id)) {
    sleepByDate.set(row.date, Number(row.duration_min || 0));
  }

  const moodByDate = new Map();
  for (const row of [...mood].sort((a, b) => a.id - b.id)) {
    moodByDate.set(row.date, row);
  }

  const result = dates.map((date) => {
    const screenMin = screenByDate.has(date) ? screenByDate.get(date) : null;
    const sleepMin = sleepByDate.has(date) ? sleepByDate.get(date) : null;
    const moodRow = moodByDate.get(date) || null;
    const behaviors = moodRow ? parseBehaviors(moodRow.behaviors) : null;
    const negatives = behaviors ? behaviors.filter((b) => NEGATIVE_BEHAVIORS.includes(b)).length : null;
    const activityMin = moodRow && moodRow.activity_min != null ? Number(moodRow.activity_min) : null;

    const parts = {
      screen: screenScore(screenMin, target),
      sleep: sleepScore(sleepMin),
      activity: activityScore(activityMin),
      emotion: emotionScore(negatives),
    };

    return {
      date,
      score: weightedScore(parts),
      screenMin,
      sleepMin,
      activityMin,
      mood: moodRow ? moodRow.mood : null,
      behaviors: behaviors || [],
      parts,
    };
  });

  const today = result[result.length - 1];
  const overall = avg(result.map((d) => d.score));

  const withData = result.filter((d) => d.score != null);
  const baselineSlice = withData.slice(0, Math.max(1, Math.ceil(withData.length / 2)));
  const latestSlice = withData.slice(Math.floor(withData.length / 2));

  const comparison = {
    baseline: {
      screen: avg(baselineSlice.map((d) => d.screenMin)),
      sleep: avg(baselineSlice.map((d) => d.sleepMin)),
      activity: avg(baselineSlice.map((d) => d.activityMin)),
      score: avg(baselineSlice.map((d) => d.score)),
    },
    latest: {
      screen: avg(latestSlice.map((d) => d.screenMin)),
      sleep: avg(latestSlice.map((d) => d.sleepMin)),
      activity: avg(latestSlice.map((d) => d.activityMin)),
      score: avg(latestSlice.map((d) => d.score)),
    },
  };

  const alerts = [];
  const recent = result.filter((d) => d.score != null).slice(-4);

  const overScreen = recent.slice(-3).filter((d) => d.screenMin != null && d.screenMin > target);
  if (overScreen.length >= 3) {
    alerts.push({
      level: 'danger',
      title: 'Screen time melebihi target 3 hari berturut-turut',
      detail: `Rata-rata ${avg(overScreen.map((d) => d.screenMin))} menit/hari (target ${target} menit).`,
    });
  }

  const shortSleep = recent.slice(-3).filter((d) => d.sleepMin != null && d.sleepMin < 600);
  if (shortSleep.length >= 2) {
    alerts.push({
      level: 'warning',
      title: 'Durasi tidur kurang dari 10 jam',
      detail: 'Waktu tidur anak perlu diperbaiki, minimal 10-13 jam per hari.',
    });
  }

  const tantrumRecent = result.slice(-2).filter((d) => d.behaviors.includes('tantrum'));
  if (tantrumRecent.length) {
    alerts.push({
      level: 'warning',
      title: 'Tantrum masih muncul dalam 2 hari terakhir',
      detail: 'Perkuat strategi menenangkan anak dan konsistensi aturan pengasuh.',
    });
  }

  if (today.score != null && today.score < 50) {
    alerts.push({
      level: 'danger',
      title: 'Balance score hari ini rendah',
      detail: 'Perlu pendampingan intensif dan evaluasi intervensi.',
    });
  }

  if (overall != null && overall >= 80 && !alerts.length) {
    alerts.push({
      level: 'success',
      title: 'Keseimbangan harian baik',
      detail: 'Pertahankan rutinitas dan konsistensi aturan screen time.',
    });
  }

  return {
    days: result,
    today,
    overall,
    label: labelFor(overall),
    todayLabel: labelFor(today.score),
    target,
    comparison,
    alerts,
  };
}

module.exports = { computeScore, labelFor, NEGATIVE_BEHAVIORS };
