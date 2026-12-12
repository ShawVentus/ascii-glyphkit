// Chinese + English names for every preset the showcase offers. DOM-free: tests/labels.test.mjs checks that every
// preset in glyphkit (presets.js, fx.js) has a label here, so a new preset cannot ship without showing up.
export const COVER_ZH = {
  grass: '草', reeds: '芦苇', wheat: '麦田', flowers: '花丛', snow: '积雪', sand: '沙地',
  rubble: '碎石', bones: '骸骨', cables: '发光线缆', mushrooms: '荧光蘑菇', moss: '苔藓',
};
export const WEATHER_ZH = {
  rain: '雨', snow: '雪', embers: '余烬', petals: '花瓣', fireflies: '萤火虫', dust: '扬尘', digital: '数字雨',
};
export const FX_ZH = {
  fire: '火焰', smoke: '烟', sparks: '火花', embers: '火星', explosion: '爆炸', dust: '扬尘', splash: '水花',
  fireflies: '萤火', leaves: '落叶', sparkle: '魔法闪光', portal: '传送门', lightning: '闪电', zap: '电弧', heal: '治疗',
  shockwave: '冲击波', splatter: '飞溅', muzzle: '枪口火焰', trail: '拖尾', confetti: '彩纸', steam: '蒸汽', poison: '毒泡',
};
export const label = (zh, name) => (name === 'none' ? '无 none' : `${zh[name] ?? '?'} ${name}`);
