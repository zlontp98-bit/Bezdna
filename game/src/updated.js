// Окно «Игра обновилась»: появляется в меню один раз после каждой новой версии.
const SEEN = 'bezdna.seenVersion';

/**
 * Показывать ли окно. seen — версия, о которой уже сказали; played — на телефоне уже играли:
 * при самой первой установке обновления не было, а у старых игроков отметки о версии ещё нет.
 */
export function isUpdated(version, seen, played) {
  if (!version || version === seen) return false;
  return !!seen || played;
}

const LAST = 5;

/**
 * Что появилось после версии seen. news — список из сборки (tools/news.py), новое сверху.
 * Если seen неизвестна или слишком старая, показываем несколько последних изменений.
 */
export function newsSince(news, seen) {
  if (!Array.isArray(news)) return [];
  const at = news.findIndex((n) => n.v === seen);
  return news.slice(0, at < 0 ? LAST : at).flatMap((n) => n.text);
}

/** Отметка общая для всех миров и серверов, поэтому берём сам localStorage. */
export class UpdateNotice {
  constructor(raw, version) {
    this.raw = raw; this.version = version;
    let seen = null, played = false;
    try { seen = raw.getItem(SEEN); played = raw.length > 0; } catch (_) { /* память недоступна */ }
    this.seen = seen;
    this.fresh = isUpdated(version, seen, played);
    if (!this.fresh) this.remember();
  }

  remember() {
    if (!this.version) return;
    try { this.raw.setItem(SEEN, this.version); } catch (_) { /* без сохранения */ }
  }

  async show(dialog) {
    if (!this.fresh) return;
    this.fresh = false;
    let text = [];
    try { text = newsSince(await (await fetch('./news.json')).json(), this.seen); } catch (_) { /* списка нет — окно без него */ }
    dialog.querySelector('.updNews').hidden = !text.length;
    dialog.querySelector('p').hidden = text.length > 0;
    dialog.querySelector('ul').replaceChildren(...text.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    dialog.querySelector('.updVer').textContent = 'Версия ' + this.version.slice(0, 7);
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    // запоминаем, когда окно закрыли: если игру свернули и выгрузили раньше, оно появится снова
    dialog.addEventListener('close', () => this.remember(), { once: true });
    // пока читали список, игрок мог уже войти в игру: тогда окно подождёт следующего меню
    if (!document.querySelector('dialog[open]') && !document.getElementById('menu').classList.contains('hide')) dialog.showModal();
  }
}
