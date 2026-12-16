// HSK 3.0 levels used across the app: 1 (easiest) … 6, and 7 = the advanced band "HSK 7–9".
export const LEVELS = [1, 2, 3, 4, 5, 6, 7];
export const lvName = L => !L ? '' : +L === 7 ? 'HSK 7–9' : `HSK ${L}`;
export const lvShort = L => !L ? '' : +L === 7 ? '7–9' : String(L);
// rough size of each level (HSK 3.0 syllabus): new hanzi / new words
export const LV_INFO = { 1: [300, 500], 2: [300, 772], 3: [300, 973], 4: [300, 1000], 5: [300, 1071], 6: [300, 1140], 7: [1200, 5636] };
