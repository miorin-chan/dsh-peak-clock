export const NS = 'dsh-peak-clock';

const en = {
  'state.peak': 'peak', 'state.valley': 'off-peak',
  'tail.peak': ' to off-peak', 'tail.valley': ' to peak',
  beijing: 'Beijing', uncovered: 'no holiday table for', coverage: 'covers through',
  'coverage.tail': ' — update the plugin',
  'dur.day': 'd ', 'dur.hour': 'h ', 'dur.min': 'm ', 'dur.sec': 's',
};

export type Label = keyof typeof en;

export const LABELS = {
  en,
  zh: {
    'state.peak': '峰时', 'state.valley': '谷时',
    'tail.peak': '后转谷', 'tail.valley': '后转峰',
    beijing: '北京时间', uncovered: '节假日表未覆盖', coverage: '只覆盖到',
    'coverage.tail': '年，请更新插件',
    'dur.day': '天', 'dur.hour': '小时', 'dur.min': '分', 'dur.sec': '秒',
  },
  ja: {
    'state.peak': 'ピーク時間帯', 'state.valley': 'オフピーク時間帯',
    'tail.peak': '後にオフピークへ', 'tail.valley': '後にピークへ',
    beijing: '北京時間', uncovered: '祝日表の対象外', coverage: '対応は',
    'coverage.tail': '年まで。プラグインを更新してください',
    'dur.day': '日', 'dur.hour': '時間', 'dur.min': '分', 'dur.sec': '秒',
  },
  de: {
    'state.peak': 'Spitzenzeit', 'state.valley': 'Nebenzeit',
    'tail.peak': ' bis zur Nebenzeit', 'tail.valley': ' bis zur Spitzenzeit',
    beijing: 'Pekinger Zeit', uncovered: 'kein Feiertagskalender für', coverage: 'gültig bis',
    'coverage.tail': ' – Plugin aktualisieren',
    'dur.day': ' T ', 'dur.hour': ' Std. ', 'dur.min': ' Min. ', 'dur.sec': ' Sek.',
  },
  es: {
    'state.peak': 'hora punta', 'state.valley': 'hora valle',
    'tail.peak': ' hasta la hora valle', 'tail.valley': ' hasta la hora punta',
    beijing: 'Hora de Pekín', uncovered: 'sin calendario festivo para', coverage: 'cubre hasta',
    'coverage.tail': ' — actualiza el complemento',
    'dur.day': ' d ', 'dur.hour': ' h ', 'dur.min': ' min ', 'dur.sec': ' s',
  },
  fr: {
    'state.peak': 'heures pleines', 'state.valley': 'heures creuses',
    'tail.peak': ' avant les heures creuses', 'tail.valley': ' avant les heures pleines',
    beijing: 'Heure de Pékin', uncovered: 'pas de calendrier des jours fériés pour', coverage: 'couvre jusqu’en',
    'coverage.tail': ' — mettez à jour le plugin',
    'dur.day': ' j ', 'dur.hour': ' h ', 'dur.min': ' min ', 'dur.sec': ' s',
  },
  pt: {
    'state.peak': 'horário de pico', 'state.valley': 'fora de pico',
    'tail.peak': ' até o fim do pico', 'tail.valley': ' até o início do pico',
    beijing: 'Hora de Pequim', uncovered: 'sem calendário de feriados para', coverage: 'cobre até',
    'coverage.tail': ' — atualize o plugin',
    'dur.day': ' d ', 'dur.hour': ' h ', 'dur.min': ' min ', 'dur.sec': ' s',
  },
  ru: {
    'state.peak': 'часы пик', 'state.valley': 'вне часов пик',
    'tail.peak': ' до конца часов пик', 'tail.valley': ' до начала часов пик',
    beijing: 'Пекинское время', uncovered: 'нет календаря праздников на', coverage: 'данные до',
    'coverage.tail': ' г. включительно — обновите плагин',
    'dur.day': ' дн. ', 'dur.hour': ' ч ', 'dur.min': ' мин ', 'dur.sec': ' с',
  },
} satisfies Record<'en' | 'zh' | 'ja' | 'de' | 'es' | 'fr' | 'pt' | 'ru', Record<Label, string>>;

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'dsh-peak-clock': Label;
  }
}
