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

/** Отметка общая для всех миров и серверов, поэтому берём сам localStorage. */
export class UpdateNotice {
  constructor(raw, version) {
    this.raw = raw; this.version = version;
    let seen = null, played = false;
    try { seen = raw.getItem(SEEN); played = raw.length > 0; } catch (_) { /* память недоступна */ }
    this.fresh = isUpdated(version, seen, played);
    if (!this.fresh) this.remember();
  }

  remember() {
    if (!this.version) return;
    try { this.raw.setItem(SEEN, this.version); } catch (_) { /* без сохранения */ }
  }

  show(dialog) {
    if (!this.fresh) return;
    this.fresh = false;
    dialog.querySelector('.updVer').textContent = 'Версия ' + this.version.slice(0, 7);
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    // запоминаем, когда окно закрыли: если игру свернули и выгрузили раньше, оно появится снова
    dialog.addEventListener('close', () => this.remember(), { once: true });
    dialog.showModal();
  }
}
