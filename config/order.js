/**
 * ============================================================================
 * 🎄 Christmas Tree 3D —— 默认场景配置与四大高定电影级主题色盘
 * ============================================================================
 */

export const THEME_PRESETS = {
  sakura: {
    id: 'sakura',
    label: '🌸 樱花初雪',
    bg: '#020106',
    shadow: '#8c3568',
    mid: '#f58cc2',
    soft: '#ffd6eb',
    snow: '#ffffff',
    ribbon: '#ff66b5',
    heart: '#ff4fa3',
  },
  champagne: {
    id: 'champagne',
    label: '🥂 黑金香槟',
    bg: '#050301',
    shadow: '#784b14',
    mid: '#eab354',
    soft: '#ffe6ab',
    snow: '#fffdf6',
    ribbon: '#ffca57',
    heart: '#ff8e47',
  },
  aurora: {
    id: 'aurora',
    label: '🌌 极光冰蓝',
    bg: '#01050f',
    shadow: '#1e4282',
    mid: '#52b6ff',
    soft: '#c7eeff',
    snow: '#ffffff',
    ribbon: '#a77dff',
    heart: '#ff6ec7',
  },
  emerald: {
    id: 'emerald',
    label: '🎄 复古松绿',
    bg: '#010704',
    shadow: '#144d2c',
    mid: '#3fa86b',
    soft: '#cbf5da',
    snow: '#fffef8',
    ribbon: '#ff4f69',
    heart: '#ffd15c',
  },
};

export const ORDER_CONFIG = {
  pageTitle: 'Merry Christmas · 专属浪漫圣诞树',
  headline: 'Merry Christmas',
  recipient: 'TO: 亲爱的你',
  themePreset: 'sakura',

  messageLines: [
    '圣诞快乐！',
    '但愿这个冬天，爱与好运同在，',
    '在无法预料的未来里，',
    '我们平安就好。',
    '祝眉目舒展，顺问冬安。',
  ],

  photos: [
    {
      src: './assets/photos/sample-1.jpg',
      caption: '雪夜烟花 · 与你同在',
      backNote: '那晚仙女棒的光落在你眼睛里，比漫天星辰都要亮。愿往后每年初雪，身边都是你。',
      dateTag: '2026.12.24 · Snowy Sparkle',
    },
    {
      src: './assets/photos/sample-2.jpg',
      caption: '热可可的温度 · 刚刚好',
      backNote: '冬天最幸福的小事，就是冻红了手的时候，能和你碰一杯冒着热气的热可可。',
      dateTag: '2026.12.25 · Sweet Cocoa',
    },
    {
      src: './assets/photos/sample-3.jpg',
      caption: '冬日街角 · 牵手慢慢走',
      backNote: '不需要去很远的地方，只要牵着你的手踩着雪慢慢走，这条街就没有尽头。',
      dateTag: '2026.12.25 · Winter Walk',
    },
    {
      src: './assets/photos/sample-4.jpg',
      caption: '平安夜 · 专属我们的仪式感',
      backNote: '把所有的好运和偏爱都装进今晚的礼盒里，拆开是惊喜，合上是长长久久。',
      dateTag: '2026.12.25 · Forever Us',
    },
  ],

  options: {
    enableIntro: true,
    showCodePanel: true,
    enableMusic: true,
    customAudioUrl: './assets/audio/last-christmas.mp3',
    allowVisitorUpload: true,
    allowWishes: true,
  },
};
