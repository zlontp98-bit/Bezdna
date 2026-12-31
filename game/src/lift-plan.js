// План «Подъёмника»: одна вертикаль от луга до Долины луча и станция между ними.
// Только числа и чистые функции, чтобы план читали и воркер пещеры, и проверки.
//
//   луг         TOP    копёр с клетью
//   станция     ST     залы, поезд и двое ворот в пещеры (station-plan.js)
//   свод долины VAULT  ствол кончается, дальше решётчатая башня
//   долина      BOT    лебёдка (высота берётся по полу долины, здесь запасная)
export const X = 163, Z = -16;
export const TOP = 0.45, ST = -240, VAULT = -307.25, BOT = -478.35;
export const RS = 3.2;          // радиус ствола
export const RC = 2.5;          // радиус пола клети
export const RP = 6;            // площадка копра
export const RB = 8.5;          // основание башни
export const FARE = 5;          // Глуб за поездку
export const REPAIR = { gear: 2, log: 20 };

// Станция и путь поезда — в station-plan.js
export { stationFloor, inGateMouth as inLiftMouth } from './station-plan.js';
